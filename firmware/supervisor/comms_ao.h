// File: firmware/supervisor/comms_ao.h
// Responsibility: Supervisor FDCAN command/telemetry and UART log Active Object API.
// Contract: Validates cell telemetry CRC8+seq4, detects CAN timeouts, and logs events.
// Invariant: INVARIANT: Bounded ring buffers only; zero dynamic allocation.
#ifndef COMMS_AO_H
#define COMMS_AO_H

#include "firmware/common/public_api.h"
#include <stdbool.h>
#include <stdint.h>

#define COMMS_CAN_HIST_CAP 8U
#define COMMS_UART_CAP     16U
#define COMMS_UART_LEN     96U

typedef enum {
    EV_COMMS_TICK_1MS = 1,
    EV_COMMS_CAN_RX
} SstCommsSig_t;

typedef struct {
    SstActiveObject_t  ao;
    uint32_t           now_ms;
    uint8_t            tx_seq4;
    uint32_t           cell_rx_ms[2];
    bool               cell_seen[2];
    uint8_t            cell_seq4[2];
    SstCellTlm_t       cell_tlm[2];
    bool               can_timeout_fault;
    bool               cell2_offline_fault;
    SstCanFrame_t      recent_frames[COMMS_CAN_HIST_CAP];
    uint32_t           frame_head;
    uint32_t           frame_total;
    char               uart_ring[COMMS_UART_CAP][COMMS_UART_LEN];
    uint32_t           uart_head;
    uint32_t           uart_total;
    const SstHalOps_t *hal;
} CommsAo_t;

void comms_ao_init(CommsAo_t *comms, const SstHalOps_t *hal);
void comms_ao_on_can_rx(CommsAo_t *comms, uint32_t id, const uint8_t *data, uint8_t dlc);
void comms_ao_tick_1ms(CommsAo_t *comms, const SstCellCmd_t *cmd, uint8_t fsm_state);
void comms_ao_log(CommsAo_t *comms, const char *msg);
void comms_ao_clear_faults(CommsAo_t *comms);

#endif /* COMMS_AO_H */
