// File: firmware/supervisor/ota_mgr.c
// Responsibility: Implements dual-bank A/B OTA staging, CRC32 verification, and WWDG rollback.
// Contract: Enforces ST_STANDBY interlock and confirms trial bank after 5 healthy WWDG windows.
// Invariant: INVARIANT: WWDG reset during trial boot triggers automatic rollback to prior bank.
#include "ota_mgr.h"
#include <string.h>

typedef struct {
    uint32_t magic;
    uint8_t  active_bank;
    uint8_t  pending_bank;
    uint8_t  trial_boot_flag;
    uint8_t  boot_attempts;
    uint32_t reserved;
    uint32_t crc32;
} OptRaw_t;

typedef struct {
    uint32_t magic;
    uint32_t version;
    uint32_t fault_sim_flags;
    uint32_t payload_len;
    uint32_t payload_crc32;
    uint32_t header_crc32;
} ImgHdr_t;

static void opt_encode(const OptRaw_t *o, uint8_t buf[OTA_OPT_SIZE]) {
    sst_put_u32_le(&buf[0], o->magic);
    buf[4] = o->active_bank;
    buf[5] = o->pending_bank;
    buf[6] = o->trial_boot_flag;
    buf[7] = o->boot_attempts;
    sst_put_u32_le(&buf[8], o->reserved);
    sst_put_u32_le(&buf[12], sst_crc32(buf, 12U));
}

static bool opt_decode(const uint8_t buf[OTA_OPT_SIZE], OptRaw_t *o) {
    uint32_t magic = sst_get_u32_le(&buf[0]);
    uint32_t crc   = sst_get_u32_le(&buf[12]);
    if ((magic != OTA_OPT_MAGIC) || (crc != sst_crc32(buf, 12U))) {
        return false;
    }
    o->magic           = magic;
    o->active_bank     = buf[4] & 1U;
    o->pending_bank    = buf[5] & 1U;
    o->trial_boot_flag = buf[6] ? 1U : 0U;
    o->boot_attempts   = buf[7];
    o->reserved        = sst_get_u32_le(&buf[8]);
    o->crc32           = crc;
    return true;
}

static bool read_img_hdr(const SstHalOps_t *hal, uint8_t bank, ImgHdr_t *hdr) {
    uint8_t raw[OTA_HDR_SIZE];
    if ((hal == NULL) || (hal->flash_read == NULL) ||
        !hal->flash_read(hal->user_ctx, bank, 0U, raw, OTA_HDR_SIZE)) {
        return false;
    }
    hdr->magic           = sst_get_u32_le(&raw[0]);
    hdr->version         = sst_get_u32_le(&raw[4]);
    hdr->fault_sim_flags = sst_get_u32_le(&raw[8]);
    hdr->payload_len     = sst_get_u32_le(&raw[12]);
    hdr->payload_crc32   = sst_get_u32_le(&raw[16]);
    hdr->header_crc32    = sst_get_u32_le(&raw[20]);
    return (hdr->magic == OTA_IMG_MAGIC) && (hdr->header_crc32 == sst_crc32(raw, 20U));
}

void ota_bootloader_select(const SstHalOps_t *hal, SstResetReason_t hw_reason, SstBootInfo_t *out_info) {
    uint8_t  raw[OTA_OPT_SIZE];
    OptRaw_t opt;
    memset(out_info, 0, sizeof(*out_info));
    out_info->reset_reason = hw_reason;

    if ((hal != NULL) && (hal->flash_read_opt != NULL) &&
        hal->flash_read_opt(hal->user_ctx, raw, OTA_OPT_SIZE) && opt_decode(raw, &opt)) {
        if (opt.trial_boot_flag != 0U) {
            opt.boot_attempts++;
            if (opt.boot_attempts > 1U) {
                opt.trial_boot_flag    = 0U;
                opt.pending_bank       = opt.active_bank;
                opt.boot_attempts      = 0U;
                out_info->reset_reason = RESET_REASON_OTA_ROLLBACK;
            }
            opt_encode(&opt, raw);
            if (hal->flash_write_opt != NULL) {
                (void)hal->flash_write_opt(hal->user_ctx, raw, OTA_OPT_SIZE);
            }
        }
        uint8_t run_bank          = (opt.trial_boot_flag != 0U) ? opt.pending_bank : opt.active_bank;
        out_info->active_bank     = run_bank;
        out_info->pending_bank    = opt.pending_bank;
        out_info->trial_boot_flag = opt.trial_boot_flag;
        out_info->boot_attempts   = opt.boot_attempts;
    } else {
        memset(&opt, 0, sizeof(opt));
        opt.magic = OTA_OPT_MAGIC;
        opt_encode(&opt, raw);
        if ((hal != NULL) && (hal->flash_write_opt != NULL)) {
            (void)hal->flash_write_opt(hal->user_ctx, raw, OTA_OPT_SIZE);
        }
    }

    ImgHdr_t hdr;
    if (read_img_hdr(hal, out_info->active_bank, &hdr)) {
        out_info->running_version         = hdr.version;
        out_info->running_fault_sim_flags = hdr.fault_sim_flags;
    } else {
        out_info->running_version = 0x00010000U;
    }
}

static void ota_dispatch(SstActiveObject_t *ao, const SstEvent_t *ev) {
    OtaMgr_t *mgr = (OtaMgr_t *)ao->owner;
    if ((ev->sig == EV_OTA_HEALTHY_WINDOWS) && (mgr->boot.trial_boot_flag != 0U) &&
        (ev->param_u32 >= 5U)) {
        uint8_t  raw[OTA_OPT_SIZE];
        OptRaw_t opt;
        memset(&opt, 0, sizeof(opt));
        opt.magic                 = OTA_OPT_MAGIC;
        opt.active_bank           = mgr->boot.pending_bank;
        opt.pending_bank          = mgr->boot.pending_bank;
        opt.trial_boot_flag       = 0U;
        opt.boot_attempts         = 0U;
        mgr->boot.active_bank     = opt.active_bank;
        mgr->boot.trial_boot_flag = 0U;
        mgr->boot.boot_attempts   = 0U;
        opt_encode(&opt, raw);
        if ((mgr->hal != NULL) && (mgr->hal->flash_write_opt != NULL)) {
            (void)mgr->hal->flash_write_opt(mgr->hal->user_ctx, raw, OTA_OPT_SIZE);
            if (mgr->hal->log_msg != NULL) {
                mgr->hal->log_msg(mgr->hal->user_ctx, "OTA: Trial boot confirmed");
            }
        }
    }
}

void ota_mgr_init(OtaMgr_t *mgr, const SstHalOps_t *hal, const SstBootInfo_t *boot) {
    memset(mgr, 0, sizeof(*mgr));
    mgr->hal = hal;
    if (boot != NULL) {
        mgr->boot = *boot;
    }
    ao_init(&mgr->ao, "ota_ao", ota_dispatch, mgr);
}

SstOtaErr_t ota_stage_and_activate(OtaMgr_t *mgr, SstFsmState_t fsm_state, uint32_t version,
                                   uint32_t fault_sim_flags, const uint8_t *payload, size_t len) {
    if ((mgr == NULL) || (mgr->hal == NULL) || (payload == NULL) ||
        (len == 0U) || (len > (OTA_BANK_MAX_SIZE - OTA_HDR_SIZE))) {
        return ERR_OTA_INVALID_ARG;
    }
    if (fsm_state != ST_STANDBY) {
        if (mgr->hal->log_msg != NULL) {
            mgr->hal->log_msg(mgr->hal->user_ctx, "OTA: REJECTED - HV Active");
        }
        return ERR_OTA_HV_ACTIVE;
    }
    uint8_t target_bank = (mgr->boot.active_bank == 0U) ? 1U : 0U;
    uint8_t raw_hdr[OTA_HDR_SIZE];
    uint32_t p_crc = sst_crc32(payload, len);
    sst_put_u32_le(&raw_hdr[0], OTA_IMG_MAGIC);
    sst_put_u32_le(&raw_hdr[4], version);
    sst_put_u32_le(&raw_hdr[8], fault_sim_flags);
    sst_put_u32_le(&raw_hdr[12], (uint32_t)len);
    sst_put_u32_le(&raw_hdr[16], p_crc);
    sst_put_u32_le(&raw_hdr[20], sst_crc32(raw_hdr, 20U));

    if ((mgr->hal->flash_write == NULL) ||
        !mgr->hal->flash_write(mgr->hal->user_ctx, target_bank, 0U, raw_hdr, OTA_HDR_SIZE) ||
        !mgr->hal->flash_write(mgr->hal->user_ctx, target_bank, OTA_HDR_SIZE, payload, len)) {
        return ERR_OTA_IO;
    }

    ImgHdr_t verify;
    if (!read_img_hdr(mgr->hal, target_bank, &verify) ||
        (verify.payload_crc32 != p_crc) || (verify.payload_len != (uint32_t)len)) {
        return ERR_OTA_BAD_CRC;
    }
    uint32_t rb_crc = 0xFFFFFFFFU;
    uint32_t rem    = (uint32_t)len;
    uint32_t off    = OTA_HDR_SIZE;
    while (rem > 0U) {
        uint8_t  chunk[64];
        uint32_t n = (rem > sizeof(chunk)) ? (uint32_t)sizeof(chunk) : rem;
        if ((mgr->hal->flash_read == NULL) ||
            !mgr->hal->flash_read(mgr->hal->user_ctx, target_bank, off, chunk, n)) {
            return ERR_OTA_IO;
        }
        rb_crc = sst_crc32_update(rb_crc, chunk, n);
        off   += n;
        rem   -= n;
    }
    if ((rb_crc ^ 0xFFFFFFFFU) != p_crc) {
        return ERR_OTA_BAD_CRC;
    }

    uint8_t  opt_raw[OTA_OPT_SIZE];
    OptRaw_t opt;
    memset(&opt, 0, sizeof(opt));
    opt.magic           = OTA_OPT_MAGIC;
    opt.active_bank     = mgr->boot.active_bank;
    opt.pending_bank    = target_bank;
    opt.trial_boot_flag = 1U;
    opt.boot_attempts   = 0U;
    opt_encode(&opt, opt_raw);
    if ((mgr->hal->flash_write_opt == NULL) ||
        !mgr->hal->flash_write_opt(mgr->hal->user_ctx, opt_raw, OTA_OPT_SIZE)) {
        return ERR_OTA_IO;
    }
    if (mgr->hal->log_msg != NULL) {
        mgr->hal->log_msg(mgr->hal->user_ctx, "OTA: Staged -> Rebooting trial");
    }
    if (mgr->hal->request_reboot != NULL) {
        mgr->hal->request_reboot(mgr->hal->user_ctx, RESET_REASON_OTA_UPDATE);
    }
    return OTA_OK;
}

void ota_notify_healthy_windows(OtaMgr_t *mgr, uint32_t healthy_windows) {
    if (mgr != NULL) {
        ao_post(&mgr->ao, EV_OTA_HEALTHY_WINDOWS, healthy_windows, 0.0f);
        ao_process_all(&mgr->ao);
    }
}
