// File: firmware/common/can_proto.h
// Responsibility: FDCAN frame encoding/decoding API with CRC8 and 4-bit sequence counter.
// Contract: Encodes/decodes supervisor command and cell telemetry frames deterministically.
// Invariant: INVARIANT: Decoders reject DLC mismatch or CRC8 corruption before touching output.
#ifndef CAN_PROTO_H
#define CAN_PROTO_H

#include "sst_types.h"
#include <stdbool.h>
#include <stdint.h>

#define CAN_ID_SUP_CMD    0x100U
#define CAN_ID_CELL1_TLM  0x201U
#define CAN_ID_CELL2_TLM  0x202U

#define CAN_SUP_CMD_DLC   8U
#define CAN_CELL_TLM_DLC  11U

uint8_t can_encode_sup_cmd(const SstCellCmd_t *cmd, uint8_t fsm_state, uint8_t seq4,
                           uint8_t out[CAN_SUP_CMD_DLC]);
bool    can_decode_sup_cmd(const uint8_t in[CAN_SUP_CMD_DLC], SstCellCmd_t *cmd,
                           uint8_t *fsm_state, uint8_t *seq4);

uint8_t can_encode_cell_tlm(const SstCellTlm_t *tlm, uint8_t seq4,
                            uint8_t out[CAN_CELL_TLM_DLC]);
bool    can_decode_cell_tlm(const uint8_t in[CAN_CELL_TLM_DLC], SstCellTlm_t *tlm,
                            uint8_t *seq4);

bool    can_seq_valid(uint8_t prev_seq, uint8_t new_seq, bool initialized);

#endif /* CAN_PROTO_H */
