// File: firmware/supervisor/health_wdg.h
// Responsibility: Windowed Watchdog (WWDG) multi-task checkin and expiry monitor API.
// Contract: Tracks 50 kHz ISR, FSM AO, and Comms AO checkins within [4 ms, 12 ms].
// Invariant: INVARIANT: Early kicks (<4 ms) or missed checkins (>12 ms) latch expiry.
#ifndef HEALTH_WDG_H
#define HEALTH_WDG_H

#include "firmware/common/public_api.h"
#include <stdbool.h>
#include <stdint.h>

#define WWDG_WINDOW_MIN_MS 4U
#define WWDG_WINDOW_MAX_MS 12U
#define WWDG_REFRESH_MS    10U

typedef enum {
    WWDG_STATUS_OK = 0,
    WWDG_STATUS_REFRESHED,
    WWDG_STATUS_EXPIRED,
    WWDG_STATUS_EARLY_VIOLATION
} SstWwdgStatus_t;

typedef struct {
    uint32_t checkin_mask;
    uint32_t last_checkin_mask;
    uint32_t elapsed_ms;
    uint32_t healthy_windows;
    bool     expired;
} HealthWdg_t;

void            health_wdg_init(HealthWdg_t *wdg);
void            health_wdg_checkin(HealthWdg_t *wdg, uint32_t bit);
SstWwdgStatus_t health_wdg_tick_1ms(HealthWdg_t *wdg);
SstWwdgStatus_t health_wdg_manual_kick(HealthWdg_t *wdg);

#endif /* HEALTH_WDG_H */
