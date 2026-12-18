# Project Map — MV-SST-800V

## Canonical Verify Command
`make verify` (or `python3 scripts/verify.py`)
Boundary check only: `python3 scripts/check_boundaries.py`

## Containers
| Container | Path | Front Door | Allowed Deps | Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| `common` | `firmware/common` | `firmware/common/public_api.h` | `[]` | Shared types, HAL vtable, OS adapter, atomics, CRC, CAN proto, lock-free IPC |
| `supervisor` | `firmware/supervisor` | `firmware/supervisor/public_api.h` | `["common"]` | HV FSM, comms AO, OTA A/B manager, SSO Goertzel monitor, blackbox, WWDG |
| `power_cell` | `firmware/power_cell` | `firmware/power_cell/public_api.h` | `["common"]` | 50 kHz DAB cascaded PI loop, `safety_clamp`, HRTIM preload, BKIN ISR |
| `hal_sim` | `firmware/hal/sim` | `firmware/hal/sim/public_api.h` | `["common"]` | File-backed dual-bank flash, option bytes, and blackbox dump persistence |
| `hal_stm32` | `firmware/hal/stm32` | `firmware/hal/stm32/public_api.h` | `["common", "supervisor"]` | Bare-metal STM32H743 startup, MPU, USART3, FDCAN1, and STM32G474 HRTIM LL |
| `sim_plant` | `sim_plant` | `sim_plant/public_api.h` | `["common", "supervisor", "power_cell", "hal_sim"]` | 250 ns virtual-time electrical/thermal plant, SIL orchestrator, HAL adapter, C ABI |
| `bench_ui` | `bench_ui` | `bench_ui/__init__.py` | `[]` (ctypes ABI at runtime) | FastAPI + WebSocket SCADA server, ctypes bridge, blackbox parser, 3D Web UI |

## Global Invariants
- **Zero-Heap Portable Core:** `firmware/{common,supervisor,power_cell}` use zero OS headers, zero `<stdlib.h>`/`<stdio.h>`, zero heap, and `< 250` lines/file.
- **Single Front Door:** Cross-container imports/includes must pass through the target container's Front Door (`public_api.h` or `__init__.py`).
- **Fail-Safe Clamp & Latched Faults:** Non-finite DAB phase commands force `0.0f`; latched faults de-energize contactors and PWM immediately.
- **Windowed Watchdog & OTA Interlock:** WWDG enforces `[4 ms, 12 ms]` checkins; OTA staging is restricted to `ST_STANDBY` with 5-window trial confirmation.
- **250 ns LEB / BKIN:** Hardware BKIN ignores benign `<= 250 ns` turn-on spikes and trips sustained shorts in `<= 500 ns`.

## Deeper Docs (Tier 2 & Tier 3)
- Container contracts: `<container>/README.md` inside each container directory above
- Architecture Decisions & Dead Ends: `docs/DECISIONS.md`
