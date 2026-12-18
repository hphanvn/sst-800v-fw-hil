# File: bench_ui/bench_state.py
# Responsibility: Manages HIL SCADA bench simulation state, fault overrides, and command execution.
# Contract: Defines CmdAction, ALLOWED_COMMANDS, FaultOverrides, and BenchState.
# Invariant: INVARIANT: All 8 fault-injection overrides reset atomically via FaultOverrides.reset().
"""Bench simulation state machine and 16-command SCADA orchestration."""

from __future__ import annotations

import asyncio
import shutil
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal, get_args

if TYPE_CHECKING:
    from fastapi import WebSocket

from bench_ui.sim_abi import ERR_OTA_HV_ACTIVE, OTA_OK, OTA_SIM_HANG_FSM, OTA_SIM_NONE
from bench_ui.sim_bridge import SstSim

CmdAction = Literal[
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
]

ALLOWED_COMMANDS: frozenset[str] = frozenset(get_args(CmdAction))


@dataclass
class FaultOverrides:
    gpu_high: bool = False
    grid_sag: bool = False
    sso_active: bool = False
    fans_blocked: bool = False
    kill_cell2: bool = False
    can_cut: bool = False
    fsm_frozen: bool = False
    bus_short: bool = False

    def reset(self) -> None:
        self.gpu_high = False
        self.grid_sag = False
        self.sso_active = False
        self.fans_blocked = False
        self.kill_cell2 = False
        self.can_cut = False
        self.fsm_frozen = False
        self.bus_short = False

    def to_toggles(self) -> dict[str, bool]:
        data = asdict(self)
        data.pop("bus_short", None)
        return data


class BenchState:
    def __init__(self, work_dir: Path | None = None) -> None:
        self._owns_tmp = work_dir is None
        if work_dir is None:
            self.work_dir = Path(tempfile.mkdtemp(prefix="sst_bench_"))
        else:
            self.work_dir = work_dir
            self.work_dir.mkdir(parents=True, exist_ok=True)
        self.sim = SstSim(self.work_dir)
        self._boot_standby()
        self.speed_scale: float = 1.0
        self.overrides = FaultOverrides()
        self.ota_ver_counter: int = 0x00020000
        self.clients: set[WebSocket] = set()
        self.lock = asyncio.Lock()

    def _boot_standby(self) -> None:
        self.sim.set_load_kw(100.0, 0.0)
        self.sim.set_thermal_time_scale(1.0)
        self.sim.step_ms(12)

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
        self._boot_standby()
        self.overrides.reset()

    def _handle_ota(self, action: str, fault_flags: int, step_ms: int, ok_msg: str) -> dict[str, Any]:
        err = self.sim.ota_trigger(self.ota_ver_counter, fault_flags)
        if err == OTA_OK:
            if fault_flags == OTA_SIM_NONE:
                self.ota_ver_counter += 0x00010000
            self.sim.step_ms(step_ms)
            return {"ok": True, "action": action, "ota_err": err, "message": ok_msg}
        msg = "ERR_OTA_HV_ACTIVE: Stop HV before OTA" if err == ERR_OTA_HV_ACTIVE else f"OTA err {err}"
        return {"ok": False, "action": action, "ota_err": err, "message": msg}

    def execute_action(self, action: str) -> dict[str, Any]:
        if action not in ALLOWED_COMMANDS:
            raise ValueError(f"Unsupported command: {action}")
        if action == "start":
            self.sim.cmd_start()
            return {"ok": True, "action": action, "message": "Start commanded"}
        if action == "stop":
            self.sim.cmd_stop()
            return {"ok": True, "action": action, "message": "Controlled stop commanded"}
        if action == "clear_fault":
            self.overrides.reset()
            self.sim.set_load_kw(100.0, 0.0)
            self.sim.set_grid_sag(0.0)
            self.sim.set_sso(0.0, 22.0)
            self.sim.set_fan_speed(100.0)
            self.sim.inject_bypass_precharge(False)
            self.sim.cmd_clear_fault()
            return {"ok": True, "action": action, "message": "Faults cleared"}
        if action == "toggle_speed":
            self.speed_scale = 0.1 if self.speed_scale > 0.5 else 1.0
            return {"ok": True, "action": action, "speed_scale": self.speed_scale}
        if action == "gpu_step":
            self.overrides.gpu_high = not self.overrides.gpu_high
            kw = 800.0 if self.overrides.gpu_high else 100.0
            self.sim.set_load_kw(kw, 500.0)
            return {"ok": True, "action": action, "gpu_high": self.overrides.gpu_high, "kw": kw}
        if action == "grid_sag":
            self.overrides.grid_sag = not self.overrides.grid_sag
            self.sim.set_grid_sag(0.30 if self.overrides.grid_sag else 0.0)
            return {"ok": True, "action": action, "grid_sag": self.overrides.grid_sag}
        if action == "sso_22hz":
            self.overrides.sso_active = not self.overrides.sso_active
            self.sim.set_sso(60.0 if self.overrides.sso_active else 0.0, 22.0)
            return {"ok": True, "action": action, "sso_active": self.overrides.sso_active}
        if action == "block_fans":
            self.overrides.fans_blocked = not self.overrides.fans_blocked
            self.sim.set_fan_speed(0.0 if self.overrides.fans_blocked else 100.0)
            return {"ok": True, "action": action, "fans_blocked": self.overrides.fans_blocked}
        if action == "kill_cell2":
            self.overrides.kill_cell2 = not self.overrides.kill_cell2
            self.sim.inject_kill_cell2(self.overrides.kill_cell2)
            return {"ok": True, "action": action, "kill_cell2": self.overrides.kill_cell2}
        if action == "bus_short":
            self.overrides.bus_short = True
            self.sim.inject_bus_short(True)
            self.sim.step_ms(5)
            return {"ok": True, "action": action, "message": "800V short injected -> BKIN"}
        if action == "ctrl_nan":
            self.sim.inject_ctrl_nan()
            self.sim.step_ms(2)
            return {"ok": True, "action": action, "message": "Control NaN injected"}
        if action == "cut_can":
            self.overrides.can_cut = not self.overrides.can_cut
            self.sim.inject_can_cut(self.overrides.can_cut)
            return {"ok": True, "action": action, "can_cut": self.overrides.can_cut}
        if action == "freeze_fsm":
            self.overrides.fsm_frozen = not self.overrides.fsm_frozen
            self.sim.inject_freeze_fsm(self.overrides.fsm_frozen)
            return {"ok": True, "action": action, "fsm_frozen": self.overrides.fsm_frozen}
        if action == "ota_valid":
            return self._handle_ota(action, OTA_SIM_NONE, 65, "OTA valid image confirmed")
        if action == "ota_bad":
            return self._handle_ota(action, OTA_SIM_HANG_FSM, 30, "Faulty OTA rolled back via WWDG")
        self._reset_for_bypass_demo()
        self.sim.inject_bypass_precharge(True)
        self.sim.cmd_start()
        self.sim.step_ms(5)
        return {"ok": True, "action": action, "message": "Bypass precharge inrush -> BKIN"}

    def build_frame(self, samples: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        t = self.sim.telemetry().to_dict()
        return {
            "telemetry": t,
            "samples": samples or [t],
            "can_frames": self.sim.can_frames(8),
            "uart_logs": self.sim.uart_logs(),
            "speed_scale": self.speed_scale,
            "toggles": self.overrides.to_toggles(),
        }
