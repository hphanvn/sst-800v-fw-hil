// File: firmware/common/mem_pool.c
// Responsibility: Implements O(1) fixed-block static memory pool allocator.
// Contract: Manages free-list over caller-owned buffer with pointer-alignment validation.
// Invariant: INVARIANT: Zero dynamic heap; all blocks reside in static caller buffer.
#include "mem_pool.h"

bool mem_pool_init(MemPool_t *pool, void *buffer, size_t block_size, uint32_t capacity) {
    if ((pool == NULL) || (buffer == NULL) || (capacity == 0U)) {
        return false;
    }
    if (block_size < sizeof(MemPoolNode_t)) {
        return false;
    }
    pool->buffer     = (uint8_t *)buffer;
    pool->block_size = block_size;
    pool->capacity   = capacity;
    pool->used_count = 0U;
    pool->peak_used  = 0U;
    pool->free_head  = NULL;

    for (uint32_t i = capacity; i > 0U; --i) {
        uint8_t *slot       = pool->buffer + ((size_t)(i - 1U) * block_size);
        MemPoolNode_t *node = (MemPoolNode_t *)(void *)slot;
        node->next          = pool->free_head;
        pool->free_head     = node;
    }
    return true;
}

void *mem_pool_alloc(MemPool_t *pool) {
    if ((pool == NULL) || (pool->free_head == NULL)) {
        return NULL;
    }
    MemPoolNode_t *node = pool->free_head;
    pool->free_head     = node->next;
    pool->used_count++;
    if (pool->used_count > pool->peak_used) {
        pool->peak_used = pool->used_count;
    }
    return (void *)node;
}

bool mem_pool_free(MemPool_t *pool, void *ptr) {
    if ((pool == NULL) || (ptr == NULL)) {
        return false;
    }
    uint8_t *p   = (uint8_t *)ptr;
    uint8_t *end = pool->buffer + (pool->block_size * (size_t)pool->capacity);
    if ((p < pool->buffer) || (p >= end)) {
        return false;
    }
    size_t offset = (size_t)(p - pool->buffer);
    if ((offset % pool->block_size) != 0U) {
        return false;
    }
    if (pool->used_count == 0U) {
        return false;
    }
    MemPoolNode_t *node = (MemPoolNode_t *)ptr;
    node->next          = pool->free_head;
    pool->free_head     = node;
    pool->used_count--;
    return true;
}

uint32_t mem_pool_available(const MemPool_t *pool) {
    if (pool == NULL) {
        return 0U;
    }
    return pool->capacity - pool->used_count;
}
