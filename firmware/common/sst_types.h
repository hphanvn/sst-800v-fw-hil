// File: firmware/common/sst_types.h
// Responsibility: Shared domain types, fault/warn bitmasks, OTA format constants, and pure math helpers.
// Contract: Zero-dependency C11 types and inline math used across firmware and plant containers.
// Invariant: INVARIANT: Safe math helpers (fw_is_finite_f32, fw_clampf) contain no OS or hardware deps.
#ifndef SST_TYPES_H
#define SST_TYPES_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef enum {
    ST_INIT = 0,
    ST_SELF_TEST = 1,
    ST_STANDBY = 2,
    ST_PRECHARGE = 3,
    ST_SOFT_START = 4,
    ST_ACTIVE = 5,
    ST_DERATING = 6,
    ST_FAULT_LATCHED = 7
} SstFsmState_t;

typedef enum {
    FAULT_NONE               = 0U,
    FAULT_BKIN_OCP           = (1U << 0),
    FAULT_VBUS_OV            = (1U << 1),
    FAULT_VDC_IN_OV          = (1U << 2),
    FAULT_CAN_TIMEOUT        = (1U << 3),
    FAULT_ESTOP              = (1U << 4),
    FAULT_OVERTEMP           = (1U << 5),
    FAULT_PRECHARGE_TIMEOUT  = (1U << 6),
    FAULT_UNDERVOLTAGE       = (1U << 7),
    FAULT_CTRL_NAN_OR_BOUNDS = (1U << 8),
    FAULT_SSO_SEVERE         = (1U << 9),
    FAULT_SELF_TEST_FAIL     = (1U << 10),
    FAULT_CELL2_OFFLINE      = (1U << 11),
    FAULT_INRUSH_OCP         = (1U << 12)
} SstFaultBits_t;

#define SST_GLOBAL_FAULT_MASK                                                  \
    (FAULT_BKIN_OCP | FAULT_VBUS_OV | FAULT_VDC_IN_OV | FAULT_CAN_TIMEOUT |    \
     FAULT_ESTOP | FAULT_OVERTEMP | FAULT_PRECHARGE_TIMEOUT |                  \
     FAULT_UNDERVOLTAGE | FAULT_CTRL_NAN_OR_BOUNDS | FAULT_SSO_SEVERE |        \
     FAULT_SELF_TEST_FAIL | FAULT_INRUSH_OCP)

typedef enum {
    WARN_NONE              = 0U,
    WARN_THERMAL_DERATE    = (1U << 0),
    WARN_CELL2_DERATE      = (1U << 1),
    WARN_GRID_SSO_DETECTED = (1U << 2)
} SstWarnBits_t;

typedef enum {
    RESET_REASON_POR          = 0U,
    RESET_REASON_WWDG         = 1U,
    RESET_REASON_OTA_UPDATE   = 2U,
    RESET_REASON_OTA_ROLLBACK = 3U,
    RESET_REASON_SW           = 4U
} SstResetReason_t;

typedef enum {
    BIT_ISR_50KHZ = (1U << 0),
    BIT_FSM_AO    = (1U << 1),
    BIT_COMMS_AO  = (1U << 2),
    WWDG_ALL_BITS = 0x07U
} SstWwdgBits_t;

typedef enum {
    OTA_OK              = 0,
    ERR_OTA_HV_ACTIVE   = -1,
    ERR_OTA_BAD_CRC     = -2,
    ERR_OTA_IO          = -3,
    ERR_OTA_INVALID_ARG = -4
} SstOtaErr_t;

typedef enum {
    OTA_SIM_NONE     = 0U,
    OTA_SIM_HANG_FSM = (1U << 0)
} SstOtaSimFlags_t;

#define OTA_OPT_MAGIC     0x5353544FU /* "SSTO" */
#define OTA_IMG_MAGIC     0x494D4731U /* "IMG1" */
#define OTA_OPT_SIZE      16U
#define OTA_HDR_SIZE      24U
#define OTA_BANK_MAX_SIZE 4096U

typedef struct {
    float    v_bus_ref;
    float    i_cell_limit;
    uint8_t  enable_pwm;
    uint8_t  interleave_en;
    uint8_t  damping_mode;
    uint8_t  clear_fault;
    uint32_t seq;
} SstCellCmd_t;

typedef struct {
    float    v_bus;
    float    i_cell;
    float    phase_d;
    float    tj_c;
    float    wcet_us;
    uint32_t cell_faults;
    uint8_t  cell_id;
    uint8_t  pad[3];
} SstCellTlm_t;

typedef struct {
    uint64_t timestamp_ns;
    float    v_dc_in;
    float    v_bus;
    float    i_cell1;
    float    i_cell2;
    float    i_load;
    float    phase_d1;
    float    phase_d2;
    float    tj_c;
    uint32_t fsm_state;
    uint32_t fault_flags;
} SstBlackboxRecord_t;

typedef struct {
    uint32_t id;
    uint8_t  dlc;
    uint8_t  seq4;
    uint8_t  crc8;
    uint8_t  valid;
    uint8_t  data[16];
    uint32_t timestamp_ms;
} SstCanFrame_t;

static inline bool fw_is_finite_f32(float x) {
    union {
        float    f;
        uint32_t u;
    } v;
    v.f = x;
    return (v.u & 0x7F800000U) != 0x7F800000U;
}

static inline float fw_fabsf(float x) {
    return (x < 0.0f) ? -x : x;
}

static inline float fw_clampf(float x, float lo, float hi) {
    if (x < lo) {
        return lo;
    }
    if (x > hi) {
        return hi;
    }
    return x;
}

static inline float fw_sqrtf(float x) {
    if (x <= 0.0f) {
        return 0.0f;
    }
    union {
        float    f;
        uint32_t u;
    } g;
    g.f = x;
    g.u = (g.u >> 1U) + 0x1FBD1DF5U;
    for (uint32_t i = 0U; i < 4U; ++i) {
        g.f = 0.5f * (g.f + (x / g.f));
    }
    return g.f;
}

static inline const char *sst_fsm_state_name(SstFsmState_t st) {
    switch (st) {
        case ST_INIT:          return "ST_INIT";
        case ST_SELF_TEST:     return "ST_SELF_TEST";
        case ST_STANDBY:       return "ST_STANDBY";
        case ST_PRECHARGE:     return "ST_PRECHARGE";
        case ST_SOFT_START:    return "ST_SOFT_START";
        case ST_ACTIVE:        return "ST_ACTIVE";
        case ST_DERATING:      return "ST_DERATING";
        case ST_FAULT_LATCHED: return "ST_FAULT_LATCHED";
        default:               return "ST_UNKNOWN";
    }
}

#endif /* SST_TYPES_H */
