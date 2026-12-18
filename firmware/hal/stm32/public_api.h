// File: firmware/hal/stm32/public_api.h
// Responsibility: Single Front Door for the STM32 bare-metal HAL container.
// Contract: Declares MPU, DWT, USART3, and FDCAN1 driver entry points for supervisor boot.
// Invariant: INVARIANT: Hardware register definitions stay private inside hal/stm32.
#ifndef HAL_STM32_PUBLIC_API_H
#define HAL_STM32_PUBLIC_API_H

#include <stdbool.h>
#include <stdint.h>

void hal_stm32h7_mpu_init(void);
void hal_stm32h7_dwt_init(void);
void hal_stm32h7_usart3_init(void);
void hal_stm32h7_usart3_puts(const char *s);
bool hal_stm32h7_fdcan1_init(void);
bool hal_stm32h7_fdcan1_tx(uint32_t id, const uint8_t *data, uint8_t dlc);

#endif /* HAL_STM32_PUBLIC_API_H */
