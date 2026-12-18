// File: firmware/supervisor/hv_fsm.c
// Responsibility: Implements HV supervisor state machine, precharge sequencing, and derating.
// Contract: Dispatches 1 ms ticks and commands; enforces OV/OT/UV/E-stop safety trips.
// Invariant: INVARIANT: Latched fault forces relays/PWM off; clear requires Vbus<50V & Tj<95C.
#include "hv_fsm.h"
#include <string.h>
typedef SstFsmState_t (*FsmHandlerFn)(HvFsm_t *fsm, const SstEvent_t *ev);
typedef struct { SstFsmState_t state; FsmHandlerFn handler; } FsmStateRow_t;

static void fsm_log(const HvFsm_t *fsm, const char *msg) {
    if ((fsm->hal != NULL) && (fsm->hal->log_msg != NULL)) {
        fsm->hal->log_msg(fsm->hal->user_ctx, msg);
    }
}

static void fsm_apply_outputs(HvFsm_t *fsm) {
    if (fsm->hal == NULL) { return; }
    if (fsm->hal->set_contactors != NULL) {
        fsm->hal->set_contactors(fsm->hal->user_ctx, fsm->precharge_relay, fsm->main_contactor);
    }
    if (fsm->hal->set_pwm_enable != NULL) {
        fsm->hal->set_pwm_enable(fsm->hal->user_ctx, 0U, fsm->enable_pwm);
        fsm->hal->set_pwm_enable(fsm->hal->user_ctx, 1U, fsm->enable_pwm && !fsm->cell2_derate);
    }
}

static void fsm_enter(HvFsm_t *fsm, SstFsmState_t next) {
    if (fsm->state != next) {
        fsm->state = next; fsm->state_ms = 0U; fsm->overlap_ms = 0U; fsm->uv_ms = 0U;
    }
}

static void fsm_safe_shutdown(HvFsm_t *fsm, uint32_t fault_bits) {
    /* INVARIANT: Fault latch must de-energize precharge, main contactor, and PWM immediately. */
    fsm->latched_faults |= fault_bits;
    fsm->precharge_relay = false; fsm->main_contactor = false; fsm->enable_pwm = false;
    fsm->v_bus_ref = 0.0f; fsm->i_cell_limit = 0.0f;
    if (fsm->state != ST_FAULT_LATCHED) {
        fsm->trigger_blackbox = true;
        fsm_enter(fsm, ST_FAULT_LATCHED);
        fsm_log(fsm, "FSM: FAULT LATCHED - SAFE OFF");
    }
}
static void fsm_update_derate_flags(HvFsm_t *fsm) {
    const SstFsmInputs_t *in = &fsm->inputs;
    /* INVARIANT: Thermal derate hysteresis (>=85C engage, <=75C release) prevents chatter. */
    if (in->tj_c >= 85.0f) { fsm->thermal_derate = true; }
    else if (in->tj_c <= 75.0f) { fsm->thermal_derate = false; }
    fsm->cell2_derate = ((in->faults_in & FAULT_CELL2_OFFLINE) != 0U);
    fsm->sso_derate   = ((in->warns_in & WARN_GRID_SSO_DETECTED) != 0U);
    fsm->damping_mode = fsm->sso_derate;
    fsm->active_warns = (fsm->thermal_derate ? WARN_THERMAL_DERATE : 0U) |
                        (fsm->cell2_derate ? WARN_CELL2_DERATE : 0U) |
                        (fsm->sso_derate ? WARN_GRID_SSO_DETECTED : 0U);
}

static void fsm_compute_limits(HvFsm_t *fsm) {
    float limit = (fsm->thermal_derate || fsm->sso_derate) ? 437.5f : 750.0f;
    fsm->interleave_en = !fsm->cell2_derate;
    if (fsm->cell2_derate) { limit = 625.0f; }
    fsm->i_cell_limit = limit;
}

static SstFsmState_t on_init(HvFsm_t *fsm, const SstEvent_t *ev) {
    (void)ev;
    fsm->precharge_relay = false; fsm->main_contactor = false; fsm->enable_pwm = false;
    fsm->v_bus_ref = 0.0f; fsm->i_cell_limit = 0.0f;
    fsm_log(fsm, "FSM: ST_INIT -> ST_SELF_TEST");
    return ST_SELF_TEST;
}

static SstFsmState_t on_self_test(HvFsm_t *fsm, const SstEvent_t *ev) {
    if ((ev->sig == EV_FSM_TICK_1MS) && (fsm->state_ms >= 5U)) {
        const SstFsmInputs_t *in = &fsm->inputs;
        bool bounds_ok = (in->v_dc_in < 1380.0f) && (in->v_bus < 860.0f) && (in->tj_c < 105.0f);
        if (in->flash_crc_ok && in->interlock_closed && bounds_ok) {
            fsm_log(fsm, "FSM: ST_SELF_TEST -> ST_STANDBY");
            return ST_STANDBY;
        }
        fsm_safe_shutdown(fsm, FAULT_SELF_TEST_FAIL);
        return ST_FAULT_LATCHED;
    }
    return ST_SELF_TEST;
}

static SstFsmState_t on_standby(HvFsm_t *fsm, const SstEvent_t *ev) {
    if ((ev->sig == EV_CMD_START) && fsm->inputs.interlock_closed && !fsm->inputs.ota_busy) {
        fsm->precharge_done_ramp = false;
        if (fsm->inputs.bypass_precharge_guard) {
            fsm->precharge_relay = false;
            fsm->main_contactor  = true;
            fsm_log(fsm, "FSM: BYPASS PRECHARGE -> MAIN CLOSED");
        } else {
            fsm->precharge_relay = true;
            fsm->main_contactor  = false;
            fsm_log(fsm, "FSM: ST_STANDBY -> ST_PRECHARGE");
        }
        return ST_PRECHARGE;
    }
    return ST_STANDBY;
}

static SstFsmState_t on_precharge(HvFsm_t *fsm, const SstEvent_t *ev) {
    if (ev->sig == EV_CMD_STOP) {
        fsm->precharge_relay = false;
        fsm->main_contactor  = false;
        return ST_STANDBY;
    }
    if (ev->sig != EV_FSM_TICK_1MS) { return ST_PRECHARGE; }
    if (fsm->inputs.v_dc_in >= 1140.0f) {
        fsm->main_contactor = true;
        fsm->overlap_ms++;
        if (fsm->overlap_ms >= 10U) {
            fsm->precharge_relay = false;
            fsm->enable_pwm      = true;
            fsm->v_bus_ref       = 0.0f;
            fsm_compute_limits(fsm);
            fsm_log(fsm, "FSM: ST_PRECHARGE -> ST_SOFT_START");
            return ST_SOFT_START;
        }
    } else if (fsm->state_ms >= 3000U) {
        fsm_safe_shutdown(fsm, FAULT_PRECHARGE_TIMEOUT);
        return ST_FAULT_LATCHED;
    }
    return ST_PRECHARGE;
}

static SstFsmState_t on_soft_start(HvFsm_t *fsm, const SstEvent_t *ev) {
    if (ev->sig == EV_CMD_STOP) {
        fsm->enable_pwm     = false;
        fsm->main_contactor = false;
        fsm->v_bus_ref      = 0.0f;
        return ST_STANDBY;
    }
    if (ev->sig != EV_FSM_TICK_1MS) { return ST_SOFT_START; }
    fsm_compute_limits(fsm);
    fsm->v_bus_ref = 800.0f * fw_clampf((float)fsm->state_ms / 50.0f, 0.0f, 1.0f);
    if ((fsm->state_ms >= 50U) && (fw_fabsf(fsm->inputs.v_bus - 800.0f) <= 15.0f)) {
        fsm->v_bus_ref = 800.0f;
        fsm_log(fsm, "FSM: ST_SOFT_START -> ST_ACTIVE");
        return ST_ACTIVE;
    }
    return ST_SOFT_START;
}

static SstFsmState_t on_active_or_derating(HvFsm_t *fsm, const SstEvent_t *ev) {
    if (ev->sig == EV_CMD_STOP) {
        fsm->enable_pwm     = false;
        fsm->main_contactor = false;
        fsm->v_bus_ref      = 0.0f;
        return ST_STANDBY;
    }
    if (ev->sig != EV_FSM_TICK_1MS) { return fsm->state; }
    fsm->v_bus_ref = 800.0f;
    fsm_compute_limits(fsm);
    if (fsm->inputs.v_bus < 720.0f) {
        fsm->uv_ms++;
        if (fsm->uv_ms > 5U) {
            fsm_safe_shutdown(fsm, FAULT_UNDERVOLTAGE);
            return ST_FAULT_LATCHED;
        }
    } else {
        fsm->uv_ms = 0U;
    }
    return (fsm->thermal_derate || fsm->cell2_derate || fsm->sso_derate)
               ? ST_DERATING
               : ST_ACTIVE;
}

static SstFsmState_t on_fault_latched(HvFsm_t *fsm, const SstEvent_t *ev) {
    fsm->precharge_relay = false; fsm->main_contactor = false; fsm->enable_pwm = false;
    fsm->v_bus_ref = 0.0f;
    if ((ev->sig == EV_CLEAR_FAULT) && ((fsm->inputs.faults_in & SST_GLOBAL_FAULT_MASK) == 0U) &&
        (fsm->inputs.v_bus < 50.0f) && (fsm->inputs.tj_c < 95.0f)) {
        fsm->latched_faults = FAULT_NONE; fsm->thermal_derate = false;
        fsm_log(fsm, "FSM: FAULT CLEARED -> ST_STANDBY");
        return ST_STANDBY;
    }
    return ST_FAULT_LATCHED;
}

static const FsmStateRow_t kFsmTable[] = {
    {ST_INIT, on_init}, {ST_SELF_TEST, on_self_test}, {ST_STANDBY, on_standby},
    {ST_PRECHARGE, on_precharge}, {ST_SOFT_START, on_soft_start},
    {ST_ACTIVE, on_active_or_derating}, {ST_DERATING, on_active_or_derating},
    {ST_FAULT_LATCHED, on_fault_latched}
};

static void fsm_dispatch(SstActiveObject_t *ao, const SstEvent_t *ev) {
    HvFsm_t *fsm = (HvFsm_t *)ao->owner;
    if (ev->sig == EV_FSM_TICK_1MS) {
        fsm->state_ms++;
        fsm_update_derate_flags(fsm);
        uint32_t crit = fsm->inputs.faults_in & SST_GLOBAL_FAULT_MASK;
        if (fsm->inputs.v_bus > 860.0f)    { crit |= FAULT_VBUS_OV; }
        if (fsm->inputs.v_dc_in > 1380.0f) { crit |= FAULT_VDC_IN_OV; }
        if (fsm->inputs.tj_c >= 105.0f)    { crit |= FAULT_OVERTEMP; }
        if (!fsm->inputs.interlock_closed && (fsm->state >= ST_PRECHARGE) &&
            (fsm->state != ST_FAULT_LATCHED)) {
            crit |= FAULT_ESTOP;
        }
        if (crit != 0U) {
            fsm_safe_shutdown(fsm, crit);
            fsm_apply_outputs(fsm);
            return;
        }
    } else if (ev->sig == EV_FAULT_RAISED) {
        fsm_safe_shutdown(fsm, ev->param_u32);
        fsm_apply_outputs(fsm);
        return;
    }
    for (size_t i = 0U; i < (sizeof(kFsmTable) / sizeof(kFsmTable[0])); ++i) {
        if (kFsmTable[i].state == fsm->state) {
            fsm_enter(fsm, kFsmTable[i].handler(fsm, ev));
            break;
        }
    }
    fsm_apply_outputs(fsm);
}

void hv_fsm_init(HvFsm_t *fsm, const SstHalOps_t *hal) {
    memset(fsm, 0, sizeof(*fsm));
    fsm->hal           = hal;
    fsm->state         = ST_INIT;
    fsm->interleave_en = true;
    ao_init(&fsm->ao, "fsm_ao", fsm_dispatch, fsm);
}

void hv_fsm_step_1ms(HvFsm_t *fsm, const SstFsmInputs_t *in) {
    if ((fsm != NULL) && (in != NULL)) {
        fsm->inputs = *in;
        ao_post(&fsm->ao, EV_FSM_TICK_1MS, 0U, 0.0f);
        ao_process_all(&fsm->ao);
    }
}

void hv_fsm_post_cmd(HvFsm_t *fsm, SstFsmSig_t sig) {
    if (fsm != NULL) {
        ao_post(&fsm->ao, (uint16_t)sig, 0U, 0.0f);
        ao_process_all(&fsm->ao);
    }
}

void hv_fsm_force_fault(HvFsm_t *fsm, uint32_t fault_bit) {
    if (fsm != NULL) {
        ao_post(&fsm->ao, EV_FAULT_RAISED, fault_bit, 0.0f);
        ao_process_all(&fsm->ao);
    }
}
