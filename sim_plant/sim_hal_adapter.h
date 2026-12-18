// File: sim_plant/sim_hal_adapter.h
// Responsibility: Binds SstHalOps_t callbacks to the SIL SstSimContext_t orchestrator.
// Contract: Exposes sim_hal_adapter_bind() for sim_orchestrator initialization.
// Invariant: INVARIANT: Keeps hal/sim free of upward dependencies on sim_plant.
#ifndef SIM_HAL_ADAPTER_H
#define SIM_HAL_ADAPTER_H

#include "firmware/common/public_api.h"

struct SstSimContext;

void sim_hal_adapter_bind(SstHalOps_t *hal, struct SstSimContext *ctx);

#endif /* SIM_HAL_ADAPTER_H */
