# File: bench_ui/blackbox_parser.py
# Responsibility: Pure-Python parser and CRC32 verifier for 600-cycle binary blackbox dumps.
# Contract: parse_blackbox_dump(raw) -> decoded dict or raises ValueError on invalid size/magic.
# Invariant: INVARIANT: Zero I/O and zero ctypes dependency; validates IEEE 802.3 CRC32 trailer.
"""Pure-Python parser for 600-cycle binary Black-Box dumps."""

from __future__ import annotations

import struct
import zlib
from typing import Any

from bench_ui.sim_abi import BB_DUMP_SIZE, BB_MAGIC


def parse_blackbox_dump(raw: bytes) -> dict[str, Any]:
    if len(raw) != BB_DUMP_SIZE:
        raise ValueError(f"Expected {BB_DUMP_SIZE} bytes, got {len(raw)}")
    magic, ver, total, pre_count, fault_flags, bkin_lat_ns, trig_ts = struct.unpack_from("<IIIIIIQ", raw, 0)
    if magic != BB_MAGIC:
        raise ValueError(f"Invalid BlackBox magic: 0x{magic:08X}")
    calc_crc = zlib.crc32(raw[:-4]) & 0xFFFFFFFF
    stored_crc = struct.unpack_from("<I", raw, len(raw) - 4)[0]
    records: list[dict[str, Any]] = []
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
