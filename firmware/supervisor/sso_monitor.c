// File: firmware/supervisor/sso_monitor.c
// Responsibility: Implements 1 kHz DC-blocking HPF and 5-bin Goertzel SSO detector.
// Contract: Evaluates 16-34 Hz ripple every 100 ms and latches warning/severe SSO flags.
// Invariant: INVARIANT: Pure deterministic fixed-point-free float math with zero heap.
#include "sso_monitor.h"
#include <string.h>

/* Precomputed 2*cos(2*pi*f/1000) for f = {16, 20, 22, 28, 34} Hz */
static const float kGoertzelCoeff[SSO_NUM_BINS] = {
    1.9899036f,
    1.9842294f,
    1.9809128f,
    1.9691315f,
    1.9545242f
};

static void sso_eval_window(SsoMonitor_t *sso) {
    float max_mag2 = 0.0f;
    for (uint32_t b = 0U; b < SSO_NUM_BINS; ++b) {
        float c    = kGoertzelCoeff[b];
        float q1   = sso->q1[b];
        float q2   = sso->q2[b];
        float mag2 = (q1 * q1) + (q2 * q2) - (c * q1 * q2);
        if (mag2 > max_mag2) {
            max_mag2 = mag2;
        }
        sso->q1[b] = 0.0f;
        sso->q2[b] = 0.0f;
    }

    float v_pp   = (4.0f / (float)SSO_WINDOW_LEN) * fw_sqrtf(max_mag2) / 0.94f;
    sso->last_vpp = v_pp;

    if (v_pp > 30.0f) {
        sso->warn_streak++;
        sso->clear_streak = 0U;
        if (sso->warn_streak >= 3U) {
            sso->warn_active = true;
        }
    } else if (v_pp < 15.0f) {
        sso->warn_streak = 0U;
        sso->clear_streak++;
        if (sso->clear_streak >= 3U) {
            sso->warn_active = false;
        }
    } else {
        sso->warn_streak = 0U;
    }

    if (v_pp > 120.0f) {
        sso->severe_streak++;
        if (sso->severe_streak >= 2U) {
            sso->severe_fault = true;
        }
    } else {
        sso->severe_streak = 0U;
    }
}

static void sso_dispatch(SstActiveObject_t *ao, const SstEvent_t *ev) {
    SsoMonitor_t *sso = (SsoMonitor_t *)ao->owner;
    if (ev->sig != EV_SSO_SAMPLE_1KHZ) {
        return;
    }
    float x = ev->param_f32;
    if (!sso->initialized) {
        sso->x_prev      = x;
        sso->hpf_y       = 0.0f;
        sso->initialized = true;
    }
    float y     = 0.96f * (sso->hpf_y + x - sso->x_prev);
    sso->hpf_y  = y;
    sso->x_prev = x;

    for (uint32_t b = 0U; b < SSO_NUM_BINS; ++b) {
        float q0   = (kGoertzelCoeff[b] * sso->q1[b]) - sso->q2[b] + y;
        sso->q2[b] = sso->q1[b];
        sso->q1[b] = q0;
    }

    sso->sample_idx++;
    if (sso->sample_idx >= SSO_WINDOW_LEN) {
        sso->sample_idx = 0U;
        sso_eval_window(sso);
    }
}

void sso_monitor_init(SsoMonitor_t *sso) {
    memset(sso, 0, sizeof(*sso));
    ao_init(&sso->ao, "sso_ao", sso_dispatch, sso);
}

void sso_monitor_sample_1khz(SsoMonitor_t *sso, float v_dc_in) {
    if (sso != NULL) {
        ao_post(&sso->ao, EV_SSO_SAMPLE_1KHZ, 0U, v_dc_in);
        ao_process_all(&sso->ao);
    }
}
