// File: firmware/common/crc.h
// Responsibility: CRC8, IEEE 802.3 CRC32, and endian-safe serialization helpers.
// Contract: Provides sst_crc8(), sst_crc32(), and unaligned LE pack/unpack inlines.
// Invariant: INVARIANT: Zero lookup-table heap allocation; pure bit-serial/inline math.
#ifndef SST_CRC_H
#define SST_CRC_H

#include <stddef.h>
#include <stdint.h>

uint8_t  sst_crc8(const uint8_t *data, size_t len);
uint32_t sst_crc32_update(uint32_t crc_state, const uint8_t *data, size_t len);
uint32_t sst_crc32(const uint8_t *data, size_t len);

static inline void sst_put_u16_le(uint8_t *dst, uint16_t v) {
    dst[0] = (uint8_t)(v & 0xFFU);
    dst[1] = (uint8_t)((v >> 8U) & 0xFFU);
}

static inline uint16_t sst_get_u16_le(const uint8_t *src) {
    return (uint16_t)src[0] | ((uint16_t)src[1] << 8U);
}

static inline void sst_put_u32_le(uint8_t *dst, uint32_t v) {
    dst[0] = (uint8_t)(v & 0xFFU);
    dst[1] = (uint8_t)((v >> 8U) & 0xFFU);
    dst[2] = (uint8_t)((v >> 16U) & 0xFFU);
    dst[3] = (uint8_t)((v >> 24U) & 0xFFU);
}

static inline uint32_t sst_get_u32_le(const uint8_t *src) {
    return ((uint32_t)src[0]) |
           ((uint32_t)src[1] << 8U) |
           ((uint32_t)src[2] << 16U) |
           ((uint32_t)src[3] << 24U);
}

static inline void sst_put_u64_le(uint8_t *dst, uint64_t v) {
    sst_put_u32_le(dst, (uint32_t)(v & 0xFFFFFFFFULL));
    sst_put_u32_le(dst + 4U, (uint32_t)((v >> 32U) & 0xFFFFFFFFULL));
}

static inline void sst_put_f32_le(uint8_t *dst, float f) {
    union {
        float    val;
        uint32_t u;
    } c;
    c.val = f;
    sst_put_u32_le(dst, c.u);
}

static inline float sst_get_f32_le(const uint8_t *src) {
    union {
        float    val;
        uint32_t u;
    } c;
    c.u = sst_get_u32_le(src);
    return c.val;
}

#endif /* SST_CRC_H */
