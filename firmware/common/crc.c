// File: firmware/common/crc.c
// Responsibility: Implements CRC8 (0x07) and IEEE 802.3 CRC32 (0xEDB88320).
// Contract: Computes deterministic checksums over arbitrary byte buffers.
// Invariant: INVARIANT: Standard test vector '123456789' yields CRC32=0xCBF43926, CRC8=0xF4.
#include "crc.h"

uint8_t sst_crc8(const uint8_t *data, size_t len) {
    uint8_t crc = 0x00U;
    if (data == NULL) {
        return 0U;
    }
    for (size_t i = 0U; i < len; ++i) {
        crc ^= data[i];
        for (uint8_t b = 0U; b < 8U; ++b) {
            if ((crc & 0x80U) != 0U) {
                crc = (uint8_t)(((uint32_t)crc << 1U) ^ 0x07U);
            } else {
                crc = (uint8_t)((uint32_t)crc << 1U);
            }
        }
    }
    return crc;
}

uint32_t sst_crc32_update(uint32_t crc_state, const uint8_t *data, size_t len) {
    uint32_t crc = crc_state;
    if (data == NULL) {
        return crc;
    }
    for (size_t i = 0U; i < len; ++i) {
        crc ^= (uint32_t)data[i];
        for (uint8_t b = 0U; b < 8U; ++b) {
            uint32_t mask = (uint32_t)(-(int32_t)(crc & 1U));
            crc = (crc >> 1U) ^ (0xEDB88320U & mask);
        }
    }
    return crc;
}

uint32_t sst_crc32(const uint8_t *data, size_t len) {
    if (data == NULL) {
        return 0U;
    }
    return sst_crc32_update(0xFFFFFFFFU, data, len) ^ 0xFFFFFFFFU;
}
