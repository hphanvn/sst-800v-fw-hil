// File: firmware/common/double_buf.h
// Responsibility: Lock-free atomic ping-pong double buffer for latest SstCellCmd_t exchange.
// Contract: Single-writer double_buf_write() and single-reader double_buf_read().
// Invariant: INVARIANT: Readers never observe a torn command struct across ISR/task boundary.
#ifndef DOUBLE_BUF_H
#define DOUBLE_BUF_H

#include "fw_atomic.h"
#include "sst_types.h"
#include <string.h>

typedef struct {
    SstCellCmd_t      slots[2];
    volatile uint32_t active_idx;
} DoubleBuf_t;

static inline void double_buf_init(DoubleBuf_t *db, const SstCellCmd_t *initial) {
    if (db == NULL) {
        return;
    }
    if (initial != NULL) {
        db->slots[0] = *initial;
        db->slots[1] = *initial;
    } else {
        memset(&db->slots[0], 0, sizeof(SstCellCmd_t));
        memset(&db->slots[1], 0, sizeof(SstCellCmd_t));
    }
    fw_atomic_store_u32(&db->active_idx, 0U);
}

static inline void double_buf_write(DoubleBuf_t *db, const SstCellCmd_t *cmd) {
    uint32_t cur  = fw_atomic_load_u32(&db->active_idx) & 1U;
    uint32_t next = cur ^ 1U;
    db->slots[next] = *cmd;
    fw_atomic_store_u32(&db->active_idx, next);
}

static inline void double_buf_read(const DoubleBuf_t *db, SstCellCmd_t *out) {
    uint32_t idx = fw_atomic_load_u32(&db->active_idx) & 1U;
    *out = db->slots[idx];
}

#endif /* DOUBLE_BUF_H */
