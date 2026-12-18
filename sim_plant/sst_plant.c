// File: sim_plant/sst_plant.c
// Responsibility: Implements 250 ns electrical ODE integration, LEB masking, and BKIN trips.
// Contract: Steps grid/bus/short dynamics and 20 us thermal RC model deterministically.
// Invariant: INVARIANT: 250 ns LEB masks turn-on spikes; sustained shorts trip BKIN <= 500 ns.
#include "sst_plant.h"
#include "firmware/common/public_api.h"
#include <math.h>
#include <string.h>

#define C_IN_F        2.0e-3
#define R_PRE_OHM     50.0
#define R_MAIN_OHM    0.05
#define C_OUT_F       4.0e-3
#define R_ESR_OHM     0.005
#define L_LK_H        2.4e-6
#define F_SW_HZ       50000.0
#define R_SHORT_OHM   0.08
#define L_SHORT_H     50.0e-9
#define R_BLEED_OHM   20.0
#define TAU_DAB_S     25.0e-6
#define TWO_PI        6.28318530717958647692

void sst_plant_init(SstPlant_t *p, SstBkinCallbackFn bkin_cb, void *bkin_ctx) {
    memset(p, 0, sizeof(*p));
    p->v_grid_nom         = 1200.0;
    p->v_grid_inst        = 1200.0;
    p->p_load_target_w    = 50000.0;
    p->p_load_current_w   = 50000.0;
    p->tj_c               = 45.0;
    p->fan_speed_pct      = 100.0;
    p->thermal_time_scale = 1.0;
    p->bkin_cb            = bkin_cb;
    p->bkin_ctx           = bkin_ctx;
}

void sst_plant_set_load(SstPlant_t *p, float kw, float ramp_us) {
    if (p == NULL) {
        return;
    }
    double target_w = (double)kw * 1000.0;
    if (target_w < 0.0) {
        target_w = 0.0;
    }
    p->p_load_target_w = target_w;
    if (ramp_us <= 1.0f) {
        p->p_load_current_w         = target_w;
        p->p_load_ramp_rate_w_per_s = 0.0;
    } else {
        double dt_s = (double)ramp_us * 1.0e-6;
        p->p_load_ramp_rate_w_per_s = fabs(target_w - p->p_load_current_w) / dt_s;
    }
}

void sst_plant_step_250ns(SstPlant_t *p, uint64_t sim_time_ns, uint32_t cycle_tick,
                          float d1, bool pwm1_en, float d2, bool pwm2_en,
                          bool bleeder_en) {
    /* Update grid voltage with sag and SSO ripple */
    if ((cycle_tick % 40U) == 0U) {
        double v_base = p->v_grid_nom * (1.0 - p->sag_frac);
        if (p->sso_amp_vpp > 0.01) {
            p->sso_phase_rad += TWO_PI * p->sso_freq_hz * 10.0e-6;
            if (p->sso_phase_rad > TWO_PI) {
                p->sso_phase_rad -= TWO_PI;
            }
            p->v_grid_inst = v_base + (0.5 * p->sso_amp_vpp * sin(p->sso_phase_rad));
        } else {
            p->v_grid_inst = v_base;
        }
    }

    /* Update ramped GPU rack load */
    if (p->p_load_current_w != p->p_load_target_w) {
        double step_w = p->p_load_ramp_rate_w_per_s * PLANT_DT_S;
        if (fabs(p->p_load_target_w - p->p_load_current_w) <= step_w) {
            p->p_load_current_w = p->p_load_target_w;
        } else if (p->p_load_current_w < p->p_load_target_w) {
            p->p_load_current_w += step_w;
        } else {
            p->p_load_current_w -= step_w;
        }
    }

    /* Primary RC precharge / main contactor network */
    double g_prim = 0.0;
    if (p->precharge_closed) {
        g_prim += 1.0 / R_PRE_OHM;
    }
    if (p->main_closed) {
        g_prim += 1.0 / R_MAIN_OHM;
    }
    double i_grid = (p->v_grid_inst - p->v_dc_in) * g_prim;
    if (i_grid < 0.0) {
        i_grid = 0.0; /* Rectifier front-end blocks reverse current during grid sag */
    }
    p->i_grid     = i_grid;
    if (fabs(i_grid) > p->peak_inrush_a) {
        p->peak_inrush_a = fabs(i_grid);
    }
    if (p->main_closed && !p->precharge_closed && (fabs(i_grid) > 2500.0) &&
        (p->inrush_onset_ns == 0ULL)) {
        p->inrush_onset_ns = sim_time_ns;
    }

    /* DAB per-cell averaged power transfer with tau_dab = 25 us */
    double g_dab = (p->v_dc_in > 50.0) ? (p->v_dc_in / (2.0 * F_SW_HZ * L_LK_H)) : 0.0;
    double alpha_dab = PLANT_DT_S / TAU_DAB_S;
    double i_tgt[2]  = {0.0, 0.0};
    if (pwm1_en && p->gate_enable[0] && !p->bkin_latched) {
        double dd = (double)d1;
        i_tgt[0]  = g_dab * dd * (1.0 - dd);
    }
    if (pwm2_en && p->gate_enable[1] && !p->bkin_latched) {
        double dd = (double)d2;
        i_tgt[1]  = g_dab * dd * (1.0 - dd);
    }
    p->i_cell[0] += alpha_dab * (i_tgt[0] - p->i_cell[0]);
    p->i_cell[1] += alpha_dab * (i_tgt[1] - p->i_cell[1]);

    double i_dab_sum = p->i_cell[0] + p->i_cell[1];
    double v_bus_pos = (p->v_bus_cap > 0.0) ? p->v_bus_cap : 0.0;
    double i_prim_dab = (p->v_dc_in > 50.0) ? (i_dab_sum * (v_bus_pos / p->v_dc_in)) : 0.0;
    p->v_dc_in += ((i_grid - i_prim_dab) / C_IN_F) * PLANT_DT_S;
    if (p->v_dc_in < 0.0) {
        p->v_dc_in = 0.0;
    }

    /* Output bus load (rack PSU UVLO < 100V, current-limited below 600V) + bleeder + 800V short */
    double i_rack = (v_bus_pos > 100.0) ? (p->p_load_current_w / fmax(v_bus_pos, 600.0)) : 0.0;
    if (i_rack > 2500.0) {
        i_rack = 2500.0;
    }
    double i_bleed = bleeder_en ? (v_bus_pos / R_BLEED_OHM) : 0.0;

    if (p->bus_short_active) {
        if (p->short_onset_ns == 0ULL) {
            p->short_onset_ns = sim_time_ns;
        }
        double alpha_s = 1.0 - exp(-(PLANT_DT_S * R_SHORT_OHM) / L_SHORT_H);
        p->i_short    += alpha_s * ((v_bus_pos / R_SHORT_OHM) - p->i_short);
    } else {
        p->i_short = 0.0;
    }

    p->i_load_total = i_rack + i_bleed + p->i_short;
    double i_net    = i_dab_sum - p->i_load_total;
    p->v_bus_cap   += (i_net / C_OUT_F) * PLANT_DT_S;
    if (p->v_bus_cap < 0.0) {
        p->v_bus_cap = 0.0;
    }
    p->v_bus_meas = p->v_bus_cap + (i_net * R_ESR_OHM);
    if (p->v_bus_meas < 0.0) {
        p->v_bus_meas = 0.0;
    }

    /* INVARIANT: 250 ns LEB masks benign 1100 A / 200 ns SiC turn-on spikes at ticks 0 & 40. */
    bool leb_active = (cycle_tick == 0U) || (cycle_tick == 40U);
    double spike_i  = (leb_active && (pwm1_en || pwm2_en) && !p->bkin_latched) ? 1100.0 : 0.0;
    if (leb_active && (spike_i > 950.0)) {
        p->leb_masked_spikes++;
    }

    /* INVARIANT: Sustained OCP outside LEB must trip BKIN within <= 500 ns and latch gates off. */
    if (!leb_active && !p->bkin_latched) {
        bool ocp_cell = (p->i_cell[0] > 950.0) || (p->i_cell[1] > 950.0);
        bool ocp_bus  = (p->i_load_total > 1800.0);
        bool ocp_prim = (fabs(p->i_grid) > 2500.0);
        if (ocp_cell || ocp_bus || ocp_prim) {
            p->bkin_latched   = true;
            p->gate_enable[0] = false;
            p->gate_enable[1] = false;
            p->i_cell[0]      = 0.0;
            p->i_cell[1]      = 0.0;

            uint64_t onset = sim_time_ns;
            if (ocp_bus && (p->short_onset_ns > 0ULL)) {
                onset = p->short_onset_ns;
            } else if (ocp_prim && (p->inrush_onset_ns > 0ULL)) {
                onset = p->inrush_onset_ns;
            }
            uint64_t lat = (sim_time_ns >= onset) ? (sim_time_ns - onset + PLANT_DT_NS) : PLANT_DT_NS;
            p->bkin_trip_latency_ns = (uint32_t)lat;
            if (p->bkin_cb != NULL) {
                p->bkin_cb(p->bkin_ctx, ocp_prim ? (FAULT_BKIN_OCP | FAULT_INRUSH_OCP) : FAULT_BKIN_OCP,
                           p->bkin_trip_latency_ns);
            }
        }
    }
}

void sst_plant_step_thermal_20us(SstPlant_t *p) {
    const double dt_th = 20.0e-6 * p->thermal_time_scale;
    const double t_amb = 25.0;
    const double c_th  = 650.0;
    double p_cond      = 0.012 * ((p->i_cell[0] * p->i_cell[0]) + (p->i_cell[1] * p->i_cell[1]));
    double p_sw        = (p->gate_enable[0] ? 120.0 : 0.0) + (p->gate_enable[1] ? 120.0 : 0.0);
    double g_cool      = 15.0 + (1.15 * p->fan_speed_pct);
    double p_cool      = g_cool * (p->tj_c - t_amb);
    p->tj_c           += ((p_cond + p_sw - p_cool) / c_th) * dt_th;
    if (p->tj_c < t_amb) {
        p->tj_c = t_amb;
    }
}
