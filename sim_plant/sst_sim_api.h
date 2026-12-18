// File: sim_plant/sst_sim_api.h
// Responsibility: Public C ABI for the MV-SST-800V 250 ns SIL digital twin shared library.
// Contract: Exports opaque SstSimHandle_t lifecycle, stepping, fault injection, and telemetry getters.
// Invariant: INVARIANT: Struct layouts match bench_ui/sim_abi.py ctypes definitions byte-for-byte.
#ifndef SST_SIM_API_H
#define SST_SIM_API_H

#include <stdint.h>

#if defined(_WIN32) || defined(__CYGWIN__)
#  if defined(SST_SIM_EXPORTS)
#    define SST_API __declspec(dllexport)
#  else
#    define SST_API __declspec(dllimport)
#  endif
#else
#  define SST_API __attribute__((visibility("default")))
#endif

#ifdef __cplusplus
extern "C" {
#endif

typedef struct SstSimContext SstSimHandle_t;

typedef struct {
    uint64_t sim_time_ns;
    float    v_dc_in;
    float    v_bus;
    float    v_bus_ref;
    float    i_cell1;
    float    i_cell2;
    float    i_load;
    float    i_grid;
    float    peak_inrush_a;
    float    phase_d1;
    float    phase_d2;
    float    tj_c;
    float    fan_speed_pct;
    float    wcet_us;
    float    sso_vpp;
    float    p_out_kw;
    float    i_cell_limit;
    uint32_t fsm_state;
    uint32_t fault_flags;
    uint32_t warn_flags;
    uint32_t active_bank;
    uint32_t running_version;
    uint32_t reset_reason;
    uint32_t trial_boot_flag;
    uint32_t wwdg_mask;
    uint32_t wwdg_healthy_windows;
    uint32_t wwdg_resets;
    uint32_t reboot_count;
    uint32_t bkin_trip_latency_ns;
    uint32_t leb_masked_spikes;
    uint32_t blackbox_seq;
    uint8_t  precharge_closed;
    uint8_t  main_closed;
    uint8_t  pwm1_en;
    uint8_t  pwm2_en;
    uint8_t  interleave_en;
    uint8_t  blackbox_ready;
    uint8_t  damping_mode;
    uint8_t  pad0;
} SstTelemetry_t;

typedef struct {
    uint32_t id;
    uint32_t timestamp_ms;
    uint8_t  dlc;
    uint8_t  seq4;
    uint8_t  crc8;
    uint8_t  valid;
    uint8_t  data[16];
} SstCanLogEntry_t;

SST_API SstSimHandle_t *sst_sim_create(const char *work_dir);
SST_API void            sst_sim_destroy(SstSimHandle_t *ctx);
SST_API void            sst_sim_step_us(SstSimHandle_t *ctx, uint64_t duration_us);
SST_API void            sst_sim_step_ms(SstSimHandle_t *ctx, uint32_t duration_ms);

SST_API void sst_sim_cmd_start(SstSimHandle_t *ctx);
SST_API void sst_sim_cmd_stop(SstSimHandle_t *ctx);
SST_API void sst_sim_cmd_clear_fault(SstSimHandle_t *ctx);
SST_API void sst_sim_cmd_estop(SstSimHandle_t *ctx, uint8_t active);

SST_API void sst_sim_set_load_kw(SstSimHandle_t *ctx, float kw, float ramp_us);
SST_API void sst_sim_set_grid_sag(SstSimHandle_t *ctx, float sag_frac);
SST_API void sst_sim_set_sso(SstSimHandle_t *ctx, float amp_vpp, float freq_hz);
SST_API void sst_sim_set_fan_speed(SstSimHandle_t *ctx, float pct);
SST_API void sst_sim_set_thermal_time_scale(SstSimHandle_t *ctx, float scale);

SST_API void sst_sim_inject_kill_cell2(SstSimHandle_t *ctx, uint8_t kill);
SST_API void sst_sim_inject_bus_short(SstSimHandle_t *ctx, uint8_t active);
SST_API void sst_sim_inject_ctrl_nan(SstSimHandle_t *ctx);
SST_API void sst_sim_inject_can_cut(SstSimHandle_t *ctx, uint8_t cut);
SST_API void sst_sim_inject_freeze_fsm(SstSimHandle_t *ctx, uint8_t freeze);
SST_API void sst_sim_inject_bypass_precharge(SstSimHandle_t *ctx, uint8_t bypass);

SST_API int32_t sst_sim_ota_trigger(SstSimHandle_t *ctx, uint32_t version, uint32_t fault_sim_flags);

SST_API void     sst_sim_get_telemetry(SstSimHandle_t *ctx, SstTelemetry_t *out);
SST_API uint32_t sst_sim_get_can_frames(SstSimHandle_t *ctx, SstCanLogEntry_t *out, uint32_t max_count);
SST_API uint32_t sst_sim_get_uart_logs(SstSimHandle_t *ctx, char *out_buf, uint32_t buf_len, uint32_t *out_total);
SST_API uint32_t sst_sim_get_blackbox(SstSimHandle_t *ctx, uint8_t *out_buf, uint32_t max_len);

#ifdef __cplusplus
}
#endif

#endif /* SST_SIM_API_H */
