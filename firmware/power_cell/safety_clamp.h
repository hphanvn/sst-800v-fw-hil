// File: firmware/power_cell/safety_clamp.h
// Responsibility: Phase-shift safety clamp interface for 50 kHz DAB gate commands.
// Contract: Clamps phase shift to [DAB_PHASE_MIN, DAB_PHASE_MAX] and rejects NaN/Inf.
// Invariant: INVARIANT: Non-finite input forces *d_out = 0.0f and returns false.
#ifndef SAFETY_CLAMP_H
#define SAFETY_CLAMP_H

#include "firmware/common/public_api.h"
#include <stdbool.h>

#define DAB_PHASE_MIN 0.0f
#define DAB_PHASE_MAX 0.45f

bool safety_clamp_phase(float d_in, float *d_out);

#endif /* SAFETY_CLAMP_H */
