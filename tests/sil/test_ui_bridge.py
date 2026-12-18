"""End-to-end smoke test for FastAPI + WebSocket + 16-button Fault Deck + Black-Box API."""

from __future__ import annotations

import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from bench_ui.server import create_app  # noqa: E402
from bench_ui.sim_bridge import (  # noqa: E402
    ERR_OTA_HV_ACTIVE,
    ST_ACTIVE,
    ST_FAULT_LATCHED,
    ST_STANDBY,
)


def test_ui_assets_websocket_and_all_16_commands(tmp_path: Path) -> None:
    app = create_app(work_dir=tmp_path)
    with TestClient(app) as client:
        # 1. Static HTML & JS/CSS
        r_idx = client.get("/")
        assert r_idx.status_code == 200
        assert "MV-SST-800V" in r_idx.text
        for asset in ("/static/styles.css", "/static/app.js", "/static/cabinet3d.js", "/static/scope.js"):
            assert client.get(asset).status_code == 200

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

        # 5. Toggle speed, GPU step, grid sag, SSO, fans, kill_cell2, cut_can, freeze_fsm
        for act in ("toggle_speed", "gpu_step", "grid_sag", "sso_22hz", "block_fans", "kill_cell2"):
            assert client.post("/api/cmd", json={"action": act}).status_code == 200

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
        assert client.post("/api/cmd", json={"action": "ctrl_nan"}).status_code == 200
        assert client.post("/api/cmd", json={"action": "cut_can"}).status_code == 200
        assert client.post("/api/cmd", json={"action": "freeze_fsm"}).status_code == 200

        # 8. Security checks: invalid command rejected (400), cross-origin WS rejected (1008)
        assert client.post("/api/cmd", json={"action": "rm_rf_evil"}).status_code == 400
        with pytest.raises(WebSocketDisconnect) as exc_info:
            with client.websocket_connect("/ws/telemetry", headers={"origin": "https://evil.example"}):
                pass
        assert exc_info.value.code == 1008
