// File: firmware/hal/stm32/stm32_regs_min.h
// Responsibility: Minimal CMSIS-free memory-mapped register definitions for STM32H7/G4.
// Contract: Provides MMIO base addresses and bitfields for MPU, DWT, USART3, FDCAN1, HRTIM1.
// Invariant: INVARIANT: Private to hal/stm32; never included by portable firmware containers.
#ifndef STM32_REGS_MIN_H
#define STM32_REGS_MIN_H

#include <stdint.h>

#define __IO volatile

/* Core Cortex-M7 Peripherals */
#define SCB_BASE        0xE000ED00UL
#define SCB_CPACR       (*(__IO uint32_t *)(SCB_BASE + 0x88UL))
#define SCB_CCR         (*(__IO uint32_t *)(SCB_BASE + 0x14UL))

#define MPU_BASE        0xE000ED90UL
#define MPU_TYPE        (*(__IO uint32_t *)(MPU_BASE + 0x00UL))
#define MPU_CTRL        (*(__IO uint32_t *)(MPU_BASE + 0x04UL))
#define MPU_RNR         (*(__IO uint32_t *)(MPU_BASE + 0x08UL))
#define MPU_RBAR        (*(__IO uint32_t *)(MPU_BASE + 0x0CUL))
#define MPU_RASR        (*(__IO uint32_t *)(MPU_BASE + 0x10UL))

#define COREDEBUG_DEMCR (*(__IO uint32_t *)0xE000EDFCUL)
#define DWT_CTRL        (*(__IO uint32_t *)0xE0001000UL)
#define DWT_CYCCNT      (*(__IO uint32_t *)0xE0001004UL)

#define SYSTICK_CTRL    (*(__IO uint32_t *)0xE000E010UL)
#define SYSTICK_LOAD    (*(__IO uint32_t *)0xE000E014UL)
#define SYSTICK_VAL     (*(__IO uint32_t *)0xE000E018UL)

/* STM32H743 Peripherals (RM0433) */
#define RCC_BASE        0x58024400UL
#define RCC_AHB4ENR     (*(__IO uint32_t *)(RCC_BASE + 0xE0UL))
#define RCC_APB1LENR    (*(__IO uint32_t *)(RCC_BASE + 0xE8UL))
#define RCC_APB1HENR    (*(__IO uint32_t *)(RCC_BASE + 0xECUL))

#define GPIOD_BASE      0x58020C00UL
#define GPIOD_MODER     (*(__IO uint32_t *)(GPIOD_BASE + 0x00UL))
#define GPIOD_AFRL      (*(__IO uint32_t *)(GPIOD_BASE + 0x20UL))
#define GPIOD_AFRH      (*(__IO uint32_t *)(GPIOD_BASE + 0x24UL))

#define USART3_BASE     0x40004800UL
#define USART3_CR1      (*(__IO uint32_t *)(USART3_BASE + 0x00UL))
#define USART3_BRR      (*(__IO uint32_t *)(USART3_BASE + 0x0CUL))
#define USART3_ISR      (*(__IO uint32_t *)(USART3_BASE + 0x1CUL))
#define USART3_TDR      (*(__IO uint32_t *)(USART3_BASE + 0x28UL))
#define USART_ISR_TXE   (1UL << 7)

#define FDCAN1_BASE     0x4000A000UL
#define FDCAN1_CCCR     (*(__IO uint32_t *)(FDCAN1_BASE + 0x18UL))
#define FDCAN1_NBTP     (*(__IO uint32_t *)(FDCAN1_BASE + 0x1CUL))
#define FDCAN1_TXBAR    (*(__IO uint32_t *)(FDCAN1_BASE + 0xD0UL))

#define FLASH_H7_BASE   0x52002000UL
#define FLASH_H7_OPTCR  (*(__IO uint32_t *)(FLASH_H7_BASE + 0x18UL))

#define D2_SRAM1_BASE   0x30000000UL

/* STM32G474 HRTIM1 Registers (RM0440) */
#define HRTIM1_BASE     0x40016800UL
#define HRTIM_MCR       (*(__IO uint32_t *)(HRTIM1_BASE + 0x00UL))
#define HRTIM_TIMA_CR   (*(__IO uint32_t *)(HRTIM1_BASE + 0x80UL))
#define HRTIM_TIMA_PER  (*(__IO uint32_t *)(HRTIM1_BASE + 0x9CUL))
#define HRTIM_TIMA_CMP1 (*(__IO uint32_t *)(HRTIM1_BASE + 0xA4UL))
#define HRTIM_TIMB_CR   (*(__IO uint32_t *)(HRTIM1_BASE + 0x100UL))
#define HRTIM_TIMB_PER  (*(__IO uint32_t *)(HRTIM1_BASE + 0x11CUL))
#define HRTIM_TIMB_CMP1 (*(__IO uint32_t *)(HRTIM1_BASE + 0x124UL))
#define HRTIM_CR_PREEN  (1UL << 27)
#define HRTIM_MCR_SYNC  (1UL << 16)

#endif /* STM32_REGS_MIN_H */
