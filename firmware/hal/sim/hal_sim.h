#ifndef HAL_SIM_H
#define HAL_SIM_H

#include "hal_interface.h"

struct SstSimContext;

void hal_sim_bind(SstHalOps_t *hal, struct SstSimContext *ctx);

#endif /* HAL_SIM_H */
