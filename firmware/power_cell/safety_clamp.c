#include "safety_clamp.h"

bool safety_clamp_phase(float d_in, float *d_out) {
    if (d_out == NULL) {
        return false;
    }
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
