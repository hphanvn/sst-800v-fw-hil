// File: firmware/common/hal_interface.h
// Responsibility: Hardware Abstraction Layer (HAL) vtable decoupling portable firmware from I/O.
// Contract: Defines SstHalOps_t callbacks for contactors, PWM, CAN, flash, reboot, and time.
// Invariant: INVARIANT: Pure core never calls hardware registers directly; all I/O goes via HAL.
#ifndef HAL_INTERFACE_H
#define HAL_INTERFACE_H

#include "sst_types.h"
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct {
    void    *user_ctx;
    void   (*set_contactors)(void *ctx, bool precharge_closed, bool main_closed);
    void   (*set_pwm_enable)(void *ctx, uint8_t cell_id, bool enable);
    bool   (*can_send)(void *ctx, uint32_t id, const uint8_t *data, uint8_t dlc);
    bool   (*flash_read)(void *ctx, uint8_t bank, uint32_t offset, uint8_t *buf, size_t len);
    bool   (*flash_write)(void *ctx, uint8_t bank, uint32_t offset, const uint8_t *buf, size_t len);
    bool   (*flash_read_opt)(void *ctx, uint8_t *buf, size_t len);
    bool   (*flash_write_opt)(void *ctx, const uint8_t *buf, size_t len);
    void   (*request_reboot)(void *ctx, SstResetReason_t reason);
    bool   (*dump_blackbox)(void *ctx, const uint8_t *data, size_t len);
    void   (*log_msg)(void *ctx, const char *msg);
    uint64_t (*get_time_ns)(void *ctx);
    bool   (*get_interlock_closed)(void *ctx);
    bool   (*get_active_bank_crc_ok)(void *ctx);
} SstHalOps_t;

#endif /* HAL_INTERFACE_H */
