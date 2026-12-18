// File: firmware/common/spsc_ring.h
// Responsibility: Lock-free Single-Producer Single-Consumer (SPSC) ring buffer.
// Contract: Power-of-two/bounded capacity FIFO using fw_atomic acquire/release indices.
// Invariant: INVARIANT: Safe for single ISR producer and single task consumer without locks.
#ifndef SPSC_RING_H
#define SPSC_RING_H

#include "fw_atomic.h"
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef struct {
    volatile uint32_t head;
    volatile uint32_t tail;
    uint32_t          mask;
    uint32_t          capacity;
    size_t            elem_size;
    uint8_t          *storage;
} SpscRing_t;

static inline bool spsc_init(SpscRing_t *ring, void *storage, uint32_t capacity, size_t elem_size) {
    if ((ring == NULL) || (storage == NULL) || (elem_size == 0U)) {
        return false;
    }
    /* Capacity must be a power of 2 and >= 2 */
    if ((capacity < 2U) || ((capacity & (capacity - 1U)) != 0U)) {
        return false;
    }
    ring->head      = 0U;
    ring->tail      = 0U;
    ring->capacity  = capacity;
    ring->mask      = capacity - 1U;
    ring->elem_size = elem_size;
    ring->storage   = (uint8_t *)storage;
    return true;
}

static inline uint32_t spsc_count(const SpscRing_t *ring) {
    uint32_t h = fw_atomic_load_u32(&ring->head);
    uint32_t t = fw_atomic_load_u32(&ring->tail);
    return h - t;
}

static inline bool spsc_is_empty(const SpscRing_t *ring) {
    return spsc_count(ring) == 0U;
}

static inline bool spsc_is_full(const SpscRing_t *ring) {
    return spsc_count(ring) >= ring->capacity;
}

static inline bool spsc_push(SpscRing_t *ring, const void *item) {
    uint32_t h = fw_atomic_load_u32(&ring->head);
    uint32_t t = fw_atomic_load_u32(&ring->tail);
    if ((h - t) >= ring->capacity) {
        return false;
    }
    uint32_t idx = h & ring->mask;
    memcpy(ring->storage + ((size_t)idx * ring->elem_size), item, ring->elem_size);
    fw_atomic_store_u32(&ring->head, h + 1U);
    return true;
}

static inline bool spsc_pop(SpscRing_t *ring, void *out_item) {
    uint32_t t = fw_atomic_load_u32(&ring->tail);
    uint32_t h = fw_atomic_load_u32(&ring->head);
    if (h == t) {
        return false;
    }
    uint32_t idx = t & ring->mask;
    memcpy(out_item, ring->storage + ((size_t)idx * ring->elem_size), ring->elem_size);
    fw_atomic_store_u32(&ring->tail, t + 1U);
    return true;
}

#endif /* SPSC_RING_H */
