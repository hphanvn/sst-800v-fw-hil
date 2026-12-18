// File: firmware/common/public_api.h
// Responsibility: Single Front Door for the portable firmware common container.
// Contract: Exposes shared types, HAL interface, OS adapter, atomics, CRC, CAN proto, and lock-free primitives.
// Invariant: INVARIANT: Zero OS, zero heap, and zero hardware-specific headers.
#ifndef COMMON_PUBLIC_API_H
#define COMMON_PUBLIC_API_H

#include "can_proto.h"
#include "crc.h"
#include "double_buf.h"
#include "fw_atomic.h"
#include "hal_interface.h"
#include "mem_pool.h"
#include "os_adapter.h"
#include "spsc_ring.h"
#include "sst_types.h"

#endif /* COMMON_PUBLIC_API_H */
