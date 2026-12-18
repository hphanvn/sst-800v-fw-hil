# Container: `hal_sim`

## Responsibility
Owns host file-backed simulation of dual-bank flash (`flash_bank_a.bin`, `flash_bank_b.bin`), option bytes (`option_bytes.bin`), and blackbox binary dumps (`blackbox_dump.bin`). Excludes plant physics and orchestration.

## Front-Door Contract
- Entry point: `firmware/hal/sim/public_api.h`
- Key symbols: `SstFlashSim_t`, `flash_sim_init()`, `flash_sim_read()`, `flash_sim_write()`, `flash_sim_read_opt()`, `flash_sim_write_opt()`, `flash_sim_verify_bank_crc()`, `flash_sim_write_blackbox()`.

## State Machine
Stateless file-backed storage initialized once per working directory (`initialized` flag).

## Local Invariants
- `INVARIANT:` All reads/writes bounds-check `offset + len <= FLASH_SIM_BANK_SIZE` and return explicit `bool` status.
- `INVARIANT:` Depends only on `common`; never imports `sim_plant` or `supervisor`.

## Boundary Tests
- `tests/sil/test_fault_injection.py` (`test_08_800v_dead_short_bkin_and_blackbox`, `test_11_ota_interlock_confirm_and_auto_rollback`)
