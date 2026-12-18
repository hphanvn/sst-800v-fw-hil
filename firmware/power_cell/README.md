# Container: `power_cell`

## Responsibility
Owns 50 kHz DAB cascaded voltage/current PI control (`control_loop`), fail-safe phase clamp (`safety_clamp`), HRTIM shadow preload, and sub-microsecond BKIN ISR handling (`power_cell_node`).

## Front-Door Contract
- Entry point: `firmware/power_cell/public_api.h`
- Key symbols: `PowerCellNode_t`, `power_cell_init()`, `power_cell_on_can_rx()`, `power_cell_hrtim_preload_latch()`, `power_cell_isr_50khz()`, `power_cell_bkin_isr()`, `safety_clamp_phase()`.

## State Machine
Per-cell shadow-to-active PWM latch (`pwm_shadow_en -> pwm_active_en`) with latched `cell_faults`.

## Local Invariants
- `INVARIANT:` `safety_clamp_phase()` forces `0.0f` on NaN/±Inf and clamps to `[0.0, 0.45]`; clamp failure latches `FAULT_CTRL_NAN_OR_BOUNDS`.
- `INVARIANT:` `power_cell_bkin_isr()` disables active and shadow PWM immediately.

## Boundary Tests
- `tests/unit/test_unit_main.c` (`test_safety_clamp`)
- `tests/sil/test_fault_injection.py` (`test_02`, `test_03`, `test_07`, `test_08`, `test_09`)
