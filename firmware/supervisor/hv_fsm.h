// File: firmware/supervisor/hv_fsm.h
// Responsibility: High-voltage supervisor finite state machine interface.
// Contract: Drives ST_INIT..ST_FAULT_LATCHED transitions, precharge, derating, and safe-off.
// Invariant: INVARIANT: Any latched fault forces contactors open and PWM disabled.
#ifndef HV_FSM_H
#define HV_FSM_H

#include "firmware/common/public_api.h"
#include <stdbool.h>
#include <stdint.h>

typedef enum {
    EV_FSM_TICK_1MS = 1,
    EV_CMD_START,
    EV_CMD_STOP,
    EV_CLEAR_FAULT,
    EV_FAULT_RAISED
} SstFsmSig_t;

typedef struct {
    float    v_dc_in;
    float    v_bus;
    float    tj_c;
    uint32_t faults_in;
    uint32_t warns_in;
    bool     interlock_closed;
    bool     flash_crc_ok;
    bool     ota_busy;
    bool     bypass_precharge_guard;
} SstFsmInputs_t;

typedef struct {
    SstActiveObject_t ao;
    SstFsmState_t     state;
    uint32_t          state_ms;
    uint32_t          overlap_ms;
    uint32_t          uv_ms;
    uint32_t          latched_faults;
    uint32_t          active_warns;
    bool              thermal_derate;
    bool              cell2_derate;
    bool              sso_derate;
    bool              precharge_done_ramp;
    bool              precharge_relay;
    bool              main_contactor;
    bool              enable_pwm;
    bool              interleave_en;
    bool              damping_mode;
    bool              trigger_blackbox;
    float             v_bus_ref;
    float             i_cell_limit;
    SstFsmInputs_t    inputs;
    const SstHalOps_t *hal;
} HvFsm_t;

void hv_fsm_init(HvFsm_t *fsm, const SstHalOps_t *hal);
void hv_fsm_step_1ms(HvFsm_t *fsm, const SstFsmInputs_t *in);
void hv_fsm_post_cmd(HvFsm_t *fsm, SstFsmSig_t sig);
void hv_fsm_force_fault(HvFsm_t *fsm, uint32_t fault_bit);

#endif /* HV_FSM_H */
