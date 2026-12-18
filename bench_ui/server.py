"""FastAPI + WebSocket HIL SCADA bridge for MV-SST-800V C11 Digital Twin."""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from bench_ui.sim_bridge import (
    ERR_OTA_HV_ACTIVE,
    OTA_OK,
    OTA_SIM_HANG_FSM,
    OTA_SIM_NONE,
    SstSim,
    parse_blackbox_dump,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"

ALLOWED_COMMANDS = {
    "start",
    "stop",
    "clear_fault",
    "toggle_speed",
    "gpu_step",
    "grid_sag",
    "sso_22hz",
    "block_fans",
    "kill_cell2",
    "bus_short",
    "ctrl_nan",
    "cut_can",
    "freeze_fsm",
    "ota_valid",
    "ota_bad",
    "bypass_precharge",
}


class CmdRequest(BaseModel):
    action: str


class BenchState:
    def __init__(self, work_dir: Path | None = None) -> None:
        self._owns_tmp = work_dir is None
        if work_dir is None:
            self.work_dir = Path(tempfile.mkdtemp(prefix="sst_bench_"))
        else:
            self.work_dir = work_dir
            self.work_dir.mkdir(parents=True, exist_ok=True)
        self.sim = SstSim(self.work_dir)
        self.sim.set_load_kw(100.0, 0.0)
        self.sim.set_thermal_time_scale(1.0)
        self.sim.step_ms(12)  # Boot cleanly to ST_STANDBY

        self.speed_scale: float = 1.0
        self.gpu_high: bool = False
        self.grid_sag: bool = False
        self.sso_active: bool = False
        self.fans_blocked: bool = False
        self.kill_cell2: bool = False
        self.can_cut: bool = False
        self.fsm_frozen: bool = False
        self.bus_short: bool = False
        self.ota_ver_counter: int = 0x00020000
        self.clients: set[WebSocket] = set()
        self.lock = asyncio.Lock()

    def close(self) -> None:
        self.sim.close()
        if self._owns_tmp and self.work_dir.exists():
            shutil.rmtree(self.work_dir, ignore_errors=True)

    def _reset_for_bypass_demo(self) -> None:
        self.sim.close()
        for fname in ("flash_bank_a.bin", "flash_bank_b.bin", "option_bytes.bin", "blackbox_dump.bin"):
            p = self.work_dir / fname
            if p.exists():
                p.unlink()
        self.sim = SstSim(self.work_dir)
        self.sim.set_load_kw(100.0, 0.0)
        self.sim.set_thermal_time_scale(1.0)
        self.sim.step_ms(12)
        self.gpu_high = False
        self.grid_sag = False
        self.sso_active = False
        self.fans_blocked = False
        self.kill_cell2 = False
        self.can_cut = False
        self.fsm_frozen = False
        self.bus_short = False

    def execute_action(self, action: str) -> dict[str, Any]:
        if action not in ALLOWED_COMMANDS:
            raise HTTPException(status_code=400, detail=f"Unsupported command: {action}")

        if action == "start":
            self.sim.cmd_start()
            return {"ok": True, "action": action, "message": "Start commanded"}
        if action == "stop":
            self.sim.cmd_stop()
            return {"ok": True, "action": action, "message": "Controlled stop commanded"}
        if action == "clear_fault":
            self.gpu_high = False
            self.grid_sag = False
            self.sso_active = False
            self.fans_blocked = False
            self.kill_cell2 = False
            self.can_cut = False
            self.fsm_frozen = False
            self.bus_short = False
            self.sim.set_load_kw(100.0, 0.0)
            self.sim.set_grid_sag(0.0)
            self.sim.set_sso(0.0, 22.0)
            self.sim.set_fan_speed(100.0)
            self.sim.cmd_clear_fault()
            return {"ok": True, "action": action, "message": "Faults cleared"}
        if action == "toggle_speed":
            self.speed_scale = 0.1 if self.speed_scale > 0.5 else 1.0
            return {"ok": True, "action": action, "speed_scale": self.speed_scale}
        if action == "gpu_step":
            self.gpu_high = not self.gpu_high
            kw = 800.0 if self.gpu_high else 100.0
            self.sim.set_load_kw(kw, 500.0)
            return {"ok": True, "action": action, "gpu_high": self.gpu_high, "kw": kw}
        if action == "grid_sag":
            self.grid_sag = not self.grid_sag
            self.sim.set_grid_sag(0.30 if self.grid_sag else 0.0)
            return {"ok": True, "action": action, "grid_sag": self.grid_sag}
        if action == "sso_22hz":
            self.sso_active = not self.sso_active
            self.sim.set_sso(60.0 if self.sso_active else 0.0, 22.0)
            return {"ok": True, "action": action, "sso_active": self.sso_active}
        if action == "block_fans":
            self.fans_blocked = not self.fans_blocked
            self.sim.set_fan_speed(0.0 if self.fans_blocked else 100.0)
            return {"ok": True, "action": action, "fans_blocked": self.fans_blocked}
        if action == "kill_cell2":
            self.kill_cell2 = not self.kill_cell2
            self.sim.inject_kill_cell2(self.kill_cell2)
            return {"ok": True, "action": action, "kill_cell2": self.kill_cell2}
        if action == "bus_short":
            self.bus_short = True
            self.sim.inject_bus_short(True)
            self.sim.step_ms(5)
            return {"ok": True, "action": action, "message": "800V short injected -> BKIN"}
        if action == "ctrl_nan":
            self.sim.inject_ctrl_nan()
            self.sim.step_ms(2)
            return {"ok": True, "action": action, "message": "Control NaN injected"}
        if action == "cut_can":
            self.can_cut = not self.can_cut
            self.sim.inject_can_cut(self.can_cut)
            return {"ok": True, "action": action, "can_cut": self.can_cut}
        if action == "freeze_fsm":
            self.fsm_frozen = not self.fsm_frozen
            self.sim.inject_freeze_fsm(self.fsm_frozen)
            return {"ok": True, "action": action, "fsm_frozen": self.fsm_frozen}
        if action == "ota_valid":
            ver = self.ota_ver_counter
            err = self.sim.ota_trigger(ver, OTA_SIM_NONE)
            if err == OTA_OK:
                self.ota_ver_counter += 0x00010000
                self.sim.step_ms(65)
                return {"ok": True, "action": action, "ota_err": err, "message": "OTA valid image confirmed"}
            return {"ok": False, "action": action, "ota_err": err,
                    "message": "ERR_OTA_HV_ACTIVE: Stop HV before OTA" if err == ERR_OTA_HV_ACTIVE else f"OTA err {err}"}
        if action == "ota_bad":
            ver = self.ota_ver_counter
            err = self.sim.ota_trigger(ver, OTA_SIM_HANG_FSM)
            if err == OTA_OK:
                self.sim.step_ms(30)
                return {"ok": True, "action": action, "ota_err": err, "message": "Faulty OTA rolled back via WWDG"}
            return {"ok": False, "action": action, "ota_err": err,
                    "message": "ERR_OTA_HV_ACTIVE: Stop HV before OTA" if err == ERR_OTA_HV_ACTIVE else f"OTA err {err}"}
        if action == "bypass_precharge":
            self._reset_for_bypass_demo()
            self.sim.inject_bypass_precharge(True)
            self.sim.cmd_start()
            self.sim.step_ms(5)
            return {"ok": True, "action": action, "message": "Bypass precharge inrush -> BKIN"}
        raise HTTPException(status_code=400, detail="Unknown action")

    def build_frame(self, samples: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        t = self.sim.telemetry().to_dict()
        return {
            "telemetry": t,
            "samples": samples or [t],
            "can_frames": self.sim.can_frames(8),
            "uart_logs": self.sim.uart_logs(),
            "speed_scale": self.speed_scale,
            "toggles": {
                "gpu_high": self.gpu_high,
                "grid_sag": self.grid_sag,
                "sso_active": self.sso_active,
                "fans_blocked": self.fans_blocked,
                "kill_cell2": self.kill_cell2,
                "can_cut": self.can_cut,
                "fsm_frozen": self.fsm_frozen,
            },
        }


def create_app(work_dir: Path | None = None) -> FastAPI:
    bench = BenchState(work_dir=work_dir)

    async def pacing_loop() -> None:
        while True:
            await asyncio.sleep(0.02)  # 50 Hz UI pacing
            async with bench.lock:
                sub_ms = 4 if bench.speed_scale > 0.5 else 1
                iters = 5 if bench.speed_scale > 0.5 else 2
                samples = []
                for _ in range(iters):
                    bench.sim.step_ms(sub_ms)
                    samples.append(bench.sim.telemetry().to_dict())
                payload = json.dumps(bench.build_frame(samples))

            dead: list[WebSocket] = []
            for ws in list(bench.clients):
                try:
                    await ws.send_text(payload)
                except Exception:
                    dead.append(ws)
            for ws in dead:
                bench.clients.discard(ws)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        task = asyncio.create_task(pacing_loop())
        try:
            yield
        finally:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
            bench.close()

    app = FastAPI(title="MV-SST-800V HIL SCADA Bench", lifespan=lifespan)
    app.state.bench = bench
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/")
    async def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/api/telemetry")
    async def get_telemetry() -> dict[str, Any]:
        async with bench.lock:
            return bench.build_frame()

    @app.post("/api/cmd")
    async def post_cmd(req: CmdRequest) -> dict[str, Any]:
        async with bench.lock:
            res = bench.execute_action(req.action)
            res["state"] = bench.build_frame()
            return res

    @app.get("/api/blackbox")
    async def get_blackbox() -> dict[str, Any]:
        async with bench.lock:
            raw = bench.sim.blackbox_raw()
        if not raw:
            raise HTTPException(status_code=404, detail="No Black-Box capture available")
        try:
            return parse_blackbox_dump(raw)
        except ValueError as exc:
            raise HTTPException(status_code=500, detail=f"Corrupt blackbox dump: {exc}") from exc

    @app.websocket("/ws/telemetry")
    async def ws_telemetry(ws: WebSocket) -> None:
        origin = ws.headers.get("origin")
        if origin:
            parsed = urlparse(origin)
            if parsed.scheme not in ("http", "https") or parsed.hostname not in (
                "127.0.0.1",
                "localhost",
                "::1",
            ):
                await ws.close(code=1008)
                return
        if len(bench.clients) >= 16:
            await ws.close(code=1008)
            return
        await ws.accept()
        bench.clients.add(ws)
        try:
            async with bench.lock:
                await ws.send_text(json.dumps(bench.build_frame()))
            while True:
                msg = await ws.receive_text()
                if len(msg) > 1024:
                    continue
                try:
                    data = json.loads(msg)
                except json.JSONDecodeError:
                    continue
                if not isinstance(data, dict):
                    continue
                action = data.get("action")
                if isinstance(action, str) and action in ALLOWED_COMMANDS:
                    async with bench.lock:
                        bench.execute_action(action)
        except WebSocketDisconnect:
            pass
        finally:
            bench.clients.discard(ws)

    return app


app = create_app(
    work_dir=Path(os.environ["SST_BENCH_WORKDIR"]) if "SST_BENCH_WORKDIR" in os.environ else None
)
