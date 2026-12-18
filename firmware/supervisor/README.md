# Container: `supervisor`

## Responsibility
Owns 1 ms HV supervisor orchestration: FSM (`hv_fsm`), FDCAN/UART comms (`comms_ao`), Dual-Bank A/B OTA (`ota_mgr`), 22 Hz SSO Goertzel monitor (`sso_monitor`), 600-cycle fault blackbox (`blackbox`), and `[4 ms, 12 ms]` WWDG (`health_wdg`).

## Front-Door Contract
- Entry point: `firmware/supervisor/public_api.h`
- Key symbols: `SupervisorNode_t`, `supervisor_node_init()`, `supervisor_node_tick_1ms()`, `hv_fsm_*`, `ota_*`, `blackbox_*`, `health_wdg_*`, `sso_monitor_*`, `comms_ao_*`.

## State Machine
`ST_INIT -> ST_SELF_TEST -> ST_STANDBY -> ST_PRECHARGE -> ST_SOFT_START -> ST_ACTIVE <-> ST_DERATING` (any fault -> `ST_FAULT_LATCHED`).

## Local Invariants
- `INVARIANT:` Latched faults open contactors and disable PWM immediately; clear requires `Vbus < 50V` and `Tj < 95C`.
- `INVARIANT:` OTA staging is restricted to `ST_STANDBY`; trial boots auto-rollback on WWDG reset before 5 healthy windows.

## Boundary Tests
- `tests/unit/test_unit_main.c` (`test_fsm_guards`, `test_sso_and_wdg`, `test_blackbox_and_ota_bounds`)
- `tests/sil/test_fault_injection.py` (`test_01`..`test_12`)
