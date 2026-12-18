// File: sim_plant/sst_sim_api.c
// Responsibility: Implements exported C ABI functions wrapping SstSimContext_t for ctypes.
// Contract: Marshals commands, fault injections, telemetry snapshots, CAN/UART logs, and blackbox.
// Invariant: INVARIANT: All float inputs are finite-checked and clamped at the C ABI border.
#include "sst_sim_api.h"
#include "sim_orchestrator.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

SST_API SstSimHandle_t *sst_sim_create(const char *work_dir) {
    SstSimContext_t *ctx = (SstSimContext_t *)calloc(1U, sizeof(SstSimContext_t));
    if (ctx == NULL) {
        return NULL;
    }
    sim_orchestrator_init(ctx, work_dir);
    return ctx;
}

SST_API void sst_sim_destroy(SstSimHandle_t *ctx) {
    free(ctx);
}

SST_API void sst_sim_step_us(SstSimHandle_t *ctx, uint64_t duration_us) {
    if (ctx != NULL) {
        sim_orchestrator_step_us(ctx, duration_us);
    }
}

SST_API void sst_sim_step_ms(SstSimHandle_t *ctx, uint32_t duration_ms) {
    if (ctx != NULL) {
        sim_orchestrator_step_us(ctx, (uint64_t)duration_ms * 1000ULL);
    }
}

SST_API void sst_sim_cmd_start(SstSimHandle_t *ctx) {
    if (ctx != NULL) {
        hv_fsm_post_cmd(&ctx->sup.fsm, EV_CMD_START);
    }
}

SST_API void sst_sim_cmd_stop(SstSimHandle_t *ctx) {
    if (ctx != NULL) {
        hv_fsm_post_cmd(&ctx->sup.fsm, EV_CMD_STOP);
    }
}

SST_API void sst_sim_cmd_clear_fault(SstSimHandle_t *ctx) {
    if (ctx == NULL) {
        return;
    }
    ctx->hw_fault_latched          = FAULT_NONE;
    ctx->fault_estop               = false;
    ctx->fault_cut_can             = false;
    ctx->fault_kill_cell2          = false;
    ctx->fault_freeze_fsm          = false;
    ctx->fault_bypass_precharge    = false;
    ctx->plant.bus_short_active    = false;
    ctx->plant.bkin_latched        = false;
    ctx->plant.short_onset_ns      = 0ULL;
    ctx->plant.inrush_onset_ns     = 0ULL;
    ctx->plant.peak_inrush_a       = 0.0;
    ctx->cells[0].cell_faults      = FAULT_NONE;
    ctx->cells[1].cell_faults      = FAULT_NONE;
    ctx->sup.sso.severe_fault      = false;
    ctx->sup.sso.warn_active       = false;
    comms_ao_clear_faults(&ctx->sup.comms);
    ctx->sup.fsm.inputs.faults_in = FAULT_NONE;
    ctx->sup.fsm.inputs.v_bus     = (float)ctx->plant.v_bus_meas;
    ctx->sup.fsm.inputs.tj_c      = (float)ctx->plant.tj_c;
    hv_fsm_post_cmd(&ctx->sup.fsm, EV_CLEAR_FAULT);
    if (ctx->sup.fsm.state == ST_STANDBY) {
        blackbox_rearm(&ctx->sup.blackbox);
    }
}

SST_API void sst_sim_cmd_estop(SstSimHandle_t *ctx, uint8_t active) {
    if (ctx != NULL) {
        ctx->fault_estop = (active != 0U);
    }
}

SST_API void sst_sim_set_load_kw(SstSimHandle_t *ctx, float kw, float ramp_us) {
    if ((ctx != NULL) && fw_is_finite_f32(kw) && fw_is_finite_f32(ramp_us)) {
        sst_plant_set_load(&ctx->plant, fw_clampf(kw, 0.0f, 5000.0f),
                           fw_clampf(ramp_us, 0.0f, 1.0e7f));
    }
}

SST_API void sst_sim_set_grid_sag(SstSimHandle_t *ctx, float sag_frac) {
    if ((ctx != NULL) && fw_is_finite_f32(sag_frac)) {
        ctx->plant.sag_frac = (double)fw_clampf(sag_frac, 0.0f, 0.8f);
    }
}

SST_API void sst_sim_set_sso(SstSimHandle_t *ctx, float amp_vpp, float freq_hz) {
    if ((ctx != NULL) && fw_is_finite_f32(amp_vpp) && fw_is_finite_f32(freq_hz)) {
        ctx->plant.sso_amp_vpp = (double)fw_clampf(amp_vpp, 0.0f, 500.0f);
        ctx->plant.sso_freq_hz = (double)fw_clampf(freq_hz, 1.0f, 200.0f);
    }
}

SST_API void sst_sim_set_fan_speed(SstSimHandle_t *ctx, float pct) {
    if ((ctx != NULL) && fw_is_finite_f32(pct)) {
        ctx->plant.fan_speed_pct = (double)fw_clampf(pct, 0.0f, 100.0f);
    }
}

SST_API void sst_sim_set_thermal_time_scale(SstSimHandle_t *ctx, float scale) {
    if ((ctx != NULL) && fw_is_finite_f32(scale) && (scale > 0.0f)) {
        ctx->plant.thermal_time_scale = (double)fw_clampf(scale, 0.01f, 100.0f);
    }
}

SST_API void sst_sim_inject_kill_cell2(SstSimHandle_t *ctx, uint8_t kill) {
    if (ctx != NULL) {
        ctx->fault_kill_cell2 = (kill != 0U);
    }
}

SST_API void sst_sim_inject_bus_short(SstSimHandle_t *ctx, uint8_t active) {
    if (ctx != NULL) {
        ctx->plant.bus_short_active = (active != 0U);
        if (active == 0U) {
            ctx->plant.short_onset_ns = 0ULL;
        }
    }
}

SST_API void sst_sim_inject_ctrl_nan(SstSimHandle_t *ctx) {
    if (ctx != NULL) {
        ctx->cells[0].ctrl.inject_nan = true;
    }
}

SST_API void sst_sim_inject_can_cut(SstSimHandle_t *ctx, uint8_t cut) {
    if (ctx != NULL) {
        ctx->fault_cut_can = (cut != 0U);
    }
}

SST_API void sst_sim_inject_freeze_fsm(SstSimHandle_t *ctx, uint8_t freeze) {
    if (ctx != NULL) {
        ctx->fault_freeze_fsm = (freeze != 0U);
    }
}

SST_API void sst_sim_inject_bypass_precharge(SstSimHandle_t *ctx, uint8_t bypass) {
    if (ctx != NULL) {
        ctx->fault_bypass_precharge               = (bypass != 0U);
        ctx->sup.fsm.inputs.bypass_precharge_guard = (bypass != 0U);
    }
}

SST_API int32_t sst_sim_ota_trigger(SstSimHandle_t *ctx, uint32_t version, uint32_t fault_sim_flags) {
    static const uint8_t kOtaPayload[] = "MV_SST_800V_SIGNED_FW_PAYLOAD_01";
    if (ctx == NULL) {
        return ERR_OTA_INVALID_ARG;
    }
    SstOtaErr_t err = ota_stage_and_activate(&ctx->sup.ota, ctx->sup.fsm.state, version,
                                             fault_sim_flags, kOtaPayload, sizeof(kOtaPayload) - 1U);
    if (ctx->pending_reboot) {
        sim_orchestrator_reboot(ctx, ctx->reboot_reason);
    }
    return (int32_t)err;
}

SST_API void sst_sim_get_telemetry(SstSimHandle_t *ctx, SstTelemetry_t *out) {
    if ((ctx == NULL) || (out == NULL)) {
        return;
    }
    memset(out, 0, sizeof(*out));
    out->sim_time_ns          = ctx->sim_time_ns;
    out->v_dc_in              = (float)ctx->plant.v_dc_in;
    out->v_bus                = (float)ctx->plant.v_bus_meas;
    out->v_bus_ref            = ctx->sup.fsm.v_bus_ref;
    out->i_cell1              = (float)ctx->plant.i_cell[0];
    out->i_cell2              = (float)ctx->plant.i_cell[1];
    out->i_load               = (float)ctx->plant.i_load_total;
    out->i_grid               = (float)ctx->plant.i_grid;
    out->peak_inrush_a        = (float)ctx->plant.peak_inrush_a;
    out->phase_d1             = ctx->cells[0].cmp_active_d;
    out->phase_d2             = ctx->cells[1].cmp_active_d;
    out->tj_c                 = (float)ctx->plant.tj_c;
    out->fan_speed_pct        = (float)ctx->plant.fan_speed_pct;
    out->wcet_us              = ctx->cells[0].peak_wcet_us;
    out->sso_vpp              = ctx->sup.sso.last_vpp;
    out->p_out_kw             = (out->v_bus * (out->i_cell1 + out->i_cell2)) * 0.001f;
    out->i_cell_limit         = ctx->sup.fsm.i_cell_limit;
    out->fsm_state            = (uint32_t)ctx->sup.fsm.state;
    out->fault_flags          = ctx->sup.fsm.latched_faults | ctx->hw_fault_latched |
                                (ctx->sup.fsm.cell2_derate ? FAULT_CELL2_OFFLINE : 0U);
    out->warn_flags           = ctx->sup.fsm.active_warns;
    out->active_bank          = ctx->sup.ota.boot.active_bank;
    out->running_version      = ctx->sup.ota.boot.running_version;
    out->reset_reason         = (uint32_t)ctx->sup.ota.boot.reset_reason;
    out->trial_boot_flag      = ctx->sup.ota.boot.trial_boot_flag;
    out->wwdg_mask            = ctx->sup.wdg.last_checkin_mask | ctx->sup.wdg.checkin_mask;
    out->wwdg_healthy_windows = ctx->sup.wdg.healthy_windows;
    out->wwdg_resets          = ctx->wwdg_reset_count;
    out->reboot_count         = ctx->reboot_count;
    out->bkin_trip_latency_ns = ctx->plant.bkin_trip_latency_ns;
    out->leb_masked_spikes    = ctx->plant.leb_masked_spikes;
    out->blackbox_seq         = ctx->sup.blackbox.dump_seq;
    out->precharge_closed     = ctx->plant.precharge_closed ? 1U : 0U;
    out->main_closed          = ctx->plant.main_closed ? 1U : 0U;
    out->pwm1_en              = ctx->cells[0].pwm_active_en ? 1U : 0U;
    out->pwm2_en              = ctx->cells[1].pwm_active_en ? 1U : 0U;
    out->interleave_en        = ctx->sup.fsm.interleave_en ? 1U : 0U;
    out->blackbox_ready       = ctx->sup.blackbox.ready ? 1U : 0U;
    out->damping_mode         = ctx->sup.fsm.damping_mode ? 1U : 0U;
}

SST_API uint32_t sst_sim_get_can_frames(SstSimHandle_t *ctx, SstCanLogEntry_t *out, uint32_t max_count) {
    if ((ctx == NULL) || (out == NULL) || (max_count == 0U)) {
        return 0U;
    }
    const CommsAo_t *c = &ctx->sup.comms;
    uint32_t avail = (c->frame_total < COMMS_CAN_HIST_CAP) ? c->frame_total : COMMS_CAN_HIST_CAP;
    uint32_t n     = (avail < max_count) ? avail : max_count;
    uint32_t start = (c->frame_head + COMMS_CAN_HIST_CAP - n) % COMMS_CAN_HIST_CAP;
    for (uint32_t i = 0U; i < n; ++i) {
        const SstCanFrame_t *src = &c->recent_frames[(start + i) % COMMS_CAN_HIST_CAP];
        out[i].id           = src->id;
        out[i].timestamp_ms = src->timestamp_ms;
        out[i].dlc          = src->dlc;
        out[i].seq4         = src->seq4;
        out[i].crc8         = src->crc8;
        out[i].valid        = src->valid;
        memcpy(out[i].data, src->data, sizeof(out[i].data));
    }
    return n;
}

SST_API uint32_t sst_sim_get_uart_logs(SstSimHandle_t *ctx, char *out_buf, uint32_t buf_len, uint32_t *out_total) {
    if ((ctx == NULL) || (out_buf == NULL) || (buf_len == 0U)) {
        return 0U;
    }
    const CommsAo_t *c = &ctx->sup.comms;
    if (out_total != NULL) {
        *out_total = c->uart_total;
    }
    uint32_t avail = (c->uart_total < COMMS_UART_CAP) ? c->uart_total : COMMS_UART_CAP;
    uint32_t start = (c->uart_head + COMMS_UART_CAP - avail) % COMMS_UART_CAP;
    uint32_t pos   = 0U;
    out_buf[0]     = '\0';
    for (uint32_t i = 0U; i < avail; ++i) {
        const char *line = c->uart_ring[(start + i) % COMMS_UART_CAP];
        int wrote = snprintf(out_buf + pos, (size_t)(buf_len - pos), "%s\n", line);
        if ((wrote <= 0) || ((uint32_t)wrote >= (buf_len - pos))) {
            break;
        }
        pos += (uint32_t)wrote;
    }
    return pos;
}

SST_API uint32_t sst_sim_get_blackbox(SstSimHandle_t *ctx, uint8_t *out_buf, uint32_t max_len) {
    if ((ctx == NULL) || (out_buf == NULL) || !ctx->sup.blackbox.ready) {
        return 0U;
    }
    if (max_len < BB_DUMP_SIZE) {
        return 0U;
    }
    memcpy(out_buf, ctx->sup.blackbox.dump_buf, BB_DUMP_SIZE);
    return BB_DUMP_SIZE;
}
