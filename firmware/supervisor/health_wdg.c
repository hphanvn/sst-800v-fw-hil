// File: firmware/supervisor/health_wdg.c
// Responsibility: Implements Windowed Watchdog (WWDG) checkin validation and expiry tracking.
// Contract: Requires all 3 task bits (ISR, FSM, Comms) inside [4 ms, 12 ms] refresh window.
// Invariant: INVARIANT: Early manual kicks (<4 ms) or missed checkins (>12 ms) latch expired.
#include "health_wdg.h"
#include <string.h>

void health_wdg_init(HealthWdg_t *wdg) {
    if (wdg != NULL) {
        memset(wdg, 0, sizeof(*wdg));
    }
}

void health_wdg_checkin(HealthWdg_t *wdg, uint32_t bit) {
    if (wdg != NULL) {
        wdg->checkin_mask |= bit;
    }
}

SstWwdgStatus_t health_wdg_manual_kick(HealthWdg_t *wdg) {
    if (wdg == NULL) {
        return WWDG_STATUS_EXPIRED;
    }
    if (wdg->elapsed_ms < WWDG_WINDOW_MIN_MS) {
        wdg->expired = true;
        return WWDG_STATUS_EARLY_VIOLATION;
    }
    if ((wdg->checkin_mask & WWDG_ALL_BITS) != WWDG_ALL_BITS) {
        return WWDG_STATUS_OK;
    }
    wdg->last_checkin_mask = wdg->checkin_mask;
    wdg->checkin_mask      = 0U;
    wdg->elapsed_ms        = 0U;
    wdg->healthy_windows++;
    return WWDG_STATUS_REFRESHED;
}

SstWwdgStatus_t health_wdg_tick_1ms(HealthWdg_t *wdg) {
    if (wdg == NULL) {
        return WWDG_STATUS_EXPIRED;
    }
    wdg->elapsed_ms++;
    if (wdg->elapsed_ms > WWDG_WINDOW_MAX_MS) {
        wdg->expired = true;
        return WWDG_STATUS_EXPIRED;
    }
    if ((wdg->elapsed_ms >= WWDG_REFRESH_MS) &&
        ((wdg->checkin_mask & WWDG_ALL_BITS) == WWDG_ALL_BITS)) {
        wdg->last_checkin_mask = wdg->checkin_mask;
        wdg->checkin_mask      = 0U;
        wdg->elapsed_ms        = 0U;
        wdg->healthy_windows++;
        return WWDG_STATUS_REFRESHED;
    }
    return WWDG_STATUS_OK;
}
