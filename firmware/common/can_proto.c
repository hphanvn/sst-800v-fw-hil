// File: firmware/common/can_proto.c
// Responsibility: Implements FDCAN frame packing/unpacking with CRC8 and seq4 validation.
// Contract: Serializes SstCellCmd_t (8 B) and SstCellTlm_t (12 B) with little-endian encoding.
// Invariant: INVARIANT: Every frame carries CRC8 over payload bytes and 4-bit sequence nibble.
#include "can_proto.h"
#include "crc.h"

uint8_t can_encode_sup_cmd(const SstCellCmd_t *cmd, uint8_t fsm_state, uint8_t seq4,
                           uint8_t out[CAN_SUP_CMD_DLC]) {
    if ((cmd == NULL) || (out == NULL)) {
        return 0U;
    }
    int32_t v_dec = (int32_t)(fw_clampf(cmd->v_bus_ref, 0.0f, 1500.0f) * 10.0f + 0.5f);
    int32_t i_dec = (int32_t)(fw_clampf(cmd->i_cell_limit, 0.0f, 1500.0f) * 10.0f + 0.5f);
    uint8_t flags = (uint8_t)(((cmd->enable_pwm != 0U) ? 1U : 0U) |
                              ((cmd->interleave_en != 0U) ? 2U : 0U) |
                              ((cmd->damping_mode != 0U) ? 4U : 0U) |
                              ((cmd->clear_fault != 0U) ? 8U : 0U));
    sst_put_u16_le(&out[0], (uint16_t)v_dec);
    sst_put_u16_le(&out[2], (uint16_t)i_dec);
    out[4] = flags;
    out[5] = fsm_state;
    out[6] = (uint8_t)(seq4 & 0x0FU);
    out[7] = sst_crc8(&out[0], 7U);
    return CAN_SUP_CMD_DLC;
}

bool can_decode_sup_cmd(const uint8_t in[CAN_SUP_CMD_DLC], SstCellCmd_t *cmd,
                        uint8_t *fsm_state, uint8_t *seq4) {
    if ((in == NULL) || (cmd == NULL)) {
        return false;
    }
    if (sst_crc8(&in[0], 7U) != in[7]) {
        return false;
    }
    cmd->v_bus_ref     = (float)sst_get_u16_le(&in[0]) * 0.1f;
    cmd->i_cell_limit  = (float)sst_get_u16_le(&in[2]) * 0.1f;
    cmd->enable_pwm    = (uint8_t)((in[4] & 1U) != 0U ? 1U : 0U);
    cmd->interleave_en = (uint8_t)((in[4] & 2U) != 0U ? 1U : 0U);
    cmd->damping_mode  = (uint8_t)((in[4] & 4U) != 0U ? 1U : 0U);
    cmd->clear_fault   = (uint8_t)((in[4] & 8U) != 0U ? 1U : 0U);
    cmd->seq           = (uint32_t)(in[6] & 0x0FU);
    if (fsm_state != NULL) {
        *fsm_state = in[5];
    }
    if (seq4 != NULL) {
        *seq4 = (uint8_t)(in[6] & 0x0FU);
    }
    return true;
}

uint8_t can_encode_cell_tlm(const SstCellTlm_t *tlm, uint8_t seq4,
                            uint8_t out[CAN_CELL_TLM_DLC]) {
    if ((tlm == NULL) || (out == NULL)) {
        return 0U;
    }
    uint16_t v_dec = (uint16_t)fw_clampf(tlm->v_bus * 10.0f + 0.5f, 0.0f, 65535.0f);
    int16_t  i_dec = (int16_t)fw_clampf(tlm->i_cell * 10.0f, -32767.0f, 32767.0f);
    uint16_t d_dec = (uint16_t)fw_clampf(tlm->phase_d * 10000.0f + 0.5f, 0.0f, 10000.0f);
    int16_t  t_dec = (int16_t)fw_clampf(tlm->tj_c * 10.0f, -400.0f, 3000.0f);

    sst_put_u16_le(&out[0], v_dec);
    sst_put_u16_le(&out[2], (uint16_t)i_dec);
    sst_put_u16_le(&out[4], d_dec);
    sst_put_u16_le(&out[6], (uint16_t)t_dec);
    out[8]  = (uint8_t)(tlm->cell_faults & 0xFFU);
    out[9]  = (uint8_t)(((tlm->cell_id & 0x03U) << 4U) | (seq4 & 0x0FU));
    out[10] = sst_crc8(&out[0], 10U);
    return CAN_CELL_TLM_DLC;
}

bool can_decode_cell_tlm(const uint8_t in[CAN_CELL_TLM_DLC], SstCellTlm_t *tlm,
                         uint8_t *seq4) {
    if ((in == NULL) || (tlm == NULL)) {
        return false;
    }
    if (sst_crc8(&in[0], 10U) != in[10]) {
        return false;
    }
    tlm->v_bus       = (float)sst_get_u16_le(&in[0]) * 0.1f;
    tlm->i_cell      = (float)(int16_t)sst_get_u16_le(&in[2]) * 0.1f;
    tlm->phase_d     = (float)sst_get_u16_le(&in[4]) * 0.0001f;
    tlm->tj_c        = (float)(int16_t)sst_get_u16_le(&in[6]) * 0.1f;
    tlm->cell_faults = (uint32_t)in[8];
    tlm->cell_id     = (uint8_t)((in[9] >> 4U) & 0x03U);
    tlm->wcet_us     = 0.0f;
    if (seq4 != NULL) {
        *seq4 = (uint8_t)(in[9] & 0x0FU);
    }
    return true;
}

bool can_seq_valid(uint8_t prev_seq, uint8_t new_seq, bool initialized) {
    if (!initialized) {
        return true;
    }
    return ((uint8_t)(new_seq - prev_seq) & 0x0FU) != 0U;
}
