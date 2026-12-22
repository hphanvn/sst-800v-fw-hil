# MV-SST-800V — Agent Context

> Global engineering guardrails, `review-verify-loop`, and `/ai-coding-patterns` load from `hphanvn/gemini-agent-config` and Antigravity Cloud. Keep this file strictly project-specific.

## Stack & Layout
- `firmware/{common,supervisor,power_cell,hal}` — Portable C11 firmware (STM32H743 supervisor + STM32G474 power cell; zero-heap core)
- `sim_plant/` — 250 ns virtual-time electrical/thermal SIL/HIL digital twin & C ABI (`libsst_sim.so`)
- `bench_ui/` — FastAPI + WebSocket 3D SCADA bench
- `renode/`, `tests/`, `scripts/` — Renode scripts, fault-injection suites, and verification tooling (see `PROJECT_MAP.md`)

## Commands
- **Canonical verify:** `make verify` (`python3 scripts/verify.py`)
- **ASan / UBSan verify:** `make verify-asan` (`python3 scripts/verify.py --asan`)
- **Boundaries only:** `make check-boundaries` (`python3 scripts/check_boundaries.py`)

## Project Invariants
- **Zero-heap portable core:** `firmware/{common,supervisor,power_cell}` use zero OS headers, zero `<stdlib.h>`/`<stdio.h>`, zero heap, and `< 250` lines/file.
- **Single Front Door:** Cross-container includes/imports go exclusively through `public_api.h` or `__init__.py` (enforced by `boundaries.json`).
- **Fail-safe clamp & latched faults:** Non-finite DAB phase commands force `0.0f`; latched faults de-energize contactors and PWM immediately.
- **Watchdog & OTA interlock:** WWDG enforces `[4 ms, 12 ms]` check-ins; OTA staging is restricted to `ST_STANDBY` with 5-window trial confirmation.
- **250 ns LEB / BKIN:** Hardware BKIN ignores benign `<= 250 ns` turn-on spikes and trips sustained shorts in `<= 500 ns`.
