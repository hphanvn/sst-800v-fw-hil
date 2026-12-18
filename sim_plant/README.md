# Container: `sim_plant`

## Responsibility
Owns the 250 ns virtual-time electrical/thermal plant (`sst_plant`), SIL tick orchestrator (`sim_orchestrator`), HAL callback adapter (`sim_hal_adapter`), and exported C ABI (`sst_sim_api`).

## Front-Door Contract
- Entry point: `sim_plant/public_api.h`
- Key symbols: `SstSimHandle_t`, `SstTelemetry_t`, `SstCanLogEntry_t`, `sst_sim_create()`, `sst_sim_destroy()`, `sst_sim_step_us()`, `sst_sim_step_ms()`, `sst_sim_cmd_*`, `sst_sim_inject_*`, `sst_sim_get_*`.

## State Machine
Deterministic 250 ns sub-step loop (`80 ticks = 20 us` PWM cycle; `4000 ticks = 1 ms` supervisor tick) + simulated reboot on `pending_reboot`.

## Local Invariants
- `INVARIANT:` 250 ns LEB masks turn-on spikes at ticks 0/40; sustained OCP trips BKIN in `<= 500 ns`.
- `INVARIANT:` All C ABI float inputs are finite-checked and clamped at the border.

## Boundary Tests
- `tests/sil/test_fault_injection.py` (`test_01`..`test_12`)
