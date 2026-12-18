// File: firmware/supervisor/blackbox.c
// Responsibility: Implements pre/post-trigger fault blackbox capture and CRC32 serialization.
// Contract: Buffers 500 pre-trigger + 100 post-trigger cycles and dumps via HAL on freeze.
// Invariant: INVARIANT: Dump trailer always holds IEEE 802.3 CRC32 over preceding bytes.
#include "blackbox.h"
#include <string.h>

static void serialize_record(const SstBlackboxRecord_t *r, uint8_t *dst) {
    sst_put_u64_le(&dst[0], r->timestamp_ns);
    sst_put_f32_le(&dst[8], r->v_dc_in);
    sst_put_f32_le(&dst[12], r->v_bus);
    sst_put_f32_le(&dst[16], r->i_cell1);
    sst_put_f32_le(&dst[20], r->i_cell2);
    sst_put_f32_le(&dst[24], r->i_load);
    sst_put_f32_le(&dst[28], r->phase_d1);
    sst_put_f32_le(&dst[32], r->phase_d2);
    sst_put_f32_le(&dst[36], r->tj_c);
    sst_put_u32_le(&dst[40], r->fsm_state);
    sst_put_u32_le(&dst[44], r->fault_flags);
}

static void bb_dispatch(SstActiveObject_t *ao, const SstEvent_t *ev) {
    Blackbox_t *bb = (Blackbox_t *)ao->owner;
    if (ev->sig != EV_BB_FREEZE) {
        return;
    }
    memset(bb->dump_buf, 0, BB_HEADER_SIZE);
    sst_put_u32_le(&bb->dump_buf[0], BB_MAGIC);
    sst_put_u32_le(&bb->dump_buf[4], 1U); /* version */
    sst_put_u32_le(&bb->dump_buf[8], BB_TOTAL_SAMPLES);
    sst_put_u32_le(&bb->dump_buf[12], BB_PRE_SAMPLES);
    sst_put_u32_le(&bb->dump_buf[16], bb->trigger_faults);
    sst_put_u32_le(&bb->dump_buf[20], bb->bkin_latency_ns);
    sst_put_u64_le(&bb->dump_buf[24], bb->capture[BB_PRE_SAMPLES].timestamp_ns);

    for (uint32_t i = 0U; i < BB_TOTAL_SAMPLES; ++i) {
        serialize_record(&bb->capture[i],
                         &bb->dump_buf[BB_HEADER_SIZE + (i * BB_RECORD_SIZE)]);
    }
    uint32_t crc = sst_crc32(bb->dump_buf, BB_DUMP_SIZE - 4U);
    sst_put_u32_le(&bb->dump_buf[BB_DUMP_SIZE - 4U], crc);

    bb->ready = true;
    bb->dump_seq++;
    if ((bb->hal != NULL) && (bb->hal->dump_blackbox != NULL)) {
        (void)bb->hal->dump_blackbox(bb->hal->user_ctx, bb->dump_buf, BB_DUMP_SIZE);
    }
    if ((bb->hal != NULL) && (bb->hal->log_msg != NULL)) {
        bb->hal->log_msg(bb->hal->user_ctx, "BLACKBOX: 600-cycle dump frozen");
    }
}

void blackbox_init(Blackbox_t *bb, const SstHalOps_t *hal) {
    memset(bb, 0, sizeof(*bb));
    bb->hal   = hal;
    bb->state = BB_ARMED;
    ao_init(&bb->ao, "blackbox_ao", bb_dispatch, bb);
}

void blackbox_record_sample(Blackbox_t *bb, const SstBlackboxRecord_t *rec) {
    if ((bb == NULL) || (rec == NULL)) {
        return;
    }
    if (bb->state == BB_ARMED) {
        bb->pre_ring[bb->pre_head] = *rec;
        bb->pre_head               = (bb->pre_head + 1U) % BB_PRE_SAMPLES;
        if (bb->pre_count < BB_PRE_SAMPLES) {
            bb->pre_count++;
        }
    } else if (bb->state == BB_POST_TRIGGER) {
        if (bb->post_count < BB_POST_SAMPLES) {
            bb->capture[BB_PRE_SAMPLES + bb->post_count] = *rec;
            bb->post_count++;
        }
        if (bb->post_count >= BB_POST_SAMPLES) {
            bb->state = BB_FROZEN;
            ao_post(&bb->ao, EV_BB_FREEZE, 0U, 0.0f);
            ao_process_all(&bb->ao);
        }
    }
}

void blackbox_trigger_fault(Blackbox_t *bb, const SstBlackboxRecord_t *rec,
                            uint32_t fault_flags, uint32_t bkin_latency_ns) {
    if ((bb == NULL) || (rec == NULL) || (bb->state != BB_ARMED)) {
        return;
    }
    memset(bb->capture, 0, sizeof(bb->capture));
    uint32_t start = (bb->pre_count < BB_PRE_SAMPLES)
                         ? (BB_PRE_SAMPLES - bb->pre_count)
                         : 0U;
    uint32_t ring_idx = (bb->pre_count < BB_PRE_SAMPLES) ? 0U : bb->pre_head;
    for (uint32_t i = 0U; i < bb->pre_count; ++i) {
        bb->capture[start + i] = bb->pre_ring[(ring_idx + i) % BB_PRE_SAMPLES];
    }
    bb->capture[BB_PRE_SAMPLES] = *rec;
    bb->post_count              = 1U;
    bb->trigger_faults          = fault_flags;
    bb->bkin_latency_ns         = bkin_latency_ns;
    bb->state                   = BB_POST_TRIGGER;
}

void blackbox_rearm(Blackbox_t *bb) {
    if (bb != NULL) {
        bb->state      = BB_ARMED;
        bb->pre_head   = 0U;
        bb->pre_count  = 0U;
        bb->post_count = 0U;
    }
}
