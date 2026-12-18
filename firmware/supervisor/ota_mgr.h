// File: firmware/supervisor/ota_mgr.h
// Responsibility: Dual-bank A/B OTA manager and bootloader trial confirmation API.
// Contract: Stages images only in ST_STANDBY and confirms after 5 healthy WWDG windows.
// Invariant: INVARIANT: HV interlock prevents OTA staging while bus or PWM is active.
#ifndef OTA_MGR_H
#define OTA_MGR_H

#include "firmware/common/public_api.h"
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef enum {
    EV_OTA_HEALTHY_WINDOWS = 1
} SstOtaSig_t;

typedef struct {
    uint8_t          active_bank;
    uint8_t          pending_bank;
    uint8_t          trial_boot_flag;
    uint8_t          boot_attempts;
    uint32_t         running_version;
    uint32_t         running_fault_sim_flags;
    SstResetReason_t reset_reason;
} SstBootInfo_t;

typedef struct {
    SstActiveObject_t  ao;
    SstBootInfo_t      boot;
    bool               busy;
    const SstHalOps_t *hal;
} OtaMgr_t;

void        ota_bootloader_select(const SstHalOps_t *hal, SstResetReason_t hw_reason, SstBootInfo_t *out_info);
void        ota_mgr_init(OtaMgr_t *mgr, const SstHalOps_t *hal, const SstBootInfo_t *boot);
SstOtaErr_t ota_stage_and_activate(OtaMgr_t *mgr, SstFsmState_t fsm_state, uint32_t version,
                                   uint32_t fault_sim_flags, const uint8_t *payload, size_t len);
void        ota_notify_healthy_windows(OtaMgr_t *mgr, uint32_t healthy_windows);

#endif /* OTA_MGR_H */
