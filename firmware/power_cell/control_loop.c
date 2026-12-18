// File: firmware/power_cell/control_loop.c
// Responsibility: Implements cascaded 50 kHz DAB voltage and current PI controllers.
// Contract: Steps outer voltage and inner current loops with anti-windup clamping.
// Invariant: INVARIANT: Pure deterministic float math; zero heap or hardware deps.
#include "control_loop.h"
#include <string.h>

void control_loop_init(ControlLoop_t *ctrl) {
    if (ctrl != NULL) {
        memset(ctrl, 0, sizeof(*ctrl));
    }
}

void control_loop_reset(ControlLoop_t *ctrl) {
    if (ctrl != NULL) {
        ctrl->int_v      = 0.0f;
        ctrl->int_i      = 0.0f;
        ctrl->last_i_ref = 0.0f;
        ctrl->last_d_raw = 0.0f;
        ctrl->inject_nan = false;
    }
}

float control_loop_step(ControlLoop_t *ctrl, const SstCellCmd_t *cmd,
                        float v_dc_in, float v_bus, float i_cell) {
    if ((ctrl == NULL) || (cmd == NULL) || (cmd->enable_pwm == 0U)) {
        if (ctrl != NULL) {
            ctrl->int_v      = 0.0f;
            ctrl->int_i      = 0.0f;
            ctrl->last_i_ref = 0.0f;
            ctrl->last_d_raw = 0.0f;
        }
        return 0.0f;
    }

    float r_droop = (cmd->damping_mode != 0U) ? 0.020f : 0.005f;
    float v_eff   = cmd->v_bus_ref - (r_droop * i_cell);
    float v_err   = v_eff - v_bus;

    float kp_v       = 20.0f;
    float ki_v       = 30000.0f;
    float kb_v       = 500.0f;
    float i_unsat    = (kp_v * v_err) + ctrl->int_v;
    float i_ref      = fw_clampf(i_unsat, 0.0f, cmd->i_cell_limit);
    ctrl->int_v     += ((ki_v * v_err) + (kb_v * (i_ref - i_unsat))) * CTRL_DT_S;
    ctrl->int_v      = fw_clampf(ctrl->int_v, -200.0f, cmd->i_cell_limit);
    ctrl->last_i_ref = i_ref;

    /* Normalized DAB power-transfer gain: g_dab = V_dc_in / (2 * f_s * L_lk) = V_dc_in / 0.24 */
    float g_dab = v_dc_in / 0.24f;
    if (g_dab < 500.0f) {
        g_dab = 500.0f;
    }
    float u_ff    = i_ref / g_dab;
    float i_err_n = (i_ref - i_cell) / g_dab;
    float kp_i    = (cmd->damping_mode != 0U) ? 0.20f : 0.35f;
    float ki_i    = (cmd->damping_mode != 0U) ? 8000.0f : 12000.0f;
    float kb_i    = 1000.0f;

    float u_unsat = u_ff + (kp_i * i_err_n) + ctrl->int_i;
    float u_sat   = fw_clampf(u_unsat, 0.0f, 0.2475f); /* d <= 0.45 => d*(1-d) <= 0.2475 */
    ctrl->int_i  += ((ki_i * i_err_n) + (kb_i * (u_sat - u_unsat))) * CTRL_DT_S;
    ctrl->int_i   = fw_clampf(ctrl->int_i, -0.25f, 0.25f);

    float d_raw = fw_clampf(0.5f - fw_sqrtf(0.25f - u_sat), 0.0f, 0.45f);
    if (ctrl->inject_nan) {
        union {
            uint32_t u;
            float    f;
        } nan_val;
        nan_val.u        = 0x7FC00000U;
        d_raw            = nan_val.f;
        ctrl->inject_nan = false;
    }
    ctrl->last_d_raw = d_raw;
    return d_raw;
}
