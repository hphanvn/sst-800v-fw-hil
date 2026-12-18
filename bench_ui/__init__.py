# File: bench_ui/__init__.py
# Responsibility: Single Front Door for the bench_ui HIL SCADA server and Python ABI container.
# Contract: Re-exports FastAPI app factories, BenchState, SstSim, blackbox parser, and ABI constants.
# Invariant: INVARIANT: Importing bench_ui has zero filesystem or simulator side effects.
"""Public Front Door for the MV-SST-800V HIL SCADA Bench container."""

from typing import Any

from bench_ui.bench_state import ALLOWED_COMMANDS, BenchState, CmdAction, FaultOverrides
from bench_ui.blackbox_parser import parse_blackbox_dump
from bench_ui.sim_abi import (
    BB_DUMP_SIZE,
    BB_MAGIC,
    ERR_OTA_BAD_CRC,
    ERR_OTA_HV_ACTIVE,
    FAULT_BKIN_OCP,
    FAULT_CAN_TIMEOUT,
    FAULT_CELL2_OFFLINE,
    FAULT_CTRL_NAN_OR_BOUNDS,
    FAULT_ESTOP,
    FAULT_INRUSH_OCP,
    FAULT_NONE,
    FAULT_OVERTEMP,
    FAULT_PRECHARGE_TIMEOUT,
    FAULT_SELF_TEST_FAIL,
    FAULT_SSO_SEVERE,
    FAULT_UNDERVOLTAGE,
    FAULT_VBUS_OV,
    FAULT_VDC_IN_OV,
    OTA_OK,
    OTA_SIM_HANG_FSM,
    OTA_SIM_NONE,
    RESET_REASON_NAMES,
    RESET_REASON_OTA_ROLLBACK,
    RESET_REASON_OTA_UPDATE,
    RESET_REASON_POR,
    RESET_REASON_SW,
    RESET_REASON_WWDG,
    ST_ACTIVE,
    ST_DERATING,
    ST_FAULT_LATCHED,
    ST_INIT,
    ST_PRECHARGE,
    ST_SELF_TEST,
    ST_SOFT_START,
    ST_STANDBY,
    STATE_NAMES,
    WARN_CELL2_DERATE,
    WARN_GRID_SSO_DETECTED,
    WARN_THERMAL_DERATE,
    SstCanLogEntry,
    SstTelemetry,
)
from bench_ui.sim_bridge import SstSim, find_sim_library

__all__ = [
    "ALLOWED_COMMANDS",
    "BB_DUMP_SIZE",
    "BB_MAGIC",
    "BenchState",
    "CmdAction",
    "ERR_OTA_BAD_CRC",
    "ERR_OTA_HV_ACTIVE",
    "FAULT_BKIN_OCP",
    "FAULT_CAN_TIMEOUT",
    "FAULT_CELL2_OFFLINE",
    "FAULT_CTRL_NAN_OR_BOUNDS",
    "FAULT_ESTOP",
    "FAULT_INRUSH_OCP",
    "FAULT_NONE",
    "FAULT_OVERTEMP",
    "FAULT_PRECHARGE_TIMEOUT",
    "FAULT_SELF_TEST_FAIL",
    "FAULT_SSO_SEVERE",
    "FAULT_UNDERVOLTAGE",
    "FAULT_VBUS_OV",
    "FAULT_VDC_IN_OV",
    "FaultOverrides",
    "OTA_OK",
    "OTA_SIM_HANG_FSM",
    "OTA_SIM_NONE",
    "RESET_REASON_NAMES",
    "RESET_REASON_OTA_ROLLBACK",
    "RESET_REASON_OTA_UPDATE",
    "RESET_REASON_POR",
    "RESET_REASON_SW",
    "RESET_REASON_WWDG",
    "STATE_NAMES",
    "ST_ACTIVE",
    "ST_DERATING",
    "ST_FAULT_LATCHED",
    "ST_INIT",
    "ST_PRECHARGE",
    "ST_SELF_TEST",
    "ST_SOFT_START",
    "ST_STANDBY",
    "SstCanLogEntry",
    "SstSim",
    "SstTelemetry",
    "WARN_CELL2_DERATE",
    "WARN_GRID_SSO_DETECTED",
    "WARN_THERMAL_DERATE",
    "create_app",
    "create_default_app",
    "find_sim_library",
    "parse_blackbox_dump",
]


def __getattr__(name: str) -> Any:
    if name in ("create_app", "create_default_app"):
        from bench_ui import server

        return getattr(server, name)
    raise AttributeError(f"module 'bench_ui' has no attribute {name!r}")
