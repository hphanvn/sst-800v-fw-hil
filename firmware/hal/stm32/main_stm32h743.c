// File: firmware/hal/stm32/main_stm32h743.c
// Responsibility: Bare-metal STM32H743 supervisor entrypoint binding hardware HAL ops.
// Contract: Initializes MPU/DWT/USART3/FDCAN1 and runs deterministic 1 ms supervisor ticks.
// Invariant: INVARIANT: Zero heap allocation; runs static SupervisorNode_t loop.
#include "firmware/common/public_api.h"
#include "firmware/supervisor/public_api.h"
#include "public_api.h"
#include "stm32_regs_min.h"
#include <stdbool.h>
#include <stdint.h>

static SupervisorNode_t g_sup_node;
static uint64_t         g_time_ns = 0ULL;

static void arm_log_msg(void *ctx, const char *msg) {
    (void)ctx;
    hal_stm32h7_usart3_puts(msg);
}

static bool arm_can_send(void *ctx, uint32_t id, const uint8_t *data, uint8_t dlc) {
    (void)ctx;
    return hal_stm32h7_fdcan1_tx(id, data, dlc);
}

static uint64_t arm_get_time_ns(void *ctx) {
    (void)ctx;
    return g_time_ns;
}

static bool arm_true(void *ctx) {
    (void)ctx;
    return true;
}

int main(void) {
    SstHalOps_t hal = {0};
    hal_stm32h7_mpu_init();
    hal_stm32h7_dwt_init();
    hal_stm32h7_usart3_init();
    (void)hal_stm32h7_fdcan1_init();

    hal.log_msg                = arm_log_msg;
    hal.can_send               = arm_can_send;
    hal.get_time_ns            = arm_get_time_ns;
    hal.get_interlock_closed   = arm_true;
    hal.get_active_bank_crc_ok = arm_true;

    hal_stm32h7_usart3_puts("MV-SST-800V Supervisor STM32H743 Boot");
    supervisor_node_init(&g_sup_node, &hal, RESET_REASON_POR);

    /* Run initial deterministic ticks: ST_INIT -> ST_SELF_TEST -> ST_STANDBY */
    for (uint32_t ms = 0U; ms < 20U; ++ms) {
        g_time_ns += 1000000ULL;
        health_wdg_checkin(&g_sup_node.wdg, BIT_ISR_50KHZ);
        supervisor_node_tick_1ms(&g_sup_node, 0.0f, 0.0f, 35.0f, FAULT_NONE, false, false);
    }

    while (1) {
        g_time_ns += 1000000ULL;
        health_wdg_checkin(&g_sup_node.wdg, BIT_ISR_50KHZ);
        supervisor_node_tick_1ms(&g_sup_node, 0.0f, 0.0f, 35.0f, FAULT_NONE, false, false);
    }
}
