// File: sim_plant/sim_hal_adapter.c
// Responsibility: Implements simulated HAL callbacks bridging firmware SstHalOps_t to SstSimContext_t.
// Contract: Routes contactors, PWM gates, FDCAN TX, flash, reboot, and blackbox calls into SIL.
// Invariant: INVARIANT: Never allocates heap memory or blocks on OS synchronization.
#include "sim_hal_adapter.h"
#include "firmware/hal/sim/public_api.h"
#include "firmware/supervisor/public_api.h"
#include "sim_orchestrator.h"

static void sim_set_contactors(void *ctx_ptr, bool precharge_closed, bool main_closed) {
    SstSimContext_t *ctx        = (SstSimContext_t *)ctx_ptr;
    ctx->plant.precharge_closed = precharge_closed;
    ctx->plant.main_closed      = main_closed;
}

static void sim_set_pwm_enable(void *ctx_ptr, uint8_t cell_id, bool enable) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    if (cell_id < 2U) {
        ctx->plant.gate_enable[cell_id] = enable;
    }
}

static bool sim_can_send(void *ctx_ptr, uint32_t id, const uint8_t *data, uint8_t dlc) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return sim_orchestrator_can_tx_from_sup(ctx, id, data, dlc);
}

static bool sim_flash_read(void *ctx_ptr, uint8_t bank, uint32_t offset, uint8_t *buf, size_t len) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return flash_sim_read(&ctx->flash, bank, offset, buf, len);
}

static bool sim_flash_write(void *ctx_ptr, uint8_t bank, uint32_t offset, const uint8_t *buf, size_t len) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return flash_sim_write(&ctx->flash, bank, offset, buf, len);
}

static bool sim_flash_read_opt(void *ctx_ptr, uint8_t *buf, size_t len) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return flash_sim_read_opt(&ctx->flash, buf, len);
}

static bool sim_flash_write_opt(void *ctx_ptr, const uint8_t *buf, size_t len) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return flash_sim_write_opt(&ctx->flash, buf, len);
}

static void sim_request_reboot(void *ctx_ptr, SstResetReason_t reason) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    ctx->pending_reboot  = true;
    ctx->reboot_reason   = reason;
}

static bool sim_dump_blackbox(void *ctx_ptr, const uint8_t *data, size_t len) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return flash_sim_write_blackbox(&ctx->flash, data, len);
}

static void sim_log_msg(void *ctx_ptr, const char *msg) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    comms_ao_log(&ctx->sup.comms, msg);
}

static uint64_t sim_get_time_ns(void *ctx_ptr) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return ctx->sim_time_ns;
}

static bool sim_get_interlock_closed(void *ctx_ptr) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return !ctx->fault_estop;
}

static bool sim_get_active_bank_crc_ok(void *ctx_ptr) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    return flash_sim_verify_bank_crc(&ctx->flash, ctx->sup.ota.boot.active_bank);
}

void sim_hal_adapter_bind(SstHalOps_t *hal, SstSimContext_t *ctx) {
    hal->user_ctx               = ctx;
    hal->set_contactors         = sim_set_contactors;
    hal->set_pwm_enable         = sim_set_pwm_enable;
    hal->can_send               = sim_can_send;
    hal->flash_read             = sim_flash_read;
    hal->flash_write            = sim_flash_write;
    hal->flash_read_opt         = sim_flash_read_opt;
    hal->flash_write_opt        = sim_flash_write_opt;
    hal->request_reboot         = sim_request_reboot;
    hal->dump_blackbox          = sim_dump_blackbox;
    hal->log_msg                = sim_log_msg;
    hal->get_time_ns            = sim_get_time_ns;
    hal->get_interlock_closed   = sim_get_interlock_closed;
    hal->get_active_bank_crc_ok = sim_get_active_bank_crc_ok;
}
