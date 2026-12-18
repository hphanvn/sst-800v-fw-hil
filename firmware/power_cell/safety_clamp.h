#ifndef SAFETY_CLAMP_H
#define SAFETY_CLAMP_H

#include "sst_types.h"
#include <stdbool.h>

#define DAB_PHASE_MIN 0.0f
#define DAB_PHASE_MAX 0.45f

bool safety_clamp_phase(float d_in, float *d_out);

#endif /* SAFETY_CLAMP_H */
