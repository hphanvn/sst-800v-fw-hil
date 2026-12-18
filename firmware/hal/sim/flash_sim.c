// File: firmware/hal/sim/flash_sim.c
// Responsibility: Implements file-backed dual-bank flash, option bytes, and blackbox dump persistence.
// Contract: Initializes default Bank A/B images and option bytes, propagating I/O status.
// Invariant: INVARIANT: Never writes out-of-bounds or ignores initial flash persistence failures.
#include "flash_sim.h"
#include "firmware/common/public_api.h"
#include <stdio.h>
#include <string.h>

static void build_path(const SstFlashSim_t *fs, const char *name, char *out, size_t out_sz) {
    if (fs->work_dir[0] != '\0') {
        snprintf(out, out_sz, "%s/%s", fs->work_dir, name);
    } else {
        snprintf(out, out_sz, "%s", name);
    }
}

static bool load_file(const char *path, uint8_t *buf, size_t len) {
    FILE *fp = fopen(path, "rb");
    if (fp == NULL) {
        return false;
    }
    size_t n = fread(buf, 1U, len, fp);
    fclose(fp);
    return n == len;
}

static bool save_file(const char *path, const uint8_t *buf, size_t len) {
    FILE *fp = fopen(path, "wb");
    if (fp == NULL) {
        return false;
    }
    size_t n = fwrite(buf, 1U, len, fp);
    fclose(fp);
    return n == len;
}

static void init_default_bank_a(SstFlashSim_t *fs) {
    static const uint8_t kPayload[16] = {'M','V','S','S','T','_','V','1','_','0','_','0','_','O','K','!'};
    memset(fs->bank_a, 0xFF, FLASH_SIM_BANK_SIZE);
    uint32_t p_crc = sst_crc32(kPayload, sizeof(kPayload));
    sst_put_u32_le(&fs->bank_a[0], OTA_IMG_MAGIC);
    sst_put_u32_le(&fs->bank_a[4], 0x00010000U);
    sst_put_u32_le(&fs->bank_a[8], 0U);
    sst_put_u32_le(&fs->bank_a[12], (uint32_t)sizeof(kPayload));
    sst_put_u32_le(&fs->bank_a[16], p_crc);
    sst_put_u32_le(&fs->bank_a[20], sst_crc32(fs->bank_a, 20U));
    memcpy(&fs->bank_a[OTA_HDR_SIZE], kPayload, sizeof(kPayload));
}

bool flash_sim_init(SstFlashSim_t *fs, const char *work_dir) {
    char path[FLASH_SIM_PATH_MAX];
    bool ok = true;
    memset(fs, 0, sizeof(*fs));
    if (work_dir != NULL) {
        snprintf(fs->work_dir, sizeof(fs->work_dir), "%s", work_dir);
    }

    build_path(fs, "flash_bank_a.bin", path, sizeof(path));
    if (!load_file(path, fs->bank_a, FLASH_SIM_BANK_SIZE)) {
        init_default_bank_a(fs);
        ok = save_file(path, fs->bank_a, FLASH_SIM_BANK_SIZE) && ok;
    }

    build_path(fs, "flash_bank_b.bin", path, sizeof(path));
    if (!load_file(path, fs->bank_b, FLASH_SIM_BANK_SIZE)) {
        memset(fs->bank_b, 0xFF, FLASH_SIM_BANK_SIZE);
        ok = save_file(path, fs->bank_b, FLASH_SIM_BANK_SIZE) && ok;
    }

    build_path(fs, "option_bytes.bin", path, sizeof(path));
    if (!load_file(path, fs->opt_bytes, sizeof(fs->opt_bytes))) {
        memset(fs->opt_bytes, 0, sizeof(fs->opt_bytes));
        sst_put_u32_le(&fs->opt_bytes[0], OTA_OPT_MAGIC);
        sst_put_u32_le(&fs->opt_bytes[12], sst_crc32(fs->opt_bytes, 12U));
        ok = save_file(path, fs->opt_bytes, sizeof(fs->opt_bytes)) && ok;
    }
    fs->initialized = ok;
    return ok;
}

bool flash_sim_read(SstFlashSim_t *fs, uint8_t bank, uint32_t offset, uint8_t *buf, size_t len) {
    if ((fs == NULL) || (buf == NULL) || (offset > FLASH_SIM_BANK_SIZE) ||
        (len > (size_t)(FLASH_SIM_BANK_SIZE - offset))) {
        return false;
    }
    const uint8_t *src = ((bank & 1U) == 0U) ? fs->bank_a : fs->bank_b;
    memcpy(buf, src + offset, len);
    return true;
}

bool flash_sim_write(SstFlashSim_t *fs, uint8_t bank, uint32_t offset, const uint8_t *buf, size_t len) {
    char path[FLASH_SIM_PATH_MAX];
    if ((fs == NULL) || (buf == NULL) || (offset > FLASH_SIM_BANK_SIZE) ||
        (len > (size_t)(FLASH_SIM_BANK_SIZE - offset))) {
        return false;
    }
    uint8_t *dst = ((bank & 1U) == 0U) ? fs->bank_a : fs->bank_b;
    memcpy(dst + offset, buf, len);
    build_path(fs, ((bank & 1U) == 0U) ? "flash_bank_a.bin" : "flash_bank_b.bin", path, sizeof(path));
    return save_file(path, dst, FLASH_SIM_BANK_SIZE);
}

bool flash_sim_read_opt(SstFlashSim_t *fs, uint8_t *buf, size_t len) {
    if ((fs == NULL) || (buf == NULL) || (len > sizeof(fs->opt_bytes))) {
        return false;
    }
    memcpy(buf, fs->opt_bytes, len);
    return true;
}

bool flash_sim_write_opt(SstFlashSim_t *fs, const uint8_t *buf, size_t len) {
    char path[FLASH_SIM_PATH_MAX];
    if ((fs == NULL) || (buf == NULL) || (len > sizeof(fs->opt_bytes))) {
        return false;
    }
    memcpy(fs->opt_bytes, buf, len);
    build_path(fs, "option_bytes.bin", path, sizeof(path));
    return save_file(path, fs->opt_bytes, sizeof(fs->opt_bytes));
}

bool flash_sim_verify_bank_crc(const SstFlashSim_t *fs, uint8_t bank) {
    const uint8_t *src = ((bank & 1U) == 0U) ? fs->bank_a : fs->bank_b;
    if (sst_get_u32_le(&src[0]) != OTA_IMG_MAGIC) {
        return false;
    }
    if (sst_get_u32_le(&src[20]) != sst_crc32(src, 20U)) {
        return false;
    }
    uint32_t p_len = sst_get_u32_le(&src[12]);
    if ((p_len == 0U) || (p_len > (FLASH_SIM_BANK_SIZE - OTA_HDR_SIZE))) {
        return false;
    }
    return sst_get_u32_le(&src[16]) == sst_crc32(&src[OTA_HDR_SIZE], p_len);
}

bool flash_sim_write_blackbox(const SstFlashSim_t *fs, const uint8_t *data, size_t len) {
    char path[FLASH_SIM_PATH_MAX];
    if ((fs == NULL) || (data == NULL)) {
        return false;
    }
    build_path(fs, "blackbox_dump.bin", path, sizeof(path));
    return save_file(path, data, len);
}
