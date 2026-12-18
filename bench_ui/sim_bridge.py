# File: bench_ui/sim_bridge.py
# Responsibility: Cross-platform ctypes wrapper and library locator for libsst_sim.so / sst_sim.dll.
# Contract: Provides SstSim context manager wrapping C ABI lifecycle, stepping, and telemetry.
# Invariant: INVARIANT: Context pointer is always freed on close() or __exit__().
"""Cross-platform ctypes bridge to libsst_sim.so / sst_sim.dll."""

from __future__ import annotations

import ctypes
import os
import platform
from pathlib import Path
from typing import Any

from bench_ui.sim_abi import (
    BB_DUMP_SIZE,
    OTA_SIM_NONE,
    SstCanLogEntry,
    SstTelemetry,
    configure_sim_lib,
)


def find_sim_library() -> Path:
    env_path = os.environ.get("SST_SIM_LIB")
    if env_path:
        p = Path(env_path)
        if p.exists():
            return p
    root = Path(__file__).resolve().parent.parent
    is_win = platform.system() == "Windows"
    candidates = [
        root / "build" / ("Release/sst_sim.dll" if is_win else "libsst_sim.so"),
        root / "build" / ("sst_sim.dll" if is_win else "libsst_sim.so"),
        root / "build-wsl" / "libsst_sim.so",
        root / "build-wsl-asan" / "libsst_sim.so",
    ]
    for c in candidates:
        if c.exists():
            return c
    raise FileNotFoundError(
        "Could not locate libsst_sim.so or sst_sim.dll. Build the CMake project first."
    )


class SstSim:
    def __init__(self, work_dir: str | Path, lib_path: Path | None = None) -> None:
        self._lib_path = lib_path or find_sim_library()
        self._lib = ctypes.CDLL(str(self._lib_path))
        configure_sim_lib(self._lib)
        Path(work_dir).mkdir(parents=True, exist_ok=True)
        self._ctx: ctypes.c_void_p | None = self._lib.sst_sim_create(str(work_dir).encode("utf-8"))
        if not self._ctx:
            raise RuntimeError("sst_sim_create returned NULL")

    def __enter__(self) -> SstSim:
        return self

    def __exit__(self, *args: object) -> None:
        self.close()

    def close(self) -> None:
        if getattr(self, "_ctx", None):
            self._lib.sst_sim_destroy(self._ctx)
            self._ctx = None

    def step_us(self, us: int) -> None:
        self._lib.sst_sim_step_us(self._ctx, int(us))

    def step_ms(self, ms: int) -> None:
        self._lib.sst_sim_step_ms(self._ctx, int(ms))

    def cmd_start(self) -> None:
        self._lib.sst_sim_cmd_start(self._ctx)

    def cmd_stop(self) -> None:
        self._lib.sst_sim_cmd_stop(self._ctx)

    def cmd_clear_fault(self) -> None:
        self._lib.sst_sim_cmd_clear_fault(self._ctx)

    def cmd_estop(self, active: bool) -> None:
        self._lib.sst_sim_cmd_estop(self._ctx, 1 if active else 0)

    def set_load_kw(self, kw: float, ramp_us: float = 0.0) -> None:
        self._lib.sst_sim_set_load_kw(self._ctx, float(kw), float(ramp_us))

    def set_grid_sag(self, sag_frac: float) -> None:
        self._lib.sst_sim_set_grid_sag(self._ctx, float(sag_frac))

    def set_sso(self, amp_vpp: float, freq_hz: float = 22.0) -> None:
        self._lib.sst_sim_set_sso(self._ctx, float(amp_vpp), float(freq_hz))

    def set_fan_speed(self, pct: float) -> None:
        self._lib.sst_sim_set_fan_speed(self._ctx, float(pct))

    def set_thermal_time_scale(self, scale: float) -> None:
        self._lib.sst_sim_set_thermal_time_scale(self._ctx, float(scale))

    def inject_kill_cell2(self, kill: bool) -> None:
        self._lib.sst_sim_inject_kill_cell2(self._ctx, 1 if kill else 0)

    def inject_bus_short(self, active: bool) -> None:
        self._lib.sst_sim_inject_bus_short(self._ctx, 1 if active else 0)

    def inject_ctrl_nan(self) -> None:
        self._lib.sst_sim_inject_ctrl_nan(self._ctx)

    def inject_can_cut(self, cut: bool) -> None:
        self._lib.sst_sim_inject_can_cut(self._ctx, 1 if cut else 0)

    def inject_freeze_fsm(self, freeze: bool) -> None:
        self._lib.sst_sim_inject_freeze_fsm(self._ctx, 1 if freeze else 0)

    def inject_bypass_precharge(self, bypass: bool) -> None:
        self._lib.sst_sim_inject_bypass_precharge(self._ctx, 1 if bypass else 0)

    def ota_trigger(self, version: int, fault_sim_flags: int = OTA_SIM_NONE) -> int:
        return int(self._lib.sst_sim_ota_trigger(self._ctx, int(version), int(fault_sim_flags)))

    def telemetry(self) -> SstTelemetry:
        t = SstTelemetry()
        self._lib.sst_sim_get_telemetry(self._ctx, ctypes.byref(t))
        return t

    def can_frames(self, max_count: int = 8) -> list[dict[str, Any]]:
        arr = (SstCanLogEntry * max_count)()
        n = self._lib.sst_sim_get_can_frames(self._ctx, arr, max_count)
        out: list[dict[str, Any]] = []
        for i in range(n):
            e = arr[i]
            out.append({
                "id": f"0x{e.id:03X}",
                "timestamp_ms": int(e.timestamp_ms),
                "dlc": int(e.dlc),
                "seq": int(e.seq4),
                "crc8": f"0x{e.crc8:02X}",
                "valid": bool(e.valid),
                "data_hex": " ".join(f"{e.data[j]:02X}" for j in range(e.dlc)),
            })
        return out

    def uart_logs(self) -> list[str]:
        buf = ctypes.create_string_buffer(2048)
        total = ctypes.c_uint32(0)
        n = self._lib.sst_sim_get_uart_logs(self._ctx, buf, 2048, ctypes.byref(total))
        if n == 0:
            return []
        return [line for line in buf.value.decode("utf-8", errors="replace").splitlines() if line]

    def blackbox_raw(self) -> bytes:
        buf = ctypes.create_string_buffer(BB_DUMP_SIZE)
        n = self._lib.sst_sim_get_blackbox(self._ctx, buf, BB_DUMP_SIZE)
        return buf.raw[:n]
