// File: sim_plant/sim_orchestrator.c
// Responsibility: Steps 250 ns plant physics, 50 kHz cell ISRs, and 1 ms supervisor ticks.
// Contract: Routes FDCAN frames, BKIN trips, blackbox triggers, and simulated reboots.
// Invariant: INVARIANT: Tick 0/40 preloads HRTIM shadow registers before plant integration.
#include "sim_orchestrator.h"
#include "sim_hal_adapter.h"
#include <string.h>

static void on_plant_bkin(void *ctx_ptr, uint32_t fault_bit, uint32_t latency_ns) {
    SstSimContext_t *ctx = (SstSimContext_t *)ctx_ptr;
    ctx->hw_fault_latched |= fault_bit;

    power_cell_bkin_isr(&ctx->cells[0], FAULT_BKIN_OCP);
    power_cell_bkin_isr(&ctx->cells[1], FAULT_BKIN_OCP);
    hv_fsm_force_fault(&ctx->sup.fsm, fault_bit);

    SstBlackboxRecord_t rec;
    rec.timestamp_ns = ctx->sim_time_ns;
    rec.v_dc_in      = (float)ctx->plant.v_dc_in;
    rec.v_bus        = (float)ctx->plant.v_bus_meas;
    rec.i_cell1      = (float)ctx->plant.i_cell[0];
    rec.i_cell2      = (float)ctx->plant.i_cell[1];
    rec.i_load       = (float)ctx->plant.i_load_total;
    rec.phase_d1     = ctx->cells[0].cmp_active_d;
    rec.phase_d2     = ctx->cells[1].cmp_active_d;
    rec.tj_c         = (float)ctx->plant.tj_c;
    rec.fsm_state    = (uint32_t)ctx->sup.fsm.state;
    rec.fault_flags  = ctx->sup.fsm.latched_faults | ctx->hw_fault_latched;
    blackbox_trigger_fault(&ctx->sup.blackbox, &rec, rec.fault_flags, latency_ns);
}

static void record_bb_sample(SstSimContext_t *ctx) {
    SstBlackboxRecord_t rec;
    rec.timestamp_ns = ctx->sim_time_ns;
    rec.v_dc_in      = (float)ctx->plant.v_dc_in;
    rec.v_bus        = (float)ctx->plant.v_bus_meas;
    rec.i_cell1      = (float)ctx->plant.i_cell[0];
    rec.i_cell2      = (float)ctx->plant.i_cell[1];
    rec.i_load       = (float)ctx->plant.i_load_total;
    rec.phase_d1     = ctx->cells[0].cmp_active_d;
    rec.phase_d2     = ctx->cells[1].cmp_active_d;
    rec.tj_c         = (float)ctx->plant.tj_c;
    rec.fsm_state    = (uint32_t)ctx->sup.fsm.state;
    rec.fault_flags  = ctx->sup.fsm.latched_faults | ctx->hw_fault_latched;
    blackbox_record_sample(&ctx->sup.blackbox, &rec);
}

static void deliver_cell_tlm(SstSimContext_t *ctx, uint8_t idx) {
    SstCellTlm_t tlm;
    bool         got = false;
    while (spsc_pop(&ctx->cells[idx].tlm_ring, &tlm)) {
        got = true;
    }
    if (got) {
        if (!ctx->fault_cut_can && !((idx == 1U) && ctx->fault_kill_cell2)) {
            uint8_t buf[CAN_CELL_TLM_DLC];
            uint8_t seq = ctx->cells[idx].can_tx_seq4 & 0x0FU;
            ctx->cells[idx].can_tx_seq4 = (uint8_t)((seq + 1U) & 0x0FU);
            (void)can_encode_cell_tlm(&tlm, seq, buf);
            uint32_t can_id = (idx == 0U) ? CAN_ID_CELL1_TLM : CAN_ID_CELL2_TLM;
            comms_ao_on_can_rx(&ctx->sup.comms, can_id, buf, CAN_CELL_TLM_DLC);
        }
    }
}

bool sim_orchestrator_can_tx_from_sup(SstSimContext_t *ctx, uint32_t id,
                                      const uint8_t *data, uint8_t dlc) {
    (void)id;
    if (ctx->fault_cut_can) {
        return false;
    }
    power_cell_on_can_rx(&ctx->cells[0], data, dlc);
    if (!ctx->fault_kill_cell2) {
        power_cell_on_can_rx(&ctx->cells[1], data, dlc);
    }
    return true;
}

void sim_orchestrator_init(SstSimContext_t *ctx, const char *work_dir) {
    memset(ctx, 0, sizeof(*ctx));
    sim_hal_adapter_bind(&ctx->hal, ctx);
    if (!flash_sim_init(&ctx->flash, work_dir)) {
        ctx->hw_fault_latched |= FAULT_SELF_TEST_FAIL;
    }
    sst_plant_init(&ctx->plant, on_plant_bkin, ctx);
    supervisor_node_init(&ctx->sup, &ctx->hal, RESET_REASON_POR);
    power_cell_init(&ctx->cells[0], 0U);
    power_cell_init(&ctx->cells[1], 1U);
}

void sim_orchestrator_reboot(SstSimContext_t *ctx, SstResetReason_t reason) {
    ctx->reboot_count++;
    if (reason == RESET_REASON_WWDG) {
        ctx->wwdg_reset_count++;
    }
    ctx->pending_reboot       = false;
    ctx->hw_fault_latched     = FAULT_NONE;
    ctx->fault_freeze_fsm     = false;
    ctx->plant.precharge_closed = false;
    ctx->plant.main_closed      = false;
    ctx->plant.gate_enable[0]   = false;
    ctx->plant.gate_enable[1]   = false;
    ctx->plant.bkin_latched     = false;
    ctx->plant.bus_short_active = false;

    supervisor_node_init(&ctx->sup, &ctx->hal, reason);
    power_cell_init(&ctx->cells[0], 0U);
    power_cell_init(&ctx->cells[1], 1U);
}

void sim_orchestrator_step_us(SstSimContext_t *ctx, uint64_t duration_us) {
    uint64_t ticks = duration_us * 4ULL; /* 4 ticks per us (250 ns) */
    for (uint64_t t = 0ULL; t < ticks; ++t) {
        uint32_t cycle_tick = (uint32_t)(ctx->tick_count % PLANT_TICKS_20US);
        uint32_t ms_tick    = (uint32_t)(ctx->tick_count % PLANT_TICKS_1MS);

        if (cycle_tick == 0U) {
            power_cell_hrtim_preload_latch(&ctx->cells[0]);
        } else if (cycle_tick == 40U) {
            power_cell_hrtim_preload_latch(&ctx->cells[1]);
        }

        bool bleeder = (ctx->sup.fsm.state == ST_FAULT_LATCHED) ||
                       (ctx->sup.fsm.state == ST_STANDBY);
        sst_plant_step_250ns(&ctx->plant, ctx->sim_time_ns, cycle_tick,
                             ctx->cells[0].cmp_active_d, ctx->cells[0].pwm_active_en,
                             ctx->cells[1].cmp_active_d, ctx->cells[1].pwm_active_en,
                             bleeder);

        if (cycle_tick == 0U) {
            power_cell_isr_50khz(&ctx->cells[0], (float)ctx->plant.v_dc_in,
                                 (float)ctx->plant.v_bus_meas, (float)ctx->plant.i_cell[0],
                                 (float)ctx->plant.tj_c);
            health_wdg_checkin(&ctx->sup.wdg, BIT_ISR_50KHZ);
            sst_plant_step_thermal_20us(&ctx->plant);
            record_bb_sample(ctx);

            if (ctx->sup.fsm.trigger_blackbox && (ctx->sup.blackbox.state == BB_ARMED)) {
                ctx->sup.fsm.trigger_blackbox = false;
                SstBlackboxRecord_t rec;
                rec.timestamp_ns = ctx->sim_time_ns;
                rec.v_dc_in      = (float)ctx->plant.v_dc_in;
                rec.v_bus        = (float)ctx->plant.v_bus_meas;
                rec.i_cell1      = (float)ctx->plant.i_cell[0];
                rec.i_cell2      = (float)ctx->plant.i_cell[1];
                rec.i_load       = (float)ctx->plant.i_load_total;
                rec.phase_d1     = ctx->cells[0].cmp_active_d;
                rec.phase_d2     = ctx->cells[1].cmp_active_d;
                rec.tj_c         = (float)ctx->plant.tj_c;
                rec.fsm_state    = (uint32_t)ctx->sup.fsm.state;
                rec.fault_flags  = ctx->sup.fsm.latched_faults | ctx->hw_fault_latched;
                blackbox_trigger_fault(&ctx->sup.blackbox, &rec, rec.fault_flags, 0U);
            }
        } else if (cycle_tick == 40U) {
            if (!ctx->fault_kill_cell2) {
                power_cell_isr_50khz(&ctx->cells[1], (float)ctx->plant.v_dc_in,
                                     (float)ctx->plant.v_bus_meas, (float)ctx->plant.i_cell[1],
                                     (float)ctx->plant.tj_c);
            }
        }

        if (ms_tick == (PLANT_TICKS_1MS - 1U)) {
            deliver_cell_tlm(ctx, 0U);
            deliver_cell_tlm(ctx, 1U);

            uint32_t cell_faults = ctx->cells[0].cell_faults |
                                   (ctx->fault_kill_cell2 ? 0U : ctx->cells[1].cell_faults);
            uint32_t all_hw      = ctx->hw_fault_latched | cell_faults;
            supervisor_node_tick_1ms(&ctx->sup, (float)ctx->plant.v_dc_in,
                                     (float)ctx->plant.v_bus_meas, (float)ctx->plant.tj_c,
                                     all_hw, ctx->fault_bypass_precharge,
                                     ctx->fault_freeze_fsm);

            if (ctx->pending_reboot) {
                sim_orchestrator_reboot(ctx, ctx->reboot_reason);
            }
        }

        ctx->tick_count++;
        ctx->sim_time_ns += PLANT_DT_NS;
    }
}
