#ifndef POWER_CELL_NODE_H
#define POWER_CELL_NODE_H

#include "can_proto.h"
#include "control_loop.h"
#include "double_buf.h"
#include "spsc_ring.h"
#include "sst_types.h"
#include <stdbool.h>
#include <stdint.h>

#define CELL_TLM_RING_CAP 32U

typedef struct {
    uint8_t       cell_id;
    DoubleBuf_t   cmd_dbuf;
    SpscRing_t    tlm_ring;
    SstCellTlm_t  tlm_storage[CELL_TLM_RING_CAP];
    ControlLoop_t ctrl;
    float         cmp_shadow_d;
    float         cmp_active_d;
    bool          pwm_shadow_en;
    bool          pwm_active_en;
    uint32_t      cell_faults;
    uint32_t      isr_ticks;
    uint32_t      can_rx_isr_tick;
    bool          can_rx_seen;
    uint8_t       can_rx_seq4;
    uint8_t       can_tx_seq4;
    float         last_wcet_us;
    float         peak_wcet_us;
} PowerCellNode_t;

void power_cell_init(PowerCellNode_t *cell, uint8_t cell_id);
void power_cell_on_can_rx(PowerCellNode_t *cell, const uint8_t *data, uint8_t dlc);
void power_cell_hrtim_preload_latch(PowerCellNode_t *cell);
void power_cell_isr_50khz(PowerCellNode_t *cell, float v_dc_in, float v_bus,
                          float i_cell, float tj_c);
void power_cell_bkin_isr(PowerCellNode_t *cell, uint32_t fault_bit);

#endif /* POWER_CELL_NODE_H */
