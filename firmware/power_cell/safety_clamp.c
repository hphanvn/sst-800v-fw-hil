// File: firmware/power_cell/safety_clamp.c
// Responsibility: Implements fail-safe phase-shift clamp for 50 kHz DAB modulation.
// Contract: Returns true iff d_in is finite and within [DAB_PHASE_MIN, DAB_PHASE_MAX].
// Invariant: INVARIANT: NaN or +/-Inf always forces *d_out = 0.0f fail-safe output.
#include "safety_clamp.h"

bool safety_clamp_phase(float d_in, float *d_out) {
    if (d_out == NULL) {
        return false;
    }
    /* INVARIANT: Non-finite control output must force zero phase shift (safe off). */
    if (!fw_is_finite_f32(d_in)) {
        *d_out = 0.0f;
        return false;
    }
    if (d_in < DAB_PHASE_MIN) {
        *d_out = DAB_PHASE_MIN;
        return false;
    }
    if (d_in > DAB_PHASE_MAX) {
        *d_out = DAB_PHASE_MAX;
        return false;
    }
    *d_out = d_in;
    return true;
}
