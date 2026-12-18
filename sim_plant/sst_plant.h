// File: sim_plant/sst_plant.h
// Responsibility: 250 ns virtual-time electrical and thermal plant model API.
// Contract: Integrates 1200V grid, precharge/main contactors, 2x SiC DAB, and Tj thermal RC.
// Invariant: INVARIANT: Hardware BKIN comparator trips on sustained OCP outside 250 ns LEB.
#ifndef SST_PLANT_H
#define SST_PLANT_H

#include <stdbool.h>
#include <stdint.h>

#define PLANT_DT_NS        250ULL
#define PLANT_DT_S         2.5e-7
#define PLANT_TICKS_20US   80U
#define PLANT_TICKS_1MS    4000U

typedef void (*SstBkinCallbackFn)(void *ctx, uint32_t fault_bit, uint32_t latency_ns);

typedef struct {
    double v_grid_nom;
    double sag_frac;
    double sso_amp_vpp;
    double sso_freq_hz;
    double sso_phase_rad;
    double v_grid_inst;

    double v_dc_in;
    double i_grid;
    double peak_inrush_a;

    double v_bus_cap;
    double v_bus_meas;
    double i_cell[2];
    double i_load_total;
    double i_short;

    double p_load_target_w;
    double p_load_current_w;
    double p_load_ramp_rate_w_per_s;

    double tj_c;
    double fan_speed_pct;
    double thermal_time_scale;

    bool   precharge_closed;
    bool   main_closed;
    bool   gate_enable[2];
    bool   bus_short_active;
    bool   bkin_latched;

    uint64_t short_onset_ns;
    uint64_t inrush_onset_ns;
    uint32_t bkin_trip_latency_ns;
    uint32_t leb_masked_spikes;

    SstBkinCallbackFn bkin_cb;
    void             *bkin_ctx;
} SstPlant_t;

void sst_plant_init(SstPlant_t *p, SstBkinCallbackFn bkin_cb, void *bkin_ctx);
void sst_plant_set_load(SstPlant_t *p, float kw, float ramp_us);
void sst_plant_step_250ns(SstPlant_t *p, uint64_t sim_time_ns, uint32_t cycle_tick,
                          float d1, bool pwm1_en, float d2, bool pwm2_en,
                          bool bleeder_en);
void sst_plant_step_thermal_20us(SstPlant_t *p);

#endif /* SST_PLANT_H */
