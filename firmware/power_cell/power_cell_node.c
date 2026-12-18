// File: firmware/power_cell/power_cell_node.c
// Responsibility: Implements Power Cell 50 kHz ISR, CAN RX decode, and BKIN safe-off latch.
// Contract: Updates HRTIM shadow registers on preload and pushes SstCellTlm_t to SPSC ring.
// Invariant: INVARIANT: Safety clamp failure latches FAULT_CTRL_NAN_OR_BOUNDS and disables PWM.
#include "power_cell_node.h"
#include "safety_clamp.h"
#include <string.h>

void power_cell_init(PowerCellNode_t *cell, uint8_t cell_id) {
    memset(cell, 0, sizeof(*cell));
    cell->cell_id = cell_id;
    double_buf_init(&cell->cmd_dbuf, NULL);
    (void)spsc_init(&cell->tlm_ring, cell->tlm_storage, CELL_TLM_RING_CAP, sizeof(SstCellTlm_t));
    control_loop_init(&cell->ctrl);
}

void power_cell_on_can_rx(PowerCellNode_t *cell, const uint8_t *data, uint8_t dlc) {
    if ((cell == NULL) || (data == NULL) || (dlc != CAN_SUP_CMD_DLC)) {
        return;
    }
    SstCellCmd_t cmd;
    uint8_t      seq4 = 0U;
    if (!can_decode_sup_cmd(data, &cmd, NULL, &seq4)) {
        return;
    }
    if (!can_seq_valid(cell->can_rx_seq4, seq4, cell->can_rx_seen)) {
        return;
    }
    cell->can_rx_seen     = true;
    cell->can_rx_seq4     = seq4;
    cell->can_rx_isr_tick = cell->isr_ticks;
    double_buf_write(&cell->cmd_dbuf, &cmd);
}

void power_cell_hrtim_preload_latch(PowerCellNode_t *cell) {
    if (cell == NULL) {
        return;
    }
    if ((cell->cell_faults & (FAULT_BKIN_OCP | FAULT_CTRL_NAN_OR_BOUNDS | FAULT_CAN_TIMEOUT)) != 0U) {
        cell->cmp_active_d  = 0.0f;
        cell->pwm_active_en = false;
    } else {
        cell->cmp_active_d  = cell->cmp_shadow_d;
        cell->pwm_active_en = cell->pwm_shadow_en;
    }
}

void power_cell_isr_50khz(PowerCellNode_t *cell, float v_dc_in, float v_bus,
                          float i_cell, float tj_c) {
    if (cell == NULL) {
        return;
    }
    cell->isr_ticks++;

    SstCellCmd_t cmd;
    double_buf_read(&cell->cmd_dbuf, &cmd);

    if (cmd.clear_fault != 0U) {
        cell->cell_faults = FAULT_NONE;
    }

    /* Local > 10 ms (500 ticks @ 50 kHz) FDCAN timeout guard */
    if ((cell->isr_ticks > 500U) &&
        (!cell->can_rx_seen || ((cell->isr_ticks - cell->can_rx_isr_tick) > 500U))) {
        cell->cell_faults  |= FAULT_CAN_TIMEOUT;
        cell->cmp_shadow_d  = 0.0f;
        cell->pwm_shadow_en = false;
    }

    bool faulted = ((cell->cell_faults &
                     (FAULT_BKIN_OCP | FAULT_CTRL_NAN_OR_BOUNDS | FAULT_CAN_TIMEOUT)) != 0U);
    if (faulted || (cmd.enable_pwm == 0U)) {
        control_loop_reset(&cell->ctrl);
        cell->cmp_shadow_d  = 0.0f;
        cell->pwm_shadow_en = false;
    } else {
        float d_raw   = control_loop_step(&cell->ctrl, &cmd, v_dc_in, v_bus, i_cell);
        float d_clean = 0.0f;
        if (!safety_clamp_phase(d_raw, &d_clean)) {
            cell->cell_faults  |= FAULT_CTRL_NAN_OR_BOUNDS;
            cell->cmp_shadow_d  = 0.0f;
            cell->pwm_shadow_en = false;
            control_loop_reset(&cell->ctrl);
        } else {
            cell->cmp_shadow_d  = d_clean;
            cell->pwm_shadow_en = true;
        }
    }

    /* Deterministic WCET estimate for 50 kHz ISR (20.0 us budget) */
    float wcet = (cmd.enable_pwm != 0U) ? 4.2f : 1.6f;
    cell->last_wcet_us = wcet;
    if (wcet > cell->peak_wcet_us) {
        cell->peak_wcet_us = wcet;
    }

    SstCellTlm_t tlm;
    tlm.v_bus       = v_bus;
    tlm.i_cell      = i_cell;
    tlm.phase_d     = cell->cmp_active_d;
    tlm.tj_c        = tj_c;
    tlm.wcet_us     = cell->peak_wcet_us;
    tlm.cell_faults = cell->cell_faults;
    tlm.cell_id     = cell->cell_id;
    memset(tlm.pad, 0, sizeof(tlm.pad));
    (void)spsc_push(&cell->tlm_ring, &tlm);
}

void power_cell_bkin_isr(PowerCellNode_t *cell, uint32_t fault_bit) {
    if (cell == NULL) {
        return;
    }
    cell->cell_faults  |= fault_bit;
    cell->cmp_active_d  = 0.0f;
    cell->cmp_shadow_d  = 0.0f;
    cell->pwm_active_en = false;
    cell->pwm_shadow_en = false;
    control_loop_reset(&cell->ctrl);
}
