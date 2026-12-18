// File: firmware/hal/stm32/hal_stm32h7_mpu.c
// Responsibility: Minimal STM32H743 MPU, DWT, USART3, and FDCAN1 bare-metal drivers.
// Contract: Configures D2 SRAM1 non-cacheable DMA region and serial/CAN peripherals.
// Invariant: INVARIANT: Hardware register access isolated strictly inside hal/stm32.
#include "stm32_regs_min.h"
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* 32-byte aligned D2 SRAM1 DMA buffer for FDCAN/ADC descriptors */
__attribute__((section(".ram_d2_dma"), aligned(32)))
uint8_t g_d2_dma_ring[1024];

void hal_stm32h7_mpu_init(void) {
    /* Region 0: D2 SRAM1 0x30000000, 256 KB, Non-Cacheable (TEX=1, C=0, B=0) */
    MPU_CTRL = 0U;
    MPU_RNR  = 0U;
    MPU_RBAR = D2_SRAM1_BASE;
    MPU_RASR = (1UL << 28) |       /* XN */
               (3UL << 24) |       /* Full access */
               (1UL << 19) |       /* TEX = 1 (Normal Non-Cacheable) */
               (17UL << 1) |       /* Size = 2^(17+1) = 256 KB */
               1UL;                /* Enable */
    MPU_CTRL = (1UL << 2) | 1UL;   /* PRIVDEFENA | ENABLE */
    __asm__ volatile("dsb sy\nisb sy" ::: "memory");
}

void hal_stm32h7_dwt_init(void) {
    COREDEBUG_DEMCR |= (1UL << 24);
    DWT_CYCCNT       = 0U;
    DWT_CTRL        |= 1UL;
}

void hal_stm32h7_usart3_init(void) {
    RCC_AHB4ENR  |= (1UL << 3);  /* GPIOD */
    RCC_APB1LENR |= (1UL << 18); /* USART3 */
    /* PD8 = USART3_TX (AF7), PD9 = USART3_RX (AF7) */
    GPIOD_MODER   = (GPIOD_MODER & ~(0xFUL << 16)) | (0xAUL << 16);
    GPIOD_AFRH    = (GPIOD_AFRH & ~0xFFUL) | 0x77UL;
    USART3_BRR    = 64000000UL / 115200UL;
    USART3_CR1    = (1UL << 3) | (1UL << 2) | 1UL; /* TE | RE | UE */
}

void hal_stm32h7_usart3_puts(const char *s) {
    if (s == NULL) {
        return;
    }
    while (*s != '\0') {
        while ((USART3_ISR & USART_ISR_TXE) == 0U) {
        }
        USART3_TDR = (uint32_t)(uint8_t)(*s++);
    }
    while ((USART3_ISR & USART_ISR_TXE) == 0U) {
    }
    USART3_TDR = (uint32_t)'\r';
    while ((USART3_ISR & USART_ISR_TXE) == 0U) {
    }
    USART3_TDR = (uint32_t)'\n';
}

bool hal_stm32h7_fdcan1_init(void) {
    RCC_APB1HENR |= (1UL << 8); /* FDCAN */
    FDCAN1_CCCR  |= 1UL;        /* INIT */
    FDCAN1_CCCR  |= (1UL << 1); /* CCE */
    FDCAN1_NBTP   = 0x06000A03UL;
    FDCAN1_CCCR  &= ~1UL;
    return true;
}

bool hal_stm32h7_fdcan1_tx(uint32_t id, const uint8_t *data, uint8_t dlc) {
    (void)id;
    (void)data;
    (void)dlc;
    FDCAN1_TXBAR = 1UL;
    return true;
}
