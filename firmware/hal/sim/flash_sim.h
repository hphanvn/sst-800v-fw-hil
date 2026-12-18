// File: firmware/hal/sim/flash_sim.h
// Responsibility: File-backed dual-bank flash, option bytes, and blackbox storage simulation API.
// Contract: Provides bounded read/write/verify operations returning explicit boolean success.
// Invariant: INVARIANT: All offsets and lengths are bounds-checked against FLASH_SIM_BANK_SIZE.
#ifndef FLASH_SIM_H
#define FLASH_SIM_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define FLASH_SIM_BANK_SIZE 4096U
#define FLASH_SIM_PATH_MAX  512U

typedef struct {
    char    work_dir[256];
    uint8_t bank_a[FLASH_SIM_BANK_SIZE];
    uint8_t bank_b[FLASH_SIM_BANK_SIZE];
    uint8_t opt_bytes[16];
    bool    initialized;
} SstFlashSim_t;

bool flash_sim_init(SstFlashSim_t *fs, const char *work_dir);
bool flash_sim_read(SstFlashSim_t *fs, uint8_t bank, uint32_t offset, uint8_t *buf, size_t len);
bool flash_sim_write(SstFlashSim_t *fs, uint8_t bank, uint32_t offset, const uint8_t *buf, size_t len);
bool flash_sim_read_opt(SstFlashSim_t *fs, uint8_t *buf, size_t len);
bool flash_sim_write_opt(SstFlashSim_t *fs, const uint8_t *buf, size_t len);
bool flash_sim_verify_bank_crc(const SstFlashSim_t *fs, uint8_t bank);
bool flash_sim_write_blackbox(const SstFlashSim_t *fs, const uint8_t *data, size_t len);

#endif /* FLASH_SIM_H */
