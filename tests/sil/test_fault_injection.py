# File: tests/sil/test_fault_injection.py
# Responsibility: 12 automated headless SIL fault-injection tests against compiled C11 firmware.
# Contract: Exercises startup, BKIN, GPU load step, sag, SSO, thermal, N+1, NaN, CAN, OTA, WWDG.
# Invariant: INVARIANT: Imports only via bench_ui front door; asserts exact physical/state bounds.
"""12 Automated Headless SIL Fault-Injection Tests against compiled C11 firmware."""

from __future__ import annotations

from pathlib import Path

import pytest

from bench_ui import (
    ERR_OTA_HV_ACTIVE,
    FAULT_BKIN_OCP,
    FAULT_CAN_TIMEOUT,
    FAULT_CELL2_OFFLINE,
    FAULT_CTRL_NAN_OR_BOUNDS,
    FAULT_OVERTEMP,
    FAULT_SSO_SEVERE,
    FAULT_UNDERVOLTAGE,
    OTA_OK,
    OTA_SIM_HANG_FSM,
    OTA_SIM_NONE,
    RESET_REASON_OTA_ROLLBACK,
    RESET_REASON_WWDG,
    ST_ACTIVE,
    ST_DERATING,
    ST_FAULT_LATCHED,
    ST_PRECHARGE,
    ST_SOFT_START,
    ST_STANDBY,
    WARN_GRID_SSO_DETECTED,
    SstSim,
    parse_blackbox_dump,
)


def boot_to_active(sim: SstSim, load_kw: float = 100.0) -> None:
    sim.set_load_kw(load_kw, 0.0)
    sim.step_ms(15)
    assert sim.telemetry().fsm_state == ST_STANDBY
    sim.cmd_start()
    sim.step_ms(450)
    t = sim.telemetry()
    assert t.fsm_state == ST_ACTIVE, f"Expected ST_ACTIVE, got {t.to_dict()['fsm_state_name']} (V_bus={t.v_bus})"


def test_01_clean_two_stage_startup(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        sim.set_load_kw(100.0, 0.0)
        sim.step_ms(10)
        assert sim.telemetry().fsm_state == ST_STANDBY

        sim.cmd_start()
        sim.step_ms(10)
        t_pre = sim.telemetry()
        assert t_pre.fsm_state == ST_PRECHARGE
        assert t_pre.precharge_closed == 1

        sim.step_ms(320)
        t_soft = sim.telemetry()
        assert t_soft.fsm_state in (ST_SOFT_START, ST_ACTIVE)
        assert t_soft.v_dc_in >= 1140.0

        sim.step_ms(150)
        t = sim.telemetry()
        assert t.fsm_state == ST_ACTIVE
        assert 792.0 <= t.v_bus <= 808.0
        assert t.fault_flags == 0
        assert t.leb_masked_spikes > 0
        assert t.bkin_trip_latency_ns == 0


def test_02_bypass_precharge_inrush_bkin(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        sim.step_ms(10)
        assert sim.telemetry().fsm_state == ST_STANDBY
        sim.inject_bypass_precharge(True)
        sim.cmd_start()
        sim.step_ms(5)
        t = sim.telemetry()
        assert t.fsm_state == ST_FAULT_LATCHED
        assert (t.fault_flags & FAULT_BKIN_OCP) != 0
        assert t.peak_inrush_a > 5000.0
        assert 0 < t.bkin_trip_latency_ns < 1000


def test_03_gpu_load_step_800kw(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=100.0)
        sim.set_load_kw(800.0, ramp_us=500.0)
        v_min, v_max = 9999.0, 0.0
        for _ in range(200):  # 10 ms at 50 us resolution
            sim.step_us(50)
            t = sim.telemetry()
            v_min = min(v_min, t.v_bus)
            v_max = max(v_max, t.v_bus)
        assert 776.0 <= v_min and v_max <= 824.0, f"V_bus excursion [{v_min}, {v_max}]"
        t = sim.telemetry()
        assert t.fsm_state == ST_ACTIVE
        assert abs(t.i_cell1 - t.i_cell2) < 15.0


def test_04_grid_sag_minus_30_pct(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=500.0)
        sim.set_grid_sag(0.30)  # 1200V -> 840V
        v_min, v_max = 9999.0, 0.0
        for _ in range(60):  # 600 ms
            sim.step_ms(10)
            t = sim.telemetry()
            v_min = min(v_min, t.v_bus)
            v_max = max(v_max, t.v_bus)
        t = sim.telemetry()
        assert t.fsm_state == ST_ACTIVE
        assert 784.0 <= v_min and v_max <= 816.0, f"Sag V_bus [{v_min}, {v_max}]"
        assert (t.warn_flags & WARN_GRID_SSO_DETECTED) == 0


def test_05_sso_22hz_detection(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=500.0)
        sim.set_sso(60.0, 22.0)
        sim.step_ms(500)
        t = sim.telemetry()
        assert (t.warn_flags & WARN_GRID_SSO_DETECTED) != 0
        assert t.fsm_state == ST_DERATING
        assert t.damping_mode == 1

        sim.set_sso(140.0, 22.0)
        sim.step_ms(300)
        t2 = sim.telemetry()
        assert t2.fsm_state == ST_FAULT_LATCHED
        assert (t2.fault_flags & FAULT_SSO_SEVERE) != 0


def test_06_thermal_derating_hysteresis_and_overtemp(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=650.0)
        sim.set_thermal_time_scale(2.0)
        sim.set_fan_speed(0.0)
        sim.step_ms(4000)
        t_der = sim.telemetry()
        assert t_der.tj_c >= 85.0
        assert t_der.fsm_state == ST_DERATING
        assert t_der.i_cell_limit == pytest.approx(437.5, abs=0.1)

        # Restore fans and verify hysteresis recovery <= 75 C
        sim.set_load_kw(400.0, 0.0)
        sim.set_fan_speed(100.0)
        sim.step_ms(3500)
        t_rec = sim.telemetry()
        assert t_rec.tj_c <= 75.0
        assert t_rec.fsm_state == ST_ACTIVE
        assert t_rec.i_cell_limit == pytest.approx(750.0, abs=0.1)

        # Block fans at 650 kW until 105 C hard overtemp fault
        sim.set_load_kw(650.0, 0.0)
        sim.set_fan_speed(0.0)
        sim.step_ms(7500)
        t_ovt = sim.telemetry()
        assert t_ovt.fsm_state == ST_FAULT_LATCHED
        assert (t_ovt.fault_flags & FAULT_OVERTEMP) != 0


def test_07_n_plus_1_cell2_loss(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=450.0)
        sim.inject_kill_cell2(True)
        sim.step_ms(40)
        t = sim.telemetry()
        assert t.fsm_state == ST_DERATING
        assert (t.fault_flags & FAULT_CELL2_OFFLINE) != 0
        assert t.interleave_en == 0
        assert 780.0 <= t.v_bus <= 820.0
        assert t.i_cell2 < 1.0

        # Overloading single remaining cell (> 500 kW) drops V_bus < 720V -> FAULT_UNDERVOLTAGE
        sim.set_load_kw(800.0, 0.0)
        sim.step_ms(50)
        t2 = sim.telemetry()
        assert t2.fsm_state == ST_FAULT_LATCHED
        assert (t2.fault_flags & FAULT_UNDERVOLTAGE) != 0


def test_08_800v_dead_short_bkin_and_blackbox(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=500.0)
        sim.step_ms(15)  # Fill 500-cycle pre-trigger buffer
        sim.inject_bus_short(True)
        sim.step_ms(5)   # Capture 100 post-trigger cycles (2 ms) & freeze
        t = sim.telemetry()
        assert t.fsm_state == ST_FAULT_LATCHED
        assert (t.fault_flags & FAULT_BKIN_OCP) != 0
        assert 0 < t.bkin_trip_latency_ns < 1000
        assert t.blackbox_ready == 1

        dump_path = tmp_path / "blackbox_dump.bin"
        assert dump_path.exists()
        raw = dump_path.read_bytes()
        parsed = parse_blackbox_dump(raw)
        assert parsed["crc_valid"] is True
        assert parsed["total_samples"] == 600
        assert parsed["trigger_index"] == 500
        assert 780.0 <= parsed["records"][495]["v_bus"] <= 820.0
        assert parsed["records"][500]["i_load"] > 1800.0
        assert parsed["records"][599]["v_bus"] < parsed["records"][495]["v_bus"]


def test_09_controls_nan_safety_clamp(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=300.0)
        sim.inject_ctrl_nan()
        sim.step_ms(5)
        t = sim.telemetry()
        assert t.fsm_state == ST_FAULT_LATCHED
        assert (t.fault_flags & FAULT_CTRL_NAN_OR_BOUNDS) != 0
        assert t.phase_d1 == 0.0
        assert t.pwm1_en == 0


def test_10_fdcan_cut_timeout(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=300.0)
        sim.inject_can_cut(True)
        sim.step_ms(14)
        t = sim.telemetry()
        assert t.fsm_state == ST_FAULT_LATCHED
        assert (t.fault_flags & FAULT_CAN_TIMEOUT) != 0
        assert t.pwm1_en == 0 and t.pwm2_en == 0


def test_11_ota_interlock_confirm_and_auto_rollback(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=200.0)
        # Reject OTA while HV active
        assert sim.ota_trigger(0x00020000, OTA_SIM_NONE) == ERR_OTA_HV_ACTIVE

        # Stop to standby -> valid OTA to Bank B
        sim.cmd_stop()
        sim.step_ms(10)
        assert sim.telemetry().fsm_state == ST_STANDBY
        assert sim.ota_trigger(0x00020000, OTA_SIM_NONE) == OTA_OK
        sim.step_ms(70)  # 5 healthy WWDG windows (50 ms) confirm Bank B
        t_b = sim.telemetry()
        assert t_b.active_bank == 1
        assert t_b.running_version == 0x00020000
        assert t_b.trial_boot_flag == 0
        assert t_b.fsm_state == ST_STANDBY

        # Stage faulty v3.0.0 (hangs fsm_ao) -> WWDG resets -> auto-rollback to Bank B!
        assert sim.ota_trigger(0x00030000, OTA_SIM_HANG_FSM) == OTA_OK
        sim.step_ms(30)
        t_rb = sim.telemetry()
        assert t_rb.active_bank == 1
        assert t_rb.running_version == 0x00020000
        assert t_rb.reset_reason == RESET_REASON_OTA_ROLLBACK
        assert t_rb.wwdg_resets >= 1


def test_12_frozen_fsm_wwdg_reset(tmp_path: Path) -> None:
    with SstSim(tmp_path) as sim:
        boot_to_active(sim, load_kw=400.0)
        sim.inject_freeze_fsm(True)
        sim.step_ms(25)
        t = sim.telemetry()
        assert t.wwdg_resets >= 1
        assert t.reset_reason == RESET_REASON_WWDG
        assert t.main_closed == 0
        assert t.pwm1_en == 0 and t.pwm2_en == 0
        assert t.fsm_state == ST_STANDBY
