// File: tests/unit/test_unit_main.c
// Responsibility: Host C11 unit test suite for common, supervisor, and power_cell front doors.
// Contract: Tests CRC vectors, lock-free IPC, safety_clamp, CAN proto, FSM, SSO, WWDG, blackbox, OTA.
// Invariant: INVARIANT: Imports only container public_api.h front doors; runs under ASan+UBSan.
#include "firmware/common/public_api.h"
#include "firmware/power_cell/public_api.h"
#include "firmware/supervisor/public_api.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

static int g_failures = 0;

#define ASSERT_TRUE(cond)                                                     \
    do {                                                                      \
        if (!(cond)) {                                                        \
            fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond);   \
            g_failures++;                                                     \
        }                                                                     \
    } while (0)

static void test_crc_vectors(void) {
    const uint8_t msg[9] = {'1','2','3','4','5','6','7','8','9'};
    ASSERT_TRUE(sst_crc32(msg, 9U) == 0xCBF43926U);
    ASSERT_TRUE(sst_crc8(msg, 9U) == 0xF4U);
}

static void test_spsc_wraparound(void) {
    SpscRing_t ring;
    uint32_t   buf[4];
    ASSERT_TRUE(spsc_init(&ring, buf, 4U, sizeof(uint32_t)));
    ASSERT_TRUE(spsc_is_empty(&ring));

    for (uint32_t i = 10U; i < 14U; ++i) {
        ASSERT_TRUE(spsc_push(&ring, &i));
    }
    ASSERT_TRUE(spsc_is_full(&ring));
    uint32_t extra = 99U;
    ASSERT_TRUE(!spsc_push(&ring, &extra));

    for (uint32_t i = 10U; i < 14U; ++i) {
        uint32_t out = 0U;
        ASSERT_TRUE(spsc_pop(&ring, &out));
        ASSERT_TRUE(out == i);
    }
    ASSERT_TRUE(spsc_is_empty(&ring));

    /* Wraparound */
    for (uint32_t i = 0U; i < 12U; ++i) {
        uint32_t v = i + 100U;
        uint32_t out = 0U;
        ASSERT_TRUE(spsc_push(&ring, &v));
        ASSERT_TRUE(spsc_pop(&ring, &out));
        ASSERT_TRUE(out == v);
    }
}

static void test_double_buf(void) {
    DoubleBuf_t  db;
    SstCellCmd_t c1 = {800.0f, 500.0f, 1U, 1U, 0U, 0U, 7U};
    SstCellCmd_t out;
    double_buf_init(&db, NULL);
    double_buf_write(&db, &c1);
    double_buf_read(&db, &out);
    ASSERT_TRUE(out.v_bus_ref == 800.0f);
    ASSERT_TRUE(out.seq == 7U);
}

static void test_mem_pool(void) {
    MemPool_t pool;
    uint8_t   buf[4U * 32U];
    void     *ptrs[4];
    ASSERT_TRUE(mem_pool_init(&pool, buf, 32U, 4U));
    ASSERT_TRUE(mem_pool_available(&pool) == 4U);

    for (int i = 0; i < 4; ++i) {
        ptrs[i] = mem_pool_alloc(&pool);
        ASSERT_TRUE(ptrs[i] != NULL);
    }
    ASSERT_TRUE(mem_pool_alloc(&pool) == NULL);
    ASSERT_TRUE(mem_pool_free(&pool, ptrs[2]));
    ASSERT_TRUE(!mem_pool_free(&pool, (uint8_t *)ptrs[0] + 1U)); /* unaligned */
    ASSERT_TRUE(mem_pool_available(&pool) == 1U);
    void *reuse = mem_pool_alloc(&pool);
    ASSERT_TRUE(reuse == ptrs[2]);
}

static float make_f32(uint32_t bits) {
    union { uint32_t u; float f; } v;
    v.u = bits;
    return v.f;
}

static void test_safety_clamp(void) {
    const struct { uint32_t bits; bool use_bits; float val; bool ok; float out; } cases[] = {
        {0U, false, 0.25f, true, 0.25f},   {0U, false, -0.05f, false, 0.0f},
        {0U, false, 0.60f, false, 0.45f},  {0x7FC00000U, true, 0.0f, false, 0.0f},
        {0x7F800000U, true, 0.0f, false, 0.0f}, {0xFF800000U, true, 0.0f, false, 0.0f},
    };
    for (size_t i = 0U; i < (sizeof(cases) / sizeof(cases[0])); ++i) {
        float out = 1.0f;
        float d_in = cases[i].use_bits ? make_f32(cases[i].bits) : cases[i].val;
        ASSERT_TRUE((safety_clamp_phase(d_in, &out) == cases[i].ok) && (out == cases[i].out));
    }
}

static void test_can_proto(void) {
    const struct { float v_ref; float i_lim; SstFsmState_t st; uint8_t seq; } cases[] = {
        {800.0f, 625.0f, ST_ACTIVE, 5U}, {0.0f, 0.0f, ST_STANDBY, 0U}, {800.0f, 437.5f, ST_DERATING, 15U},
    };
    for (size_t i = 0U; i < (sizeof(cases) / sizeof(cases[0])); ++i) {
        SstCellCmd_t cmd_in = {cases[i].v_ref, cases[i].i_lim, 1U, 1U, 0U, 0U, cases[i].seq};
        SstCellCmd_t cmd_out;
        uint8_t      buf[CAN_SUP_CMD_DLC];
        uint8_t      st = 0U, seq = 0U;
        ASSERT_TRUE(can_encode_sup_cmd(&cmd_in, cases[i].st, cases[i].seq, buf) == CAN_SUP_CMD_DLC);
        ASSERT_TRUE(can_decode_sup_cmd(buf, &cmd_out, &st, &seq));
        ASSERT_TRUE((st == (uint8_t)cases[i].st) && (seq == cases[i].seq));
        ASSERT_TRUE((fabsf(cmd_out.v_bus_ref - cases[i].v_ref) < 0.2f) && (fabsf(cmd_out.i_cell_limit - cases[i].i_lim) < 0.5f));
        buf[7] ^= 0xFFU; /* corrupt CRC */
        ASSERT_TRUE(!can_decode_sup_cmd(buf, &cmd_out, &st, &seq));
    }
}

static void test_fsm_guards(void) {
    HvFsm_t        fsm;
    SstFsmInputs_t in;
    memset(&in, 0, sizeof(in));
    in.interlock_closed = true;
    in.flash_crc_ok     = true;
    hv_fsm_init(&fsm, NULL);
    for (int i = 0; i < 8; ++i) {
        hv_fsm_step_1ms(&fsm, &in);
    }
    ASSERT_TRUE(fsm.state == ST_STANDBY);
    /* Illegal signals in standby stay in ST_STANDBY */
    const SstFsmSig_t ignored[] = {EV_CLEAR_FAULT, EV_CMD_STOP};
    for (size_t i = 0U; i < (sizeof(ignored) / sizeof(ignored[0])); ++i) {
        hv_fsm_post_cmd(&fsm, ignored[i]);
        ASSERT_TRUE(fsm.state == ST_STANDBY);
    }
    /* Start -> Precharge -> Timeout after 3000 ms */
    hv_fsm_post_cmd(&fsm, EV_CMD_START);
    ASSERT_TRUE(fsm.state == ST_PRECHARGE);
    for (int i = 0; i < 3005; ++i) {
        hv_fsm_step_1ms(&fsm, &in);
    }
    ASSERT_TRUE(fsm.state == ST_FAULT_LATCHED);
    ASSERT_TRUE((fsm.latched_faults & FAULT_PRECHARGE_TIMEOUT) != 0U);
}

static void test_sso_and_wdg(void) {
    SsoMonitor_t sso;
    sso_monitor_init(&sso);
    /* Step from 1200 -> 840 must not trip SSO */
    for (int i = 0; i < 500; ++i) {
        sso_monitor_sample_1khz(&sso, (i < 100) ? 1200.0f : 840.0f);
    }
    ASSERT_TRUE(!sso.warn_active);

    /* 22 Hz 60 Vpp ripple must trigger warning after >200 ms */
    for (int i = 0; i < 500; ++i) {
        float v = 1200.0f + 30.0f * sinf(2.0f * 3.14159265f * 22.0f * ((float)i / 1000.0f));
        sso_monitor_sample_1khz(&sso, v);
    }
    ASSERT_TRUE(sso.warn_active);

    HealthWdg_t wdg;
    health_wdg_init(&wdg);
    ASSERT_TRUE(health_wdg_manual_kick(&wdg) == WWDG_STATUS_EARLY_VIOLATION);
    health_wdg_init(&wdg);
    for (int i = 0; i < 10; ++i) {
        health_wdg_checkin(&wdg, BIT_ISR_50KHZ | BIT_FSM_AO | BIT_COMMS_AO);
        SstWwdgStatus_t st = health_wdg_tick_1ms(&wdg);
        if (i == 9) {
            ASSERT_TRUE(st == WWDG_STATUS_REFRESHED);
        }
    }
    /* Missing FSM bit -> expires after 12 ms */
    for (int i = 0; i < 13; ++i) {
        health_wdg_checkin(&wdg, BIT_ISR_50KHZ | BIT_COMMS_AO);
        (void)health_wdg_tick_1ms(&wdg);
    }
    ASSERT_TRUE(wdg.expired);
}

typedef struct {
    uint8_t banks[2][OTA_BANK_MAX_SIZE];
    uint8_t opt[OTA_OPT_SIZE];
    bool    rebooted;
} MockFlash_t;

static bool mock_flash_read(void *ctx, uint8_t bank, uint32_t off, uint8_t *buf, size_t len) {
    MockFlash_t *m = (MockFlash_t *)ctx;
    if ((off > OTA_BANK_MAX_SIZE) || (len > (size_t)(OTA_BANK_MAX_SIZE - off))) {
        return false;
    }
    memcpy(buf, &m->banks[bank & 1U][off], len);
    return true;
}

static bool mock_flash_write(void *ctx, uint8_t bank, uint32_t off, const uint8_t *buf, size_t len) {
    MockFlash_t *m = (MockFlash_t *)ctx;
    if ((off > OTA_BANK_MAX_SIZE) || (len > (size_t)(OTA_BANK_MAX_SIZE - off))) {
        return false;
    }
    memcpy(&m->banks[bank & 1U][off], buf, len);
    return true;
}

static bool mock_opt_read(void *ctx, uint8_t *buf, size_t len) {
    MockFlash_t *m = (MockFlash_t *)ctx;
    memcpy(buf, m->opt, len);
    return true;
}

static bool mock_opt_write(void *ctx, const uint8_t *buf, size_t len) {
    MockFlash_t *m = (MockFlash_t *)ctx;
    memcpy(m->opt, buf, len);
    return true;
}

static void mock_reboot(void *ctx, SstResetReason_t r) {
    (void)r;
    ((MockFlash_t *)ctx)->rebooted = true;
}

static void test_blackbox_and_ota_bounds(void) {
    static Blackbox_t bb;
    blackbox_init(&bb, NULL);
    SstBlackboxRecord_t rec;
    memset(&rec, 0, sizeof(rec));
    rec.v_bus = 800.0f;
    for (uint32_t i = 0U; i < 10U; ++i) {
        rec.timestamp_ns = (uint64_t)i * 20000ULL;
        blackbox_record_sample(&bb, &rec);
    }
    blackbox_trigger_fault(&bb, &rec, FAULT_BKIN_OCP, 250U);
    for (uint32_t i = 0U; i < BB_POST_SAMPLES; ++i) {
        blackbox_record_sample(&bb, &rec);
    }
    ASSERT_TRUE(bb.ready);
    uint32_t stored = sst_get_u32_le(&bb.dump_buf[BB_DUMP_SIZE - 4U]);
    ASSERT_TRUE(stored == sst_crc32(bb.dump_buf, BB_DUMP_SIZE - 4U));

    MockFlash_t mf;
    memset(&mf, 0xFF, sizeof(mf));
    SstHalOps_t hal;
    memset(&hal, 0, sizeof(hal));
    hal.user_ctx        = &mf;
    hal.flash_read      = mock_flash_read;
    hal.flash_write     = mock_flash_write;
    hal.flash_read_opt  = mock_opt_read;
    hal.flash_write_opt = mock_opt_write;
    hal.request_reboot  = mock_reboot;

    SstBootInfo_t boot;
    ota_bootloader_select(&hal, RESET_REASON_POR, &boot);
    OtaMgr_t mgr;
    ota_mgr_init(&mgr, &hal, &boot);
    const uint8_t img[16] = "TEST_OTA_PAYLOAD";
    ASSERT_TRUE(ota_stage_and_activate(&mgr, ST_ACTIVE, 0x20000U, 0U, img, 16U) == ERR_OTA_HV_ACTIVE);
    ASSERT_TRUE(ota_stage_and_activate(&mgr, ST_STANDBY, 0x20000U, 0U, img, SIZE_MAX) == ERR_OTA_INVALID_ARG);
    ASSERT_TRUE(ota_stage_and_activate(&mgr, ST_STANDBY, 0x20000U, 0U, img, 16U) == OTA_OK);
    ASSERT_TRUE(mf.rebooted);
}

int main(void) {
    test_crc_vectors();
    test_spsc_wraparound();
    test_double_buf();
    test_mem_pool();
    test_safety_clamp();
    test_can_proto();
    test_fsm_guards();
    test_sso_and_wdg();
    test_blackbox_and_ota_bounds();

    if (g_failures == 0) {
        printf("ALL UNIT TESTS PASSED\n");
        return 0;
    }
    printf("UNIT TESTS FAILED: %d\n", g_failures);
    return 1;
}
