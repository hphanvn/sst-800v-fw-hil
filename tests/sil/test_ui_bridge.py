# File: tests/sil/test_ui_bridge.py
# Responsibility: End-to-end FastAPI, WebSocket, 16-command SCADA deck, and blackbox smoke test.
# Contract: Verifies static assets, WS stream, exact toggle/fault effects, and security rejections.
# Invariant: INVARIANT: Imports only via bench_ui front door; every command asserts state/toggles.
"""End-to-end smoke test for FastAPI + WebSocket + 16-button Fault Deck + Black-Box API."""

from __future__ import annotations

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from bench_ui import (
    ERR_OTA_HV_ACTIVE,
    FAULT_CTRL_NAN_OR_BOUNDS,
    ST_ACTIVE,
    ST_FAULT_LATCHED,
    ST_STANDBY,
    create_app,
)


def test_ui_assets_websocket_and_all_16_commands(tmp_path: Path) -> None:
    app = create_app(work_dir=tmp_path)
    with TestClient(app) as client:
        # 1. Static HTML & JS/CSS
        r_idx = client.get("/")
        assert r_idx.status_code == 200
        assert r_idx.headers.get("cache-control") == "no-store"
        assert "MV-SST-800V" in r_idx.text
        assert 'id="scada-tabs"' in r_idx.text
        assert 'id="sld-panel"' in r_idx.text
        assert 'id="controller-panel"' in r_idx.text
        assert 'id="alarm-panel"' in r_idx.text
        assert 'id="btn-ack-alarms"' in r_idx.text
        assert "cabinet-hud" not in r_idx.text
        assert "btn-reset-cam" not in r_idx.text
        assert "comms-panel" not in r_idx.text
        assert "academy-drawer" not in r_idx.text
        for asset in (
            "/static/styles.css",
            "/static/app.js",
            "/static/cabinet3d.js",
            "/static/cabinet2d.js",
            "/static/scene_textures.js",
            "/static/scene_parts_hv.js",
            "/static/scene_parts_cells.js",
            "/static/scene_parts_comms.js",
            "/static/sld_mimic.js",
            "/static/scada_alarms.js",
            "/static/scada_panels.js",
            "/static/scope.js",
        ):
            r_asset = client.get(asset)
            assert r_asset.status_code == 200
            if asset == "/static/app.js":
                assert r_asset.headers.get("cache-control") == "no-store"

        # 2. WebSocket telemetry stream
        with client.websocket_connect("/ws/telemetry") as ws:
            frame = ws.receive_json()
            assert "telemetry" in frame
            assert frame["telemetry"]["fsm_state"] == ST_STANDBY

        # 3. Start -> ramp to active (driven by real-time 1x pacing_loop)
        assert client.post("/api/cmd", json={"action": "start"}).status_code == 200
        deadline = time.monotonic() + 2.0
        tlm = {}
        while time.monotonic() < deadline:
            tlm = client.get("/api/telemetry").json()["telemetry"]
            if tlm["fsm_state"] == ST_ACTIVE:
                break
            time.sleep(0.05)
        assert tlm["fsm_state"] == ST_ACTIVE

        # 4. OTA rejected while HV active
        r_ota_rej = client.post("/api/cmd", json={"action": "ota_valid"}).json()
        assert r_ota_rej["ok"] is False
        assert r_ota_rej["ota_err"] == ERR_OTA_HV_ACTIVE

        # 5. Verify toggle commands mutate exact state & toggles
        r_spd = client.post("/api/cmd", json={"action": "toggle_speed"})
        assert r_spd.status_code == 200 and r_spd.json()["speed_scale"] == 0.1
        r_spd2 = client.post("/api/cmd", json={"action": "toggle_speed"})
        assert r_spd2.status_code == 200 and r_spd2.json()["speed_scale"] == 1.0

        toggle_map = [
            ("gpu_step", "gpu_high"),
            ("grid_sag", "grid_sag"),
            ("sso_22hz", "sso_active"),
            ("block_fans", "fans_blocked"),
            ("kill_cell2", "kill_cell2"),
        ]
        for act, key in toggle_map:
            res = client.post("/api/cmd", json={"action": act})
            assert res.status_code == 200
            body = res.json()
            assert body["ok"] is True
            assert body[key] is True
            assert body["state"]["toggles"][key] is True

        # 6. Inject 800V short -> BKIN + Black-Box CRC32 valid
        r_short = client.post("/api/cmd", json={"action": "bus_short"}).json()
        assert r_short["state"]["telemetry"]["fsm_state"] == ST_FAULT_LATCHED
        r_bb = client.get("/api/blackbox")
        assert r_bb.status_code == 200
        bb = r_bb.json()
        assert bb["crc_valid"] is True
        assert bb["total_samples"] == 600

        # 7. Clear fault -> Stop -> OTA valid & OTA bad rollback -> Bypass Precharge -> Cut CAN & Freeze FSM
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            if client.get("/api/telemetry").json()["telemetry"]["v_bus"] < 50.0:
                break
            time.sleep(0.05)
        assert client.post("/api/cmd", json={"action": "clear_fault"}).status_code == 200
        assert client.post("/api/cmd", json={"action": "stop"}).status_code == 200
        assert client.post("/api/cmd", json={"action": "ota_valid"}).json()["ok"] is True
        assert client.post("/api/cmd", json={"action": "ota_bad"}).json()["ok"] is True
        assert client.post("/api/cmd", json={"action": "bypass_precharge"}).json()["state"]["telemetry"]["fsm_state"] == ST_FAULT_LATCHED
        assert client.post("/api/cmd", json={"action": "clear_fault"}).status_code == 200
        assert client.post("/api/cmd", json={"action": "start"}).status_code == 200
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            if client.get("/api/telemetry").json()["telemetry"]["fsm_state"] == ST_ACTIVE:
                break
            time.sleep(0.05)
        assert client.get("/api/telemetry").json()["telemetry"]["fsm_state"] == ST_ACTIVE
        r_nan = client.post("/api/cmd", json={"action": "ctrl_nan"}).json()
        assert r_nan["ok"] is True
        nan_tel = r_nan["state"]["telemetry"]
        assert nan_tel["fsm_state"] == ST_FAULT_LATCHED
        assert (nan_tel["fault_flags"] & FAULT_CTRL_NAN_OR_BOUNDS) != 0
        assert nan_tel["phase_d1"] == 0.0

        r_can = client.post("/api/cmd", json={"action": "cut_can"}).json()
        assert r_can["ok"] is True and r_can["state"]["toggles"]["can_cut"] is True
        r_frz = client.post("/api/cmd", json={"action": "freeze_fsm"}).json()
        assert r_frz["ok"] is True and r_frz["state"]["toggles"]["fsm_frozen"] is True

        # 8. Security checks: invalid command rejected (400), cross-origin WS rejected (1008)
        assert client.post("/api/cmd", json={"action": "rm_rf_evil"}).status_code == 400
        with pytest.raises(WebSocketDisconnect) as exc_info:
            with client.websocket_connect("/ws/telemetry", headers={"origin": "https://evil.example"}):
                pass
        assert exc_info.value.code == 1008


def test_loopback_cors_and_dual_client_ws_sync(tmp_path: Path) -> None:
    app = create_app(work_dir=tmp_path)
    with TestClient(app) as client:
        # 1. Loopback CORS preflight allowed for tutorial origin (port 8001)
        r_pre = client.options(
            "/api/cmd",
            headers={
                "Origin": "http://127.0.0.1:8001",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type",
            },
        )
        assert r_pre.status_code == 200
        assert r_pre.headers.get("access-control-allow-origin") == "http://127.0.0.1:8001"

        # 2. External origin does not receive CORS allow header
        r_ext = client.get("/api/telemetry", headers={"Origin": "https://evil.example"})
        assert r_ext.status_code == 200
        assert "access-control-allow-origin" not in r_ext.headers

        # 3. Dual-client WebSocket sync (SCADA 8000 <-> tutorial client 8001)
        with (
            client.websocket_connect("/ws/telemetry", headers={"origin": "http://127.0.0.1:8000"}) as ws_scada,
            client.websocket_connect("/ws/telemetry", headers={"origin": "http://127.0.0.1:8001"}) as ws_tut,
        ):
            assert ws_scada.receive_json()["telemetry"]["fsm_state"] == ST_STANDBY
            assert ws_tut.receive_json()["telemetry"]["fsm_state"] == ST_STANDBY

            ws_tut.send_json({"action": "start"})
            active = False
            for _ in range(100):
                if ws_scada.receive_json()["telemetry"]["fsm_state"] == ST_ACTIVE:
                    active = True
                    break
            assert active is True

            ws_tut.send_json({"action": "gpu_step"})
            gpu_on = False
            for _ in range(20):
                if ws_scada.receive_json()["toggles"]["gpu_high"] is True:
                    gpu_on = True
                    break
            assert gpu_on is True

            ws_tut.send_json({"action": "stop"})
            stopped = False
            for _ in range(60):
                if ws_scada.receive_json()["telemetry"]["fsm_state"] == ST_STANDBY:
                    stopped = True
                    break
            assert stopped is True
