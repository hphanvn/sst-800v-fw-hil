// File: firmware/supervisor/supervisor_node.h
// Responsibility: Top-level supervisor node aggregating all Active Objects and IPC rings.
// Contract: Initializes bootloader/AOs and executes deterministic 1 ms supervisor ticks.
// Invariant: INVARIANT: Static storage only; zero dynamic memory allocation.
#ifndef SUPERVISOR_NODE_H
#define SUPERVISOR_NODE_H

#include "blackbox.h"
#include "comms_ao.h"
#include "firmware/common/public_api.h"
#include "health_wdg.h"
#include "hv_fsm.h"
#include "ota_mgr.h"
#include "sso_monitor.h"
#include <stdint.h>

#define SUP_TLM_RING_CAP  32U
#define SUP_POOL_BLOCKS   16U
#define SUP_POOL_BLK_SIZE 32U

typedef struct {
    HvFsm_t            fsm;
    CommsAo_t          comms;
    OtaMgr_t           ota;
    SsoMonitor_t       sso;
    Blackbox_t         blackbox;
    HealthWdg_t        wdg;
    DoubleBuf_t        cmd_dbuf;
    SpscRing_t         tlm_ring;
    SstCellTlm_t       tlm_storage[SUP_TLM_RING_CAP];
    MemPool_t          ev_pool;
    uint8_t            ev_pool_buf[SUP_POOL_BLOCKS * SUP_POOL_BLK_SIZE];
    const SstHalOps_t *hal;
} SupervisorNode_t;

void supervisor_node_init(SupervisorNode_t *sup, const SstHalOps_t *hal, SstResetReason_t reason);
void supervisor_node_tick_1ms(SupervisorNode_t *sup, float v_dc_in, float v_bus, float tj_c,
                              uint32_t hw_faults, bool bypass_precharge, bool freeze_fsm);

#endif /* SUPERVISOR_NODE_H */
