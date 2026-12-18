// File: bench_ui/static/academy_curriculum.js
// Responsibility: 8-lab hands-on tutorial curriculum grounded in C11 SST firmware.
// Contract: Exports ACADEMY_LABS with live-telemetry completion predicates and metric extractors.
// Invariant: INVARIANT: All equations, thresholds, and file refs match firmware/ and sim_plant/.
export const ACADEMY_LABS = [
  {
    id: "arch_boot",
    num: 1,
    title: "System Architecture & Safe Boot",
    focusPart: "supervisor",
    spotlight: ".proof-metrics",
    summary:
      "MV-SST-800V is a 1 MW (2 x 500 kW) 1200V -> 800V DC Solid-State Transformer split across two MCUs: an STM32H743 Supervisor running 5 zero-mutex Active Objects every 1 ms, and two STM32G474 Power Cells running a 50 kHz (20 us) HRTIM ISR.",
    deepDive:
      "On reset, hv_fsm.c steps ST_INIT -> ST_SELF_TEST (checks flash CRC, interlock, Vdc_in < 1380V, Vbus < 860V, Tj < 105°C) -> ST_STANDBY. Three independent tasks (ISR, FSM, COMMS) must check in on the Windowed Watchdog [4..12 ms] (mask 0x07), while FDCAN exchanges 0x100 (CMD) and 0x201/0x202 (TLM) protected by CRC8 + 4-bit seq.",
    codeRef: "firmware/supervisor/supervisor_node.c · firmware/common/os_adapter.h",
    goal: "Inspect any cabinet component in 3D/2D (or Start HV) while all 3 WWDG bits (0x07) are green.",
    actionCmd: null,
    actionLabel: null,
    metrics: [
      { label: "FSM State", fn: (t) => t.fsm_state_name },
      { label: "WWDG Mask", fn: (t) => `0x0${t.wwdg_mask.toString(16)} (${t.wwdg_healthy_windows} ok)` },
      { label: "ISR WCET", fn: (t) => `${t.wcet_us.toFixed(1)} / 20.0 us` },
    ],
    check: (t, ctx) => t.wwdg_mask === 7 && (ctx.inspectedParts.size > 0 || t.fsm_state >= 3),
  },
  {
    id: "precharge_softstart",
    num: 2,
    title: "HV Precharge & Soft-Start",
    focusPart: "precharge",
    spotlight: '[data-cmd="start"]',
    summary:
      "Closing the 0.05Ω Main Contactor directly onto a discharged 2 mF DC link at 1200V would cause a 24,000 A arc-welding surge. Firmware sequences a 50Ω precharge resistor first.",
    deepDive:
      "In ST_PRECHARGE, PRE 50Ω limits peak inrush to 1200V / 50Ω = 24 A (tau = 100 ms). Once Vdc_in >= 1140V (95%), hv_fsm.c closes MAIN for a 10 ms make-before-break overlap, opens PRE, enables PWM, and enters ST_SOFT_START to ramp V_bus_ref 0 -> 800V over 50 ms until |Vbus - 800| <= 15V.",
    codeRef: "firmware/supervisor/hv_fsm.c (on_precharge, on_soft_start)",
    goal: "Click Start and watch ST_PRECHARGE -> ST_SOFT_START -> ST_ACTIVE (800V regulated).",
    actionCmd: "start",
    actionLabel: "Command Start",
    metrics: [
      { label: "Vdc_in", fn: (t) => `${t.v_dc_in.toFixed(1)} V` },
      { label: "Contactors", fn: (t) => `PRE:${t.precharge_closed ? "CL" : "OP"} MAIN:${t.main_closed ? "CL" : "OP"}` },
      { label: "Vbus / Ref", fn: (t) => `${t.v_bus.toFixed(1)} / ${t.v_bus_ref.toFixed(0)} V` },
    ],
    check: (t, ctx) => ctx.seenActive || t.fsm_state === 5,
  },
  {
    id: "dab_control",
    num: 3,
    title: "50 kHz DAB Cascaded Control",
    focusPart: "cell1",
    spotlight: '[data-cmd="gpu_step"]',
    summary:
      "Two interleaved 500 kW SiC Dual Active Bridges (0° and 180°) transfer power via Single-Phase-Shift: I_cell = (Vdc_in / (2·fs·L_lk))·d(1-d) with fs = 50 kHz and L_lk = 2.4 uH.",
    deepDive:
      "control_loop.c runs a cascaded loop in 4.2 us: (1) virtual droop V_eff = V_ref - 0.005·I_cell ensures equal Cell #1/#2 current sharing; (2) outer V-PI (Kp=20, Ki=30000) sets I_ref with back-calculation anti-windup; (3) inner I-PI + feedforward u_ff = I_ref/g_dab solves d = 0.5 - sqrt(0.25 - u) clamped to 0.45 and staged into HRTIM shadow PREEN.",
    codeRef: "firmware/power_cell/control_loop.c (control_loop_step)",
    goal: "Step the GPU rack load to 800 kW (requires ST_ACTIVE) and observe symmetric I_cell1 / I_cell2.",
    actionCmd: "gpu_step",
    actionLabel: "Toggle 800 kW GPU Step",
    metrics: [
      { label: "P_out", fn: (t) => `${t.p_out_kw.toFixed(1)} kW` },
      { label: "I_cell1 / #2", fn: (t) => `${t.i_cell1.toFixed(0)} / ${t.i_cell2.toFixed(0)} A` },
      { label: "Phase d1", fn: (t) => `${(t.phase_d1 * 100).toFixed(1)} %` },
    ],
    check: (t, ctx) => ctx.maxPowerKw >= 650 || (t.p_out_kw >= 650 && t.fsm_state === 5),
  },
  {
    id: "thermal_nplus1",
    num: 4,
    title: "Thermal Hysteresis & N+1 Ride-Through",
    focusPart: "cell2",
    spotlight: '[data-cmd="kill_cell2"], [data-cmd="block_fans"]',
    summary:
      "SiC junction temperature (Tj) and cell health dynamically cap output power via ST_DERATING without dropping the 800V bus.",
    deepDive:
      "If Tj >= 85°C, hv_fsm.c engages thermal derating (437.5 A/cell = 700 kW cap) with 10°C hysteresis (clears <= 75°C, trips >= 105°C). If Cell #2 stops reporting on FDCAN 0x202 for > 10 ms, comms_ao.c flags FAULT_CELL2_OFFLINE: firmware disables interleaving and lets Cell #1 ride through at 625 A (500 kW).",
    codeRef: "firmware/supervisor/hv_fsm.c (fsm_update_derate_flags, fsm_compute_limits)",
    goal: "Trigger N+1 ride-through (Kill Cell #2) or Block Fans until ST_DERATING engages.",
    actionCmd: "kill_cell2",
    actionLabel: "Kill Cell #2 (N+1)",
    metrics: [
      { label: "SiC Tj", fn: (t) => `${t.tj_c.toFixed(1)} °C` },
      { label: "Interleave", fn: (t) => (t.interleave_en ? "ON (0°/180°)" : "OFF (1-Cell)") },
      { label: "Power Cap", fn: (t) => `${(t.i_cell_limit * (t.interleave_en ? 2 : 1) * 0.8).toFixed(0)} kW` },
    ],
    check: (t, ctx) => ctx.seenCellOrThermalDerate || (t.fsm_state === 6 && (t.warn_flags & 3) !== 0),
  },
  {
    id: "sso_goertzel",
    num: 5,
    title: "22 Hz SSO Goertzel DSP & Damping",
    focusPart: "dc_link",
    spotlight: '[data-cmd="sso_22hz"], [data-cmd="grid_sag"]',
    summary:
      "Sub-Synchronous Oscillations (16–34 Hz) on the 1200V grid can excite DC-link LC resonance. Firmware detects them in real time using a 5-bin Goertzel DFT.",
    deepDive:
      "sso_monitor.c samples Vdc_in at 1 kHz through a DC-blocking HPF y[n]=0.96(y[n-1]+x[n]-x[n-1]) and runs 5 Goertzel resonators (16, 20, 22, 28, 34 Hz) over 100 ms windows with zero heap. Ripple > 30 Vpp for 3 windows sets damping_mode=1 (droop 5->20 mΩ, softer inner PI, 700 kW cap); > 120 Vpp trips FAULT_SSO_SEVERE.",
    codeRef: "firmware/supervisor/sso_monitor.c (sso_eval_window)",
    goal: "Inject 22 Hz SSO and observe Vpp > 30V engage damping_mode=1 and ST_DERATING.",
    actionCmd: "sso_22hz",
    actionLabel: "Inject 22 Hz SSO",
    metrics: [
      { label: "SSO Ripple", fn: (t) => `${t.sso_vpp.toFixed(1)} Vpp` },
      { label: "Damping Mode", fn: (t) => (t.damping_mode ? "ACTIVE (20 mΩ)" : "NORMAL (5 mΩ)") },
      { label: "Warn Flags", fn: (t) => `0x${t.warn_flags.toString(16)}` },
    ],
    check: (t, ctx) => ctx.seenSsoDerate || (t.damping_mode && t.sso_vpp > 25),
  },
  {
    id: "leb_bkin_blackbox",
    num: 6,
    title: "250 ns LEB, BKIN & 600-Cycle Black-Box",
    focusPart: "bus800",
    spotlight: '[data-cmd="bus_short"], #scope-canvas',
    summary:
      "SiC MOSFETs fail in ~2 us under dead short—far faster than a 20 us software ISR. Hardware BKIN + 250 ns LEB + a CRC32 Black-Box handle sub-microsecond protection.",
    deepDive:
      "At PWM turn-on ticks 0 and 40, 250 ns Leading-Edge Blanking (LEB) masks benign 1100 A / 200 ns switching spikes. Outside LEB, I_cell > 950A, I_load > 1800A, or I_grid > 2500A latches hardware BKIN off in <= 500 ns. blackbox.c captures 500 pre (10 ms) + 100 post (2 ms) cycles (28,836 B) with IEEE 802.3 CRC32.",
    codeRef: "sim_plant/sst_plant.c · firmware/supervisor/blackbox.c",
    goal: "Inject an 800V Short to trigger BKIN <= 500 ns and inspect the auto-loaded Black-Box waveform.",
    actionCmd: "bus_short",
    actionLabel: "Inject 800V Short (BKIN)",
    secondaryCmd: "clear_fault",
    secondaryLabel: "Clear Fault",
    metrics: [
      { label: "BKIN Latency", fn: (t) => `${t.bkin_trip_latency_ns} ns` },
      { label: "LEB Masked", fn: (t) => `${t.leb_masked_spikes} spikes` },
      { label: "Black-Box", fn: (t) => (t.blackbox_ready ? `READY #${t.blackbox_seq}` : "ARMED") },
    ],
    check: (t, ctx) => ctx.seenBlackbox || (t.blackbox_ready && t.bkin_trip_latency_ns > 0),
  },
  {
    id: "safety_nets",
    num: 7,
    title: "NaN Clamp, FDCAN & WWDG Safety Nets",
    focusPart: "supervisor",
    spotlight: '[data-cmd="ctrl_nan"], [data-cmd="freeze_fsm"], [data-cmd="cut_can"]',
    summary:
      "Software bugs, silent CAN cables, or stalled tasks are caught by deterministic fail-safe barriers at every layer.",
    deepDive:
      "safety_clamp_phase() checks IEEE-754 exponent bits (0x7F800000): any NaN/Inf forces d=0.0f and latches FAULT_CTRL_NAN_OR_BOUNDS. Cutting FDCAN triggers autonomous local cell timeout after 500 ISR ticks (10 ms). Freezing FSM starves BIT_FSM_AO so WWDG [4..12 ms] expires and resets the MCU.",
    codeRef: "firmware/power_cell/safety_clamp.c · firmware/supervisor/health_wdg.c",
    goal: "Start HV (ST_ACTIVE) then Inject Controls NaN to verify fail-safe d=0.0% latch, or Freeze FSM anytime for WWDG.",
    actionCmd: "ctrl_nan",
    actionLabel: "Inject Controls NaN",
    secondaryCmd: "start",
    secondaryLabel: "Start HV First",
    metrics: [
      { label: "Phase d1", fn: (t) => `${(t.phase_d1 * 100).toFixed(1)} %` },
      { label: "WWDG Resets", fn: (t) => `${t.wwdg_resets}` },
      { label: "Fault Mask", fn: (t) => `0x${t.fault_flags.toString(16)}` },
    ],
    check: (t, ctx) => ctx.seenNanFault || ctx.seenWwdgEvent || (t.fault_flags & 256) !== 0 || t.wwdg_resets > 0,
  },
  {
    id: "ota_rollback",
    num: 8,
    title: "Dual-Bank A/B OTA & WWDG Rollback",
    focusPart: "supervisor",
    spotlight: '[data-cmd="stop"], [data-cmd="ota_valid"], [data-cmd="ota_bad"]',
    summary:
      "Firmware updates are strictly interlocked against High Voltage and protected by automatic WWDG trial-boot rollback.",
    deepDive:
      "ota_mgr.c rejects staging unless fsm_state == ST_STANDBY (ERR_OTA_HV_ACTIVE). Valid images write to the inactive bank, verify header+payload CRC32, set option_bytes trial_boot_flag=1, and reboot. If the new image survives 5 healthy WWDG windows (50 ms) it is confirmed; if it hangs, WWDG resets and bootloader rolls back to the prior bank.",
    codeRef: "firmware/supervisor/ota_mgr.c (ota_bootloader_select, ota_stage_and_activate)",
    goal: "Stop HV (ST_STANDBY), then run OTA Bad (Auto-Rollback) or OTA Valid.",
    actionCmd: "ota_bad",
    actionLabel: "Test Bad OTA Rollback",
    secondaryCmd: "stop",
    secondaryLabel: "Stop HV First",
    metrics: [
      { label: "Active Bank", fn: (t) => `BANK ${t.active_bank_name}` },
      { label: "Version", fn: (t) => t.running_version_str },
      { label: "Reset Reason", fn: (t) => t.reset_reason_name },
    ],
    check: (t, ctx) => ctx.seenOtaRollback || ctx.seenOtaSuccess || t.reset_reason === 3 || t.reset_reason === 2,
  },
];
