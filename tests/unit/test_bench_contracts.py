# File: tests/unit/test_bench_contracts.py
# Responsibility: Pure-Python unit tests for bench_ui front-door contracts without C DLL.
# Contract: Verifies parse_blackbox_dump, FaultOverrides, and ALLOWED_COMMANDS via parametrization.
# Invariant: INVARIANT: Imports only via bench_ui front door; zero simulator/filesystem side effects.
"""Pure-Python contract tests for bench_ui."""

from __future__ import annotations

import struct
import zlib

import pytest

from bench_ui import ALLOWED_COMMANDS, BB_DUMP_SIZE, BB_MAGIC, FaultOverrides, parse_blackbox_dump


def _make_blackbox_bytes(
    *,
    magic: int = BB_MAGIC,
    corrupt_crc: bool = False,
    total: int = 600,
    pre: int = 500,
    v_bus_sample: float = 800.25,
) -> bytes:
    header = struct.pack("<IIIIIIQ", magic, 1, total, pre, 0x01, 250, 1_000_000)
    rec = struct.pack("<QffffffffII", 1_020_000, 1200.0, v_bus_sample, 200.0, 200.0, 400.0, 0.25, 0.25, 45.0, 5, 0)
    body = header + (rec * total)
    crc = zlib.crc32(body) & 0xFFFFFFFF
    if corrupt_crc:
        crc ^= 0xFFFFFFFF
    return body + struct.pack("<I", crc)


def test_parse_blackbox_dump_valid() -> None:
    raw = _make_blackbox_bytes(v_bus_sample=799.5)
    parsed = parse_blackbox_dump(raw)
    assert parsed["crc_valid"] is True
    assert parsed["total_samples"] == 600
    assert parsed["trigger_index"] == 500
    assert parsed["bkin_latency_ns"] == 250
    assert parsed["records"][0]["v_bus"] == 799.5
    assert parsed["records"][0]["t_rel_us"] == 20.0


def test_parse_blackbox_dump_corrupt_crc() -> None:
    raw = _make_blackbox_bytes(corrupt_crc=True)
    parsed = parse_blackbox_dump(raw)
    assert parsed["crc_valid"] is False


@pytest.mark.parametrize(
    ("payload", "err_match"),
    [
        (b"\x00" * 16, f"Expected {BB_DUMP_SIZE} bytes"),
        (_make_blackbox_bytes(magic=0xDEADBEEF), "Invalid BlackBox magic"),
    ],
    ids=["short-payload", "bad-magic"],
)
def test_parse_blackbox_dump_rejects_malformed(payload: bytes, err_match: str) -> None:
    with pytest.raises(ValueError, match=err_match):
        parse_blackbox_dump(payload)


def test_fault_overrides_reset_and_toggles() -> None:
    ov = FaultOverrides(
        gpu_high=True,
        grid_sag=True,
        sso_active=True,
        fans_blocked=True,
        kill_cell2=True,
        can_cut=True,
        fsm_frozen=True,
        bus_short=True,
    )
    toggles = ov.to_toggles()
    assert "bus_short" not in toggles
    assert len(toggles) == 7
    assert all(toggles.values())

    ov.reset()
    assert ov.bus_short is False
    assert not any(ov.to_toggles().values())


@pytest.mark.parametrize(
    "cmd",
    [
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
    ],
)
def test_allowed_commands_complete(cmd: str) -> None:
    assert cmd in ALLOWED_COMMANDS
    assert len(ALLOWED_COMMANDS) == 16
