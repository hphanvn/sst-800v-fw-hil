// File: firmware/supervisor/blackbox.h
// Responsibility: Fault black-box ring buffer and binary dump serializer API.
// Contract: Captures 500 pre-trigger + 100 post-trigger cycles and appends IEEE CRC32.
// Invariant: INVARIANT: Total dump size is fixed at BB_DUMP_SIZE (28836 B) with zero heap.
#ifndef BLACKBOX_H
#define BLACKBOX_H

#include "firmware/common/public_api.h"
#include <stdbool.h>
#include <stdint.h>

#define BB_PRE_SAMPLES   500U
#define BB_POST_SAMPLES  100U
#define BB_TOTAL_SAMPLES (BB_PRE_SAMPLES + BB_POST_SAMPLES)
#define BB_MAGIC         0x42424F58U /* "BBOX" */
#define BB_HEADER_SIZE   32U
#define BB_RECORD_SIZE   48U
#define BB_DUMP_SIZE     (BB_HEADER_SIZE + (BB_TOTAL_SAMPLES * BB_RECORD_SIZE) + 4U)

typedef enum {
    BB_ARMED = 0,
    BB_POST_TRIGGER = 1,
    BB_FROZEN = 2
} SstBbState_t;

typedef enum {
    EV_BB_FREEZE = 1
} SstBbSig_t;

typedef struct {
    SstActiveObject_t   ao;
    SstBbState_t        state;
    SstBlackboxRecord_t pre_ring[BB_PRE_SAMPLES];
    uint32_t            pre_head;
    uint32_t            pre_count;
    SstBlackboxRecord_t capture[BB_TOTAL_SAMPLES];
    uint32_t            post_count;
    uint32_t            trigger_faults;
    uint32_t            bkin_latency_ns;
    uint8_t             dump_buf[BB_DUMP_SIZE];
    bool                ready;
    uint32_t            dump_seq;
    const SstHalOps_t  *hal;
} Blackbox_t;

void blackbox_init(Blackbox_t *bb, const SstHalOps_t *hal);
void blackbox_record_sample(Blackbox_t *bb, const SstBlackboxRecord_t *rec);
void blackbox_trigger_fault(Blackbox_t *bb, const SstBlackboxRecord_t *rec,
                            uint32_t fault_flags, uint32_t bkin_latency_ns);
void blackbox_rearm(Blackbox_t *bb);

#endif /* BLACKBOX_H */
