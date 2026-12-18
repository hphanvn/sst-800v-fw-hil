# Container: `hal_stm32`

## Responsibility
Owns bare-metal STM32H743 startup, linker script, MPU D2 SRAM1 config, USART3/FDCAN1 drivers, and STM32G474 HRTIM1/BKIN low-level setup.

## Front-Door Contract
- Entry point: `firmware/hal/stm32/public_api.h`
- Key symbols: `hal_stm32h7_mpu_init()`, `hal_stm32h7_dwt_init()`, `hal_stm32h7_usart3_init()`, `hal_stm32h7_usart3_puts()`, `hal_stm32h7_fdcan1_init()`, `hal_stm32h7_fdcan1_tx()`.

## State Machine
Boot sequence (`Reset_Handler -> main() -> ST_INIT -> ST_SELF_TEST -> ST_STANDBY`).

## Local Invariants
- `INVARIANT:` Raw MMIO register definitions (`stm32_regs_min.h`) stay private inside `hal_stm32`.
- `INVARIANT:` Zero dynamic heap allocation.

## Boundary Tests
- Cross-compile ELF build (`arm-none-eabi-gcc`) + `tests/unit/check_zero_heap.py --nm arm-none-eabi-nm`
- `renode/test_supervisor.robot`
