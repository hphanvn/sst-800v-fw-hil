#ifndef SSO_MONITOR_H
#define SSO_MONITOR_H

#include "os_adapter.h"
#include "sst_types.h"
#include <stdbool.h>
#include <stdint.h>

#define SSO_NUM_BINS   5U
#define SSO_WINDOW_LEN 100U

typedef enum {
    EV_SSO_SAMPLE_1KHZ = 1
} SstSsoSig_t;

typedef struct {
    SstActiveObject_t ao;
    float             hpf_y;
    float             x_prev;
    bool              initialized;
    uint32_t          sample_idx;
    float             q1[SSO_NUM_BINS];
    float             q2[SSO_NUM_BINS];
    float             last_vpp;
    uint32_t          warn_streak;
    uint32_t          clear_streak;
    uint32_t          severe_streak;
    bool              warn_active;
    bool              severe_fault;
} SsoMonitor_t;

void sso_monitor_init(SsoMonitor_t *sso);
void sso_monitor_sample_1khz(SsoMonitor_t *sso, float v_dc_in);

#endif /* SSO_MONITOR_H */
