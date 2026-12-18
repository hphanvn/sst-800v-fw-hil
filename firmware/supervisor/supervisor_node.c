// File: firmware/supervisor/supervisor_node.c
// Responsibility: Orchestrates supervisor Active Objects, SSO monitor, WWDG, and OTA trial ticks.
// Contract: Runs deterministic 1 ms supervisor tick, checks WWDG, and reboots on expiry.
// Invariant: INVARIANT: WWDG expiry triggers immediate safe-off and HAL reboot request.
#include "supervisor_node.h"
#include <string.h>

void supervisor_node_init(SupervisorNode_t *sup, const SstHalOps_t *hal, SstResetReason_t reason) {
    SstBootInfo_t boot;
    memset(sup, 0, sizeof(*sup));
    sup->hal = hal;

    ota_bootloader_select(hal, reason, &boot);
    hv_fsm_init(&sup->fsm, hal);
    comms_ao_init(&sup->comms, hal);
    ota_mgr_init(&sup->ota, hal, &boot);
    sso_monitor_init(&sup->sso);
    blackbox_init(&sup->blackbox, hal);
    health_wdg_init(&sup->wdg);
    double_buf_init(&sup->cmd_dbuf, NULL);
    (void)spsc_init(&sup->tlm_ring, sup->tlm_storage, SUP_TLM_RING_CAP, sizeof(SstCellTlm_t));
    (void)mem_pool_init(&sup->ev_pool, sup->ev_pool_buf, SUP_POOL_BLK_SIZE, SUP_POOL_BLOCKS);

    if (boot.reset_reason == RESET_REASON_OTA_ROLLBACK) {
        comms_ao_log(&sup->comms, "BOOT: OTA auto-rollback to safe bank");
    } else if (boot.reset_reason == RESET_REASON_WWDG) {
        comms_ao_log(&sup->comms, "BOOT: WWDG hardware reset recovery");
    } else {
        comms_ao_log(&sup->comms, "BOOT: Supervisor initialized");
    }
}

void supervisor_node_tick_1ms(SupervisorNode_t *sup, float v_dc_in, float v_bus, float tj_c,
                              uint32_t hw_faults, bool bypass_precharge, bool freeze_fsm) {
    SstCellTlm_t tlm;
    while (spsc_pop(&sup->tlm_ring, &tlm)) {
        /* Drain local fast-telemetry SPSC ring */
    }

    if ((sup->fsm.state == ST_ACTIVE) || (sup->fsm.state == ST_DERATING)) {
        sso_monitor_sample_1khz(&sup->sso, v_dc_in);
    } else {
        sso_monitor_init(&sup->sso);
    }

    uint32_t faults = hw_faults;
    if (sup->comms.can_timeout_fault) {
        faults |= FAULT_CAN_TIMEOUT;
    }
    if (sup->comms.cell2_offline_fault) {
        faults |= FAULT_CELL2_OFFLINE;
    }
    if (sup->sso.severe_fault) {
        faults |= FAULT_SSO_SEVERE;
    }

    uint32_t warns = sup->sso.warn_active ? WARN_GRID_SSO_DETECTED : 0U;

    bool hang = freeze_fsm || ((sup->ota.boot.running_fault_sim_flags & OTA_SIM_HANG_FSM) != 0U);
    if (!hang) {
        SstFsmInputs_t in;
        in.v_dc_in                = v_dc_in;
        in.v_bus                  = v_bus;
        in.tj_c                   = tj_c;
        in.faults_in              = faults;
        in.warns_in               = warns;
        in.interlock_closed       = (sup->hal && sup->hal->get_interlock_closed)
                                        ? sup->hal->get_interlock_closed(sup->hal->user_ctx)
                                        : true;
        in.flash_crc_ok           = (sup->hal && sup->hal->get_active_bank_crc_ok)
                                        ? sup->hal->get_active_bank_crc_ok(sup->hal->user_ctx)
                                        : true;
        in.ota_busy               = sup->ota.busy;
        in.bypass_precharge_guard = bypass_precharge;
        hv_fsm_step_1ms(&sup->fsm, &in);
        health_wdg_checkin(&sup->wdg, BIT_FSM_AO);
    }

    SstCellCmd_t cmd;
    cmd.v_bus_ref     = sup->fsm.v_bus_ref;
    cmd.i_cell_limit  = sup->fsm.i_cell_limit;
    cmd.enable_pwm    = sup->fsm.enable_pwm ? 1U : 0U;
    cmd.interleave_en = sup->fsm.interleave_en ? 1U : 0U;
    cmd.damping_mode  = sup->fsm.damping_mode ? 1U : 0U;
    cmd.clear_fault   = (sup->fsm.state == ST_STANDBY) ? 1U : 0U;
    cmd.seq           = sup->comms.tx_seq4;
    double_buf_write(&sup->cmd_dbuf, &cmd);

    comms_ao_tick_1ms(&sup->comms, &cmd, (uint8_t)sup->fsm.state);
    health_wdg_checkin(&sup->wdg, BIT_COMMS_AO);

    ao_process_all(&sup->blackbox.ao);

    SstWwdgStatus_t w = health_wdg_tick_1ms(&sup->wdg);
    if (w == WWDG_STATUS_REFRESHED) {
        ota_notify_healthy_windows(&sup->ota, sup->wdg.healthy_windows);
    } else if (w == WWDG_STATUS_EXPIRED) {
        comms_ao_log(&sup->comms, "WWDG: EXPIRED -> HARDWARE RESET");
        if ((sup->hal != NULL) && (sup->hal->request_reboot != NULL)) {
            sup->hal->request_reboot(sup->hal->user_ctx, RESET_REASON_WWDG);
        }
    }
}
