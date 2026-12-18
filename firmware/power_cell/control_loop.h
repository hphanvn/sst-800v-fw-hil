#ifndef CONTROL_LOOP_H
#define CONTROL_LOOP_H

#include "sst_types.h"
#include <stdbool.h>
#include <stdint.h>

#define CTRL_DT_S 20.0e-6f

typedef struct {
    float int_v;
    float int_i;
    float last_i_ref;
    float last_d_raw;
    bool  inject_nan;
} ControlLoop_t;

void  control_loop_init(ControlLoop_t *ctrl);
void  control_loop_reset(ControlLoop_t *ctrl);
float control_loop_step(ControlLoop_t *ctrl, const SstCellCmd_t *cmd,
                        float v_dc_in, float v_bus, float i_cell);

#endif /* CONTROL_LOOP_H */
