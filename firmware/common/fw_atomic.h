// File: firmware/common/fw_atomic.h
// Responsibility: Portable C11/MSVC atomic fence and load/store wrappers for lock-free IPC.
// Contract: Provides fw_atomic_u32_t load/store with acquire/release memory ordering.
// Invariant: INVARIANT: Zero OS mutexes; safe across host MSVC/GCC and Cortex-M7.
#ifndef FW_ATOMIC_H
#define FW_ATOMIC_H

#include <stdint.h>

#if defined(_MSC_VER)
#include <intrin.h>

static inline void fw_memory_barrier(void) {
    volatile long fence = 0L;
    _ReadWriteBarrier();
    (void)_InterlockedOr(&fence, 0L);
    _ReadWriteBarrier();
}

static inline uint32_t fw_atomic_load_u32(const volatile uint32_t *ptr) {
    long val = _InterlockedOr((volatile long *)(uintptr_t)ptr, 0L);
    _ReadWriteBarrier();
    return (uint32_t)val;
}

static inline void fw_atomic_store_u32(volatile uint32_t *ptr, uint32_t val) {
    _ReadWriteBarrier();
    (void)_InterlockedExchange((volatile long *)(uintptr_t)ptr, (long)val);
}

#elif defined(__ARM_ARCH) || defined(__arm__)

static inline void fw_memory_barrier(void) {
    __asm__ volatile("dmb sy" ::: "memory");
}

static inline uint32_t fw_atomic_load_u32(const volatile uint32_t *ptr) {
    return __atomic_load_n(ptr, __ATOMIC_ACQUIRE);
}

static inline void fw_atomic_store_u32(volatile uint32_t *ptr, uint32_t val) {
    __atomic_store_n(ptr, val, __ATOMIC_RELEASE);
}

#else

static inline void fw_memory_barrier(void) {
    __atomic_thread_fence(__ATOMIC_SEQ_CST);
}

static inline uint32_t fw_atomic_load_u32(const volatile uint32_t *ptr) {
    return __atomic_load_n(ptr, __ATOMIC_ACQUIRE);
}

static inline void fw_atomic_store_u32(volatile uint32_t *ptr, uint32_t val) {
    __atomic_store_n(ptr, val, __ATOMIC_RELEASE);
}

#endif

#endif /* FW_ATOMIC_H */
