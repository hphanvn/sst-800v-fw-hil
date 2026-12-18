# Architecture Decisions & Dead Ends

Append new entries at the bottom. Never delete rejected options—this prevents future AI sessions from re-proposing dead ends.

## ADR-001: Zero-Heap Portable C11 Core with HAL Vtable (2026-12-17)
- **Status:** Accepted
- **Context:** 1 MW 800V SST firmware must execute identically in host SIL (Linux/Windows) and bare-metal STM32H743/G474 without `#ifdef` sprawl.
- **Decision:** Isolate all control, FSM, OTA, SSO, WWDG, and blackbox logic in `firmware/{common,supervisor,power_cell}` using `SstHalOps_t` function-pointer vtable and static rings/pools.
- **Rejected:**
  - *FreeRTOS/CMSIS direct calls in core:* Broke deterministic 250 ns virtual-time SIL and host ASan/UBSan testing.
  - *Dynamic `malloc` for event/blackbox buffers:* Violated DO-178/safety determinism; replaced with `MemPool_t`, `SpscRing_t`, and `DoubleBuf_t`.
- **Consequences:** Enforced mechanically by `tests/unit/check_zero_heap.py` and `-Wall -Wextra -Werror -Wpedantic -Wshadow -Wconversion`.

## ADR-002: Break `hal_sim <-> sim_plant` Cycle via `sim_hal_adapter` (2026-12-17)
- **Status:** Accepted
- **Context:** Previously `firmware/hal/sim/hal_sim.c` included `sim_plant/sim_orchestrator.h` while `sim_plant` included `firmware/hal/sim/flash_sim.h`, creating a circular dependency and exposing `ota_mgr.h` inside `flash_sim.c`.
- **Decision:** Move `hal_sim.{c,h}` into `sim_plant/sim_hal_adapter.{c,h}` and move `OTA_*` wire-format constants into `firmware/common/sst_types.h`.
- **Rejected:**
  - *Allowing bidirectional `hal_sim <-> sim_plant` in `boundaries.json`:* Defeated acyclic container layering and prevented independent `hal_sim` builds.
- **Consequences:** `hal_sim` depends solely on `common`; `sim_plant` depends downward on `common`, `supervisor`, `power_cell`, and `hal_sim`.

## ADR-003: Single Front Doors (`public_api.h`, `__init__.py`) & Tightened CMake Includes (2026-12-17)
- **Status:** Accepted
- **Context:** Flat `target_include_directories` in `CMakeLists.txt` allowed any translation unit to deep-include private headers across containers.
- **Decision:** Restrict CMake `PUBLIC` include dir to repo root (`${CMAKE_CURRENT_SOURCE_DIR}`) and require cross-container `#include "firmware/<name>/public_api.h"` (and `from bench_ui import ...` in Python).
- **Rejected:**
  - *Keep flat include paths and rely only on regex linting:* Compiler would silently accept new deep-includes if `boundaries.json` was bypassed.
- **Consequences:** Enforced by both the C compiler and `scripts/check_boundaries.py`.

## ADR-004: Zero-Side-Effect `bench_ui` Factory & Split Modules (2026-12-17)
- **Status:** Accepted
- **Context:** `bench_ui/sim_bridge.py` (391 lines) and `bench_ui/server.py` (328 lines) exceeded the 300-line ceiling, and `server.py` booted `SstSim` at module import time.
- **Decision:** Split into `sim_abi.py`, `blackbox_parser.py`, `sim_bridge.py`, `bench_state.py`, and `server.py`; replace module-level `app = create_app(...)` with `create_default_app()` factory.
- **Rejected:**
  - *Raising `max_file_lines` to 400:* Encouraged mixed responsibilities and diluted AI context windows.
- **Consequences:** `tests/unit/test_bench_contracts.py` can import `bench_ui` and test `parse_blackbox_dump` / `FaultOverrides` without a compiled shared library.
