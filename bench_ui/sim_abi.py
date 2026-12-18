# File: bench_ui/sim_abi.py
# Responsibility: Defines C ABI constants, ctypes structs, and CDLL argtype bindings for sst_sim.
# Contract: Mirrors sim_plant/sst_sim_api.h and firmware/common/sst_types.h constants.
# Invariant: INVARIANT: SstTelemetry and SstCanLogEntry field order/types match C ABI exactly.
"""C ABI constants, ctypes structures, and argtype configuration for sst_sim."""

from __future__ import annotations

import ctypes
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

STATE_NAMES: dict[int, str] = {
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

RESET_REASON_NAMES: dict[int, str] = {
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
        ver = int(self.running_version)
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
            "running_version": ver,
            "running_version_str": f"v{(ver >> 16) & 0xFF}.{(ver >> 8) & 0xFF}.{ver & 0xFF}",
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


def configure_sim_lib(lib: ctypes.CDLL) -> None:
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
    lib.sst_sim_get_uart_logs.argtypes = [p, ctypes.c_char_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_uint32)]
    lib.sst_sim_get_uart_logs.restype = ctypes.c_uint32
    lib.sst_sim_get_blackbox.argtypes = [p, ctypes.c_char_p, ctypes.c_uint32]
    lib.sst_sim_get_blackbox.restype = ctypes.c_uint32
