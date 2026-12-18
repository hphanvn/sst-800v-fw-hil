"""Cross-platform ctypes bridge to libsst_sim.so / sst_sim.dll."""

from __future__ import annotations

import ctypes
import os
import platform
import struct
import zlib
from pathlib import Path
from typing import Any

# FSM States
ST_INIT = 0
ST_SELF_TEST = 1
ST_STANDBY = 2
ST_PRECHARGE = 3
ST_SOFT_START = 4
ST_ACTIVE = 5
ST_DERATING = 6
ST_FAULT_LATCHED = 7

STATE_NAMES = {
    ST_INIT: "ST_INIT",
    ST_SELF_TEST: "ST_SELF_TEST",
    ST_STANDBY: "ST_STANDBY",
    ST_PRECHARGE: "ST_PRECHARGE",
    ST_SOFT_START: "ST_SOFT_START",
    ST_ACTIVE: "ST_ACTIVE",
    ST_DERATING: "ST_DERATING",
    ST_FAULT_LATCHED: "ST_FAULT_LATCHED",
}

# Fault bits
FAULT_NONE = 0
FAULT_BKIN_OCP = 1 << 0
FAULT_VBUS_OV = 1 << 1
FAULT_VDC_IN_OV = 1 << 2
FAULT_CAN_TIMEOUT = 1 << 3
FAULT_ESTOP = 1 << 4
FAULT_OVERTEMP = 1 << 5
FAULT_PRECHARGE_TIMEOUT = 1 << 6
FAULT_UNDERVOLTAGE = 1 << 7
FAULT_CTRL_NAN_OR_BOUNDS = 1 << 8
FAULT_SSO_SEVERE = 1 << 9
FAULT_SELF_TEST_FAIL = 1 << 10
FAULT_CELL2_OFFLINE = 1 << 11
FAULT_INRUSH_OCP = 1 << 12

# Warn bits
WARN_THERMAL_DERATE = 1 << 0
WARN_CELL2_DERATE = 1 << 1
WARN_GRID_SSO_DETECTED = 1 << 2

# Reset reasons
RESET_REASON_POR = 0
RESET_REASON_WWDG = 1
RESET_REASON_OTA_UPDATE = 2
RESET_REASON_OTA_ROLLBACK = 3
RESET_REASON_SW = 4

RESET_REASON_NAMES = {
    RESET_REASON_POR: "POR",
    RESET_REASON_WWDG: "WWDG_RESET",
    RESET_REASON_OTA_UPDATE: "OTA_UPDATE",
    RESET_REASON_OTA_ROLLBACK: "OTA_ROLLBACK",
    RESET_REASON_SW: "SW_RESET",
}

# OTA errors & flags
OTA_OK = 0
ERR_OTA_HV_ACTIVE = -1
ERR_OTA_BAD_CRC = -2
OTA_SIM_NONE = 0
OTA_SIM_HANG_FSM = 1 << 0

BB_MAGIC = 0x42424F58
BB_DUMP_SIZE = 32 + 600 * 48 + 4


class SstTelemetry(ctypes.Structure):
    _fields_ = [
        ("sim_time_ns", ctypes.c_uint64),
        ("v_dc_in", ctypes.c_float),
        ("v_bus", ctypes.c_float),
        ("v_bus_ref", ctypes.c_float),
        ("i_cell1", ctypes.c_float),
        ("i_cell2", ctypes.c_float),
        ("i_load", ctypes.c_float),
        ("i_grid", ctypes.c_float),
        ("peak_inrush_a", ctypes.c_float),
        ("phase_d1", ctypes.c_float),
        ("phase_d2", ctypes.c_float),
        ("tj_c", ctypes.c_float),
        ("fan_speed_pct", ctypes.c_float),
        ("wcet_us", ctypes.c_float),
        ("sso_vpp", ctypes.c_float),
        ("p_out_kw", ctypes.c_float),
        ("i_cell_limit", ctypes.c_float),
        ("fsm_state", ctypes.c_uint32),
        ("fault_flags", ctypes.c_uint32),
        ("warn_flags", ctypes.c_uint32),
        ("active_bank", ctypes.c_uint32),
        ("running_version", ctypes.c_uint32),
        ("reset_reason", ctypes.c_uint32),
        ("trial_boot_flag", ctypes.c_uint32),
        ("wwdg_mask", ctypes.c_uint32),
        ("wwdg_healthy_windows", ctypes.c_uint32),
        ("wwdg_resets", ctypes.c_uint32),
        ("reboot_count", ctypes.c_uint32),
        ("bkin_trip_latency_ns", ctypes.c_uint32),
        ("leb_masked_spikes", ctypes.c_uint32),
        ("blackbox_seq", ctypes.c_uint32),
        ("precharge_closed", ctypes.c_uint8),
        ("main_closed", ctypes.c_uint8),
        ("pwm1_en", ctypes.c_uint8),
        ("pwm2_en", ctypes.c_uint8),
        ("interleave_en", ctypes.c_uint8),
        ("blackbox_ready", ctypes.c_uint8),
        ("damping_mode", ctypes.c_uint8),
        ("pad0", ctypes.c_uint8),
    ]

    def to_dict(self) -> dict[str, Any]:
        return {
            "sim_time_ns": int(self.sim_time_ns),
            "sim_time_ms": round(self.sim_time_ns / 1_000_000.0, 3),
            "v_dc_in": round(float(self.v_dc_in), 2),
            "v_bus": round(float(self.v_bus), 2),
            "v_bus_ref": round(float(self.v_bus_ref), 2),
            "i_cell1": round(float(self.i_cell1), 2),
            "i_cell2": round(float(self.i_cell2), 2),
            "i_load": round(float(self.i_load), 2),
            "i_grid": round(float(self.i_grid), 2),
            "peak_inrush_a": round(float(self.peak_inrush_a), 1),
            "phase_d1": round(float(self.phase_d1), 4),
            "phase_d2": round(float(self.phase_d2), 4),
            "tj_c": round(float(self.tj_c), 2),
            "fan_speed_pct": round(float(self.fan_speed_pct), 1),
            "wcet_us": round(float(self.wcet_us), 2),
            "sso_vpp": round(float(self.sso_vpp), 2),
            "p_out_kw": round(float(self.p_out_kw), 2),
            "i_cell_limit": round(float(self.i_cell_limit), 1),
            "fsm_state": int(self.fsm_state),
            "fsm_state_name": STATE_NAMES.get(int(self.fsm_state), "UNKNOWN"),
            "fault_flags": int(self.fault_flags),
            "warn_flags": int(self.warn_flags),
            "active_bank": int(self.active_bank),
            "active_bank_name": "B" if self.active_bank else "A",
            "running_version": int(self.running_version),
            "running_version_str": f"v{(self.running_version >> 16) & 0xFF}.{(self.running_version >> 8) & 0xFF}.{self.running_version & 0xFF}",
            "reset_reason": int(self.reset_reason),
            "reset_reason_name": RESET_REASON_NAMES.get(int(self.reset_reason), "UNKNOWN"),
            "trial_boot_flag": int(self.trial_boot_flag),
            "wwdg_mask": int(self.wwdg_mask),
            "wwdg_healthy_windows": int(self.wwdg_healthy_windows),
            "wwdg_resets": int(self.wwdg_resets),
            "reboot_count": int(self.reboot_count),
            "bkin_trip_latency_ns": int(self.bkin_trip_latency_ns),
            "leb_masked_spikes": int(self.leb_masked_spikes),
            "blackbox_seq": int(self.blackbox_seq),
            "precharge_closed": bool(self.precharge_closed),
            "main_closed": bool(self.main_closed),
            "pwm1_en": bool(self.pwm1_en),
            "pwm2_en": bool(self.pwm2_en),
            "interleave_en": bool(self.interleave_en),
            "blackbox_ready": bool(self.blackbox_ready),
            "damping_mode": bool(self.damping_mode),
        }


class SstCanLogEntry(ctypes.Structure):
    _fields_ = [
        ("id", ctypes.c_uint32),
        ("timestamp_ms", ctypes.c_uint32),
        ("dlc", ctypes.c_uint8),
        ("seq4", ctypes.c_uint8),
        ("crc8", ctypes.c_uint8),
        ("valid", ctypes.c_uint8),
        ("data", ctypes.c_uint8 * 16),
    ]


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


def _configure_lib(lib: ctypes.CDLL) -> None:
    p = ctypes.c_void_p
    lib.sst_sim_create.argtypes = [ctypes.c_char_p]
    lib.sst_sim_create.restype = p
    lib.sst_sim_destroy.argtypes = [p]
    lib.sst_sim_step_us.argtypes = [p, ctypes.c_uint64]
    lib.sst_sim_step_ms.argtypes = [p, ctypes.c_uint32]
    lib.sst_sim_cmd_start.argtypes = [p]
    lib.sst_sim_cmd_stop.argtypes = [p]
    lib.sst_sim_cmd_clear_fault.argtypes = [p]
    lib.sst_sim_cmd_estop.argtypes = [p, ctypes.c_uint8]
    lib.sst_sim_set_load_kw.argtypes = [p, ctypes.c_float, ctypes.c_float]
    lib.sst_sim_set_grid_sag.argtypes = [p, ctypes.c_float]
    lib.sst_sim_set_sso.argtypes = [p, ctypes.c_float, ctypes.c_float]
    lib.sst_sim_set_fan_speed.argtypes = [p, ctypes.c_float]
    lib.sst_sim_set_thermal_time_scale.argtypes = [p, ctypes.c_float]
    lib.sst_sim_inject_kill_cell2.argtypes = [p, ctypes.c_uint8]
    lib.sst_sim_inject_bus_short.argtypes = [p, ctypes.c_uint8]
    lib.sst_sim_inject_ctrl_nan.argtypes = [p]
    lib.sst_sim_inject_can_cut.argtypes = [p, ctypes.c_uint8]
    lib.sst_sim_inject_freeze_fsm.argtypes = [p, ctypes.c_uint8]
    lib.sst_sim_inject_bypass_precharge.argtypes = [p, ctypes.c_uint8]
    lib.sst_sim_ota_trigger.argtypes = [p, ctypes.c_uint32, ctypes.c_uint32]
    lib.sst_sim_ota_trigger.restype = ctypes.c_int32
    lib.sst_sim_get_telemetry.argtypes = [p, ctypes.POINTER(SstTelemetry)]
    lib.sst_sim_get_can_frames.argtypes = [p, ctypes.POINTER(SstCanLogEntry), ctypes.c_uint32]
    lib.sst_sim_get_can_frames.restype = ctypes.c_uint32
    lib.sst_sim_get_uart_logs.argtypes = [
        p, ctypes.c_char_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_uint32)
    ]
    lib.sst_sim_get_uart_logs.restype = ctypes.c_uint32
    lib.sst_sim_get_blackbox.argtypes = [p, ctypes.c_char_p, ctypes.c_uint32]
    lib.sst_sim_get_blackbox.restype = ctypes.c_uint32


class SstSim:
    def __init__(self, work_dir: str | Path, lib_path: Path | None = None) -> None:
        self._lib_path = lib_path or find_sim_library()
        self._lib = ctypes.CDLL(str(self._lib_path))
        _configure_lib(self._lib)
        Path(work_dir).mkdir(parents=True, exist_ok=True)
        self._ctx = self._lib.sst_sim_create(str(work_dir).encode("utf-8"))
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
        out = []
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


def parse_blackbox_dump(raw: bytes) -> dict[str, Any]:
    if len(raw) != BB_DUMP_SIZE:
        raise ValueError(f"Expected {BB_DUMP_SIZE} bytes, got {len(raw)}")
    magic, ver, total, pre_count, fault_flags, bkin_lat_ns, trig_ts = struct.unpack_from("<IIIIIIQ", raw, 0)
    if magic != BB_MAGIC:
        raise ValueError(f"Invalid BlackBox magic: 0x{magic:08X}")
    calc_crc = zlib.crc32(raw[:-4]) & 0xFFFFFFFF
    stored_crc = struct.unpack_from("<I", raw, len(raw) - 4)[0]
    records = []
    offset = 32
    for idx in range(total):
        ts_ns, v_dc, v_bus, ic1, ic2, iload, d1, d2, tj, fsm, flt = struct.unpack_from(
            "<QffffffffII", raw, offset
        )
        offset += 48
        records.append({
            "idx": idx,
            "t_rel_us": round((ts_ns - trig_ts) / 1000.0, 2),
            "v_dc_in": round(v_dc, 2),
            "v_bus": round(v_bus, 2),
            "i_cell1": round(ic1, 2),
            "i_cell2": round(ic2, 2),
            "i_load": round(iload, 2),
            "phase_d1": round(d1, 4),
            "phase_d2": round(d2, 4),
            "tj_c": round(tj, 2),
            "fsm_state": fsm,
            "fault_flags": flt,
        })
    return {
        "version": ver,
        "total_samples": total,
        "pre_samples": pre_count,
        "trigger_index": pre_count,
        "fault_flags": fault_flags,
        "bkin_latency_ns": bkin_lat_ns,
        "crc_valid": calc_crc == stored_crc,
        "crc32_hex": f"0x{stored_crc:08X}",
        "records": records,
    }
