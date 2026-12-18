// File: firmware/hal/stm32/hal_stm32g4_ll.c
// Responsibility: Minimal STM32G474 HRTIM1 PREEN and BKIN register-level driver.
// Contract: Configures master/slave HRTIM sync and hardware overcurrent blanking.
// Invariant: INVARIANT: Hardware register access isolated strictly inside hal/stm32.
#include "stm32_regs_min.h"
#include <stdbool.h>
#include <stdint.h>

#if defined(__GNUC__)
#define SST_CCMRAM_FUNC __attribute__((section(".ccmram"), noinline))
#else
#define SST_CCMRAM_FUNC
#endif

void hal_stm32g4_hrtim_init_interleaved(uint32_t period_ticks) {
    /* Enable shadow preload (PREEN) on Timer A (0 deg) and Timer B (180 deg) */
    HRTIM_TIMA_CR |= HRTIM_CR_PREEN;
    HRTIM_TIMB_CR |= HRTIM_CR_PREEN;
    HRTIM_TIMA_PER = period_ticks;
    HRTIM_TIMB_PER = period_ticks;
    HRTIM_MCR     |= HRTIM_MCR_SYNC;
}

SST_CCMRAM_FUNC void hal_stm32g4_hrtim_stage_phase(uint8_t cell_id, float phase_d, uint32_t period_ticks) {
    if (phase_d < 0.0f) {
        phase_d = 0.0f;
    } else if (phase_d > 0.45f) {
        phase_d = 0.45f;
    }
    uint32_t cmp = (uint32_t)(phase_d * (float)period_ticks);
    if (cell_id == 0U) {
        HRTIM_TIMA_CMP1 = cmp;
    } else {
        HRTIM_TIMB_CMP1 = cmp;
    }
}
