# Container: `common`

## Responsibility
Owns shared domain types, HAL vtable (`SstHalOps_t`), OS/Active Object adapter, atomics, CRC8/CRC32, FDCAN framing, and lock-free IPC (`SpscRing_t`, `DoubleBuf_t`, `MemPool_t`). Excludes control loops and hardware drivers.

## Front-Door Contract
- Entry point: `firmware/common/public_api.h`
- Key symbols: `SstFsmState_t`, `SstFaultBits_t`, `SstHalOps_t`, `sst_crc8()`, `sst_crc32()`, `can_encode_sup_cmd()`, `can_decode_sup_cmd()`, `spsc_*`, `double_buf_*`, `mem_pool_*`, `ao_*`.

## State Machine
Stateless primitives + `SstFsmState_t` enum (`ST_INIT`..`ST_FAULT_LATCHED`).

## Local Invariants
- `INVARIANT:` Zero OS headers, zero `<stdlib.h>`/`<stdio.h>`, zero heap, and `< 250` lines/file.
- `INVARIANT:` `fw_is_finite_f32()` and `can_decode_*()` reject NaN/CRC errors before mutating outputs.

## Boundary Tests
- `tests/unit/test_unit_main.c` (`test_crc_vectors`, `test_spsc_wraparound`, `test_double_buf`, `test_mem_pool`, `test_can_proto`)
- `tests/unit/check_zero_heap.py`
