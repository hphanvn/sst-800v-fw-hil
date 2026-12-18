# Container: `bench_ui`

## Responsibility
Owns the Python ctypes ABI bridge (`sim_abi`, `sim_bridge`), pure-Python blackbox parser (`blackbox_parser`), SCADA state orchestration (`bench_state`), FastAPI/WebSocket server (`server`), and 3D Web UI + Interactive System Guide (`static/`).

## Front-Door Contract
- Entry point: `bench_ui/__init__.py`
- Key symbols: `create_app()`, `create_default_app()`, `BenchState`, `FaultOverrides`, `CmdAction`, `ALLOWED_COMMANDS`, `SstSim`, `parse_blackbox_dump()`, `SstTelemetry`, `ST_*`, `FAULT_*`.

## State Machine
`BenchState` tracks `FaultOverrides` toggles and `speed_scale` (`1.0` / `0.1`) synchronized via `asyncio.Lock`.

## Local Invariants
- `INVARIANT:` Importing `bench_ui` has zero filesystem or simulator side effects.
- `INVARIANT:` `SstTelemetry` and `SstCanLogEntry` match `sim_plant/sst_sim_api.h` byte-for-byte; cross-origin WebSockets are rejected with `1008`.

## Boundary Tests
- `tests/unit/test_bench_contracts.py`
- `tests/sil/test_ui_bridge.py`
