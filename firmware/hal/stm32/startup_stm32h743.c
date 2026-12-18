// File: firmware/hal/stm32/startup_stm32h743.c
// Responsibility: Cortex-M7 vector table, Reset_Handler, .data copy, and .bss zero-init.
// Contract: Initializes C runtime statics and invokes main() on bare-metal STM32H743.
// Invariant: INVARIANT: Zero external startup dependencies; linker symbols from stm32h743.ld.
#include "stm32_regs_min.h"
#include <stddef.h>
#include <stdint.h>

extern uint32_t _estack;
extern uint32_t _sidata, _sdata, _edata;
extern uint32_t _siitcm, _sitcm, _eitcm;
extern uint32_t _sbss, _ebss;
extern int main(void);

void Reset_Handler(void);
void Default_Handler(void);

/* Minimal bare-metal memcpy/memset for -nostdlib builds */
void *memcpy(void *dst, const void *src, size_t n) {
    volatile uint8_t       *d = (volatile uint8_t *)dst;
    const volatile uint8_t *s = (const volatile uint8_t *)src;
    for (size_t i = 0U; i < n; ++i) {
        d[i] = s[i];
    }
    return dst;
}

void *memset(void *dst, int c, size_t n) {
    volatile uint8_t *d = (volatile uint8_t *)dst;
    for (size_t i = 0U; i < n; ++i) {
        d[i] = (uint8_t)c;
    }
    return dst;
}

__attribute__((section(".isr_vector"), used))
void (*const g_vectors[16])(void) = {
    (void (*)(void))(&_estack),
    Reset_Handler,
    Default_Handler, /* NMI */
    Default_Handler, /* HardFault */
    Default_Handler, /* MemManage */
    Default_Handler, /* BusFault */
    Default_Handler, /* UsageFault */
    0, 0, 0, 0,      /* Reserved */
    Default_Handler, /* SVCall */
    Default_Handler, /* DebugMonitor */
    0,               /* Reserved */
    Default_Handler, /* PendSV */
    Default_Handler  /* SysTick */
};

void Reset_Handler(void) {
    uint32_t *src = &_sidata;
    uint32_t *dst = &_sdata;
    while (dst < &_edata) {
        *dst++ = *src++;
    }
    src = &_siitcm;
    dst = &_sitcm;
    while (dst < &_eitcm) {
        *dst++ = *src++;
    }
    dst = &_sbss;
    while (dst < &_ebss) {
        *dst++ = 0U;
    }

    /* Enable CP10/CP11 full access (FPU) */
    SCB_CPACR |= (0xFUL << 20);
    __asm__ volatile("dsb sy\nisb sy" ::: "memory");

    (void)main();
    while (1) {
        __asm__ volatile("wfi");
    }
}

void Default_Handler(void) {
    while (1) {
        __asm__ volatile("nop");
    }
}
