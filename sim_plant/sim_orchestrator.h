// File: sim_plant/sim_orchestrator.h
// Responsibility: SIL orchestrator state and 250 ns virtual-time stepping API.
// Contract: Connects SstPlant_t, SupervisorNode_t, two PowerCellNode_t, and SstFlashSim_t.
// Invariant: INVARIANT: Single-threaded deterministic tick ordering across all nodes.
#ifndef SIM_ORCHESTRATOR_H
#define SIM_ORCHESTRATOR_H

#include "firmware/hal/sim/public_api.h"
#include "firmware/power_cell/public_api.h"
#include "firmware/supervisor/public_api.h"
#include "sst_plant.h"
#include <stdbool.h>
#include <stdint.h>

typedef struct SstSimContext {
    SstPlant_t       plant;
    SupervisorNode_t sup;
    PowerCellNode_t  cells[2];
    SstFlashSim_t    flash;
    SstHalOps_t      hal;

    uint64_t         sim_time_ns;
    uint64_t         tick_count;
    uint32_t         hw_fault_latched;

    /* Fault-injection flags */
    bool             fault_estop;
    bool             fault_kill_cell2;
    bool             fault_cut_can;
    bool             fault_freeze_fsm;
    bool             fault_bypass_precharge;

    /* Reboot handling */
    bool             pending_reboot;
    SstResetReason_t reboot_reason;
    uint32_t         reboot_count;
    uint32_t         wwdg_reset_count;
} SstSimContext_t;

void sim_orchestrator_init(SstSimContext_t *ctx, const char *work_dir);
void sim_orchestrator_step_us(SstSimContext_t *ctx, uint64_t duration_us);
void sim_orchestrator_reboot(SstSimContext_t *ctx, SstResetReason_t reason);
bool sim_orchestrator_can_tx_from_sup(SstSimContext_t *ctx, uint32_t id,
                                      const uint8_t *data, uint8_t dlc);

#endif /* SIM_ORCHESTRATOR_H */
