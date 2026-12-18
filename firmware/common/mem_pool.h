#ifndef MEM_POOL_H
#define MEM_POOL_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct MemPoolNode {
    struct MemPoolNode *next;
} MemPoolNode_t;

typedef struct {
    MemPoolNode_t *free_head;
    uint8_t       *buffer;
    size_t         block_size;
    uint32_t       capacity;
    uint32_t       used_count;
    uint32_t       peak_used;
} MemPool_t;

bool     mem_pool_init(MemPool_t *pool, void *buffer, size_t block_size, uint32_t capacity);
void    *mem_pool_alloc(MemPool_t *pool);
bool     mem_pool_free(MemPool_t *pool, void *ptr);
uint32_t mem_pool_available(const MemPool_t *pool);

#endif /* MEM_POOL_H */
