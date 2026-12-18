// File: firmware/common/os_adapter.h
// Responsibility: Zero-mutex Active Object event queue and dispatch adapter.
// Contract: Provides ao_init(), ao_post(), and ao_process_all() over a bounded ring.
// Invariant: INVARIANT: Deterministic FIFO dispatch with zero OS header dependencies.
#ifndef OS_ADAPTER_H
#define OS_ADAPTER_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define AO_QUEUE_CAP 32U

typedef struct {
    uint16_t sig;
    uint16_t flags;
    uint32_t param_u32;
    float    param_f32;
} SstEvent_t;

typedef struct {
    SstEvent_t buf[AO_QUEUE_CAP];
    uint32_t   head;
    uint32_t   tail;
    uint32_t   count;
} SstEventQueue_t;

typedef struct SstActiveObject {
    const char      *name;
    SstEventQueue_t  queue;
    void           (*dispatch)(struct SstActiveObject *self, const SstEvent_t *ev);
    void            *owner;
} SstActiveObject_t;

static inline void os_queue_init(SstEventQueue_t *q) {
    q->head  = 0U;
    q->tail  = 0U;
    q->count = 0U;
}

static inline bool os_queue_post(SstEventQueue_t *q, const SstEvent_t *ev) {
    if ((q == NULL) || (ev == NULL) || (q->count >= AO_QUEUE_CAP)) {
        return false;
    }
    q->buf[q->head] = *ev;
    q->head         = (q->head + 1U) % AO_QUEUE_CAP;
    q->count++;
    return true;
}

static inline bool os_queue_pop(SstEventQueue_t *q, SstEvent_t *ev) {
    if ((q == NULL) || (ev == NULL) || (q->count == 0U)) {
        return false;
    }
    *ev     = q->buf[q->tail];
    q->tail = (q->tail + 1U) % AO_QUEUE_CAP;
    q->count--;
    return true;
}

static inline void ao_init(SstActiveObject_t *ao, const char *name,
                           void (*dispatch)(SstActiveObject_t *, const SstEvent_t *),
                           void *owner) {
    ao->name     = name;
    ao->dispatch = dispatch;
    ao->owner    = owner;
    os_queue_init(&ao->queue);
}

static inline bool ao_post(SstActiveObject_t *ao, uint16_t sig, uint32_t param_u32, float param_f32) {
    SstEvent_t ev;
    ev.sig       = sig;
    ev.flags     = 0U;
    ev.param_u32 = param_u32;
    ev.param_f32 = param_f32;
    return os_queue_post(&ao->queue, &ev);
}

static inline uint32_t ao_process_all(SstActiveObject_t *ao) {
    SstEvent_t ev;
    uint32_t   processed = 0U;
    if ((ao == NULL) || (ao->dispatch == NULL)) {
        return 0U;
    }
    while (os_queue_pop(&ao->queue, &ev)) {
        ao->dispatch(ao, &ev);
        processed++;
    }
    return processed;
}

#endif /* OS_ADAPTER_H */
