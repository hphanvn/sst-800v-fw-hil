// File: firmware/supervisor/comms_ao.c
// Responsibility: Implements supervisor FDCAN command TX, cell telemetry RX, and UART log ring.
// Contract: Validates CRC8/seq4 on cell frames and flags CAN timeout or Cell #2 offline.
// Invariant: INVARIANT: Fixed-size frame/UART rings overwrite oldest entries without heap use.
#include "comms_ao.h"
#include <string.h>

static void record_frame(CommsAo_t *c, uint32_t id, const uint8_t *data, uint8_t dlc,
                         uint8_t seq4, uint8_t crc8, bool valid) {
    SstCanFrame_t *f = &c->recent_frames[c->frame_head];
    memset(f, 0, sizeof(*f));
    f->id           = id;
    f->dlc          = dlc;
    f->seq4         = seq4;
    f->crc8         = crc8;
    f->valid        = valid ? 1U : 0U;
    f->timestamp_ms = c->now_ms;
    size_t n        = (dlc <= 16U) ? (size_t)dlc : 16U;
    memcpy(f->data, data, n);
    c->frame_head = (c->frame_head + 1U) % COMMS_CAN_HIST_CAP;
    c->frame_total++;
}

static void comms_dispatch(SstActiveObject_t *ao, const SstEvent_t *ev) {
    (void)ao;
    (void)ev;
}

void comms_ao_init(CommsAo_t *comms, const SstHalOps_t *hal) {
    memset(comms, 0, sizeof(*comms));
    comms->hal = hal;
    ao_init(&comms->ao, "comms_ao", comms_dispatch, comms);
}

void comms_ao_on_can_rx(CommsAo_t *comms, uint32_t id, const uint8_t *data, uint8_t dlc) {
    if ((comms == NULL) || (data == NULL) || (dlc != CAN_CELL_TLM_DLC)) {
        return;
    }
    SstCellTlm_t tlm;
    uint8_t      seq4 = 0U;
    bool         ok   = can_decode_cell_tlm(data, &tlm, &seq4);
    record_frame(comms, id, data, dlc, seq4, data[10], ok);
    if (!ok) {
        return;
    }
    uint8_t idx;
    if (id == CAN_ID_CELL1_TLM) {
        idx = 0U;
    } else if (id == CAN_ID_CELL2_TLM) {
        idx = 1U;
    } else {
        return;
    }
    if (!can_seq_valid(comms->cell_seq4[idx], seq4, comms->cell_seen[idx])) {
        return;
    }
    comms->cell_seen[idx]  = true;
    comms->cell_seq4[idx]  = seq4;
    comms->cell_rx_ms[idx] = comms->now_ms;
    comms->cell_tlm[idx]   = tlm;
}

void comms_ao_tick_1ms(CommsAo_t *comms, const SstCellCmd_t *cmd, uint8_t fsm_state) {
    if ((comms == NULL) || (cmd == NULL)) {
        return;
    }
    comms->now_ms++;

    uint8_t tx_buf[CAN_SUP_CMD_DLC];
    uint8_t seq = comms->tx_seq4 & 0x0FU;
    comms->tx_seq4 = (uint8_t)((comms->tx_seq4 + 1U) & 0x0FU);
    (void)can_encode_sup_cmd(cmd, fsm_state, seq, tx_buf);
    record_frame(comms, CAN_ID_SUP_CMD, tx_buf, CAN_SUP_CMD_DLC, seq, tx_buf[7], true);

    if ((comms->hal != NULL) && (comms->hal->can_send != NULL)) {
        (void)comms->hal->can_send(comms->hal->user_ctx, CAN_ID_SUP_CMD, tx_buf, CAN_SUP_CMD_DLC);
    }

    if (comms->now_ms > 10U) {
        bool c1_to = !comms->cell_seen[0] || ((comms->now_ms - comms->cell_rx_ms[0]) > 10U);
        bool c2_to = !comms->cell_seen[1] || ((comms->now_ms - comms->cell_rx_ms[1]) > 10U);
        if (c1_to) {
            comms->can_timeout_fault = true;
        } else if (c2_to) {
            comms->cell2_offline_fault = true;
        }
    }
}

void comms_ao_log(CommsAo_t *comms, const char *msg) {
    if ((comms == NULL) || (msg == NULL)) {
        return;
    }
    char *dst = comms->uart_ring[comms->uart_head];
    size_t i  = 0U;
    while ((i < (COMMS_UART_LEN - 1U)) && (msg[i] != '\0')) {
        dst[i] = msg[i];
        i++;
    }
    dst[i]           = '\0';
    comms->uart_head = (comms->uart_head + 1U) % COMMS_UART_CAP;
    comms->uart_total++;
}

void comms_ao_clear_faults(CommsAo_t *comms) {
    if (comms != NULL) {
        comms->can_timeout_fault   = false;
        comms->cell2_offline_fault = false;
        comms->cell_rx_ms[0]       = comms->now_ms;
        comms->cell_rx_ms[1]       = comms->now_ms;
    }
}
