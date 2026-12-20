// File: bench_ui/static/scada_panels.js
// Responsibility: Renders unified Controller & Comms diagnostics tab and 3D Part Inspector overlay.
// Contract: Exports ScadaPanels({ cardsEl, tabEl, inspEl }) with update(frame, force) and inspectPart(id).
// Invariant: INVARIANT: Escapes all dynamic text; throttles DOM rebuilds and delegates close click once.

function esc(v) {
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function kvRow(k, v) { return `<div class="scada-kv"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`; }

export class ScadaPanels {
  constructor({ cardsEl, tabEl, inspEl }) {
    this.cardsEl = cardsEl; this.tabEl = tabEl; this.inspEl = inspEl;
    this.inspPartId = null; this.lastFrame = null;
    this.latestByCanId = {};
    this.lastRenderMs = 0;

    if (this.inspEl) {
      this.inspEl.addEventListener("click", (ev) => {
        if (ev.target && ev.target.id === "insp-close-btn") this.inspectPart(null);
      });
    }
  }

  inspectPart(partId) {
    this.inspPartId = partId || null;
    if (!this.inspEl) return;
    if (!this.inspPartId) { this.inspEl.hidden = true; return; }
    this.inspEl.hidden = false;
    if (this.lastFrame) this._renderInspector(this.lastFrame);
  }

  update(frame, force = false) {
    this.lastFrame = frame;
    if (Array.isArray(frame.can_frames)) {
      for (const cf of frame.can_frames) this.latestByCanId[cf.id] = cf;
    }
    const now = performance.now();
    if (!force && now - this.lastRenderMs < 120) return;
    this.lastRenderMs = now;

    if (this.cardsEl && this.tabEl && !this.tabEl.hidden) this._renderUnified(frame);
    if (this.inspPartId && this.inspEl && !this.inspEl.hidden) this._renderInspector(frame);
  }

  _renderUnified(frame) {
    const t = frame.telemetry, tg = frame.toggles || {};
    if (!t) return;
    const droopMohm = t.damping_mode ? 20 : 5;
    const shareDiff = Math.abs(t.i_cell1 - t.i_cell2).toFixed(1);
    const canCut = Boolean(tg.can_cut) || (t.fault_flags & 8) !== 0;
    const cell2Dead = Boolean(tg.kill_cell2) || (t.fault_flags & 2048) !== 0;
    const channels = [
      { id: "0x100", dir: "H743 -> Cells (1 ms)", ok: !canCut, desc: `Vref=${t.v_bus_ref.toFixed(0)}V Ilim=${t.i_cell_limit.toFixed(0)}A` },
      { id: "0x201", dir: "Cell #1 -> H743 (1 ms)", ok: !canCut, desc: `I1=${t.i_cell1.toFixed(0)}A d1=${(t.phase_d1 * 100).toFixed(1)}%` },
      { id: "0x202", dir: "Cell #2 -> H743 (1 ms)", ok: !canCut && !cell2Dead, desc: `I2=${t.i_cell2.toFixed(0)}A d2=${(t.phase_d2 * 100).toFixed(1)}%` },
    ];
    const rows = channels.map((c) => {
      const f = this.latestByCanId[c.id];
      return `<tr><td><strong>${esc(c.id)}</strong></td><td>${esc(c.dir)}</td>` +
        `<td><span class="lamp ${c.ok ? "lamp-ok" : "lamp-fault"}">${c.ok ? "ONLINE" : "TIMEOUT"}</span></td>` +
        `<td>${f ? `seq=${esc(f.seq)} crc=${esc(f.crc8)}` : "—"}</td>` +
        `<td class="mono-val">${f ? esc(f.data_hex) : "—"}</td><td>${esc(c.desc)}</td></tr>`;
    }).join("");

    this.cardsEl.innerHTML =
      `<section class="scada-box"><h3>STM32H743 Supervisor (1 ms Domain)</h3><div class="kv-grid">` +
        kvRow("FSM State", `${t.fsm_state_name} (#${t.fsm_state})`) +
        kvRow("Sim Clock", `${t.sim_time_ms.toFixed(1)} ms`) +
        kvRow("Vdc_in / Vbus Ref", `${t.v_dc_in.toFixed(1)} V / ${t.v_bus_ref.toFixed(1)} V`) +
        kvRow("Contactors", `PRE:${t.precharge_closed ? "CL" : "OP"} MAIN:${t.main_closed ? "CL" : "OP"}`) +
        kvRow("Goertzel SSO", `${t.sso_vpp.toFixed(1)} Vpp (${t.damping_mode ? "DAMP 20mR" : "NORM 5mR"})`) +
        kvRow("WWDG [4..12ms]", `0x0${t.wwdg_mask.toString(16)} · ${t.wwdg_healthy_windows} win · ${t.wwdg_resets} rst`) +
        kvRow("OTA Flash", `BANK ${t.active_bank_name} · ${t.running_version_str} · trial=${t.trial_boot_flag}`) +
        kvRow("Reset Reason", `${t.reset_reason_name} (reboots=${t.reboot_count})`) +
      `</div></section>` +
      `<section class="scada-box"><h3>2x STM32G474 Power Cells (20 us ISR)</h3><div class="kv-grid">` +
        kvRow("PWM Gates", `C1:${t.pwm1_en ? "ON" : "OFF"} · C2:${t.pwm2_en ? "ON" : "OFF"}`) +
        kvRow("Interleaving", t.interleave_en ? "180° Active (0° / 180°)" : "Single-Cell (OFF)") +
        kvRow("I_cell1 / #2", `${t.i_cell1.toFixed(1)} A / ${t.i_cell2.toFixed(1)} A (|dI|=${shareDiff} A)`) +
        kvRow("I_cell Limit", `${t.i_cell_limit.toFixed(1)} A · Droop ${droopMohm} mOhm`) +
        kvRow("Phase d1 / d2", `${(t.phase_d1 * 100).toFixed(2)}% / ${(t.phase_d2 * 100).toFixed(2)}%`) +
        kvRow("HW BKIN / LEB", t.bkin_trip_latency_ns > 0 ? `TRIP (${t.bkin_trip_latency_ns} ns)` : `ARMED · ${t.leb_masked_spikes} LEB`) +
        kvRow("Thermal / Fan", `Tj ${t.tj_c.toFixed(1)} C · Fan ${t.fan_speed_pct.toFixed(0)}%`) +
        kvRow("Black-Box Buffer", t.blackbox_ready ? `FROZEN #${t.blackbox_seq} (28,836 B)` : "RING ARMED (500+100)") +
      `</div></section>` +
      `<section class="scada-box"><h3>Live FDCAN1 Bus Matrix (1 Mbps · CRC8 0x07 · Seq4)</h3>` +
        `<div class="table-wrap"><table class="scada-tbl"><thead><tr><th>ID</th><th>Route</th><th>Link</th><th>Seq/CRC</th><th>Raw Hex</th><th>Decoded Payload</th></tr></thead>` +
        `<tbody>${rows}</tbody></table></div></section>`;
  }

  _renderInspector(frame) {
    const t = frame.telemetry, tg = frame.toggles || {};
    const specs = {
      grid_in: ["[XFMR-IN] 1200 V Grid Input & Hall CT", [kvRow("Vdc_in", `${t.v_dc_in.toFixed(1)} V`), kvRow("I_grid", `${t.i_grid.toFixed(1)} A`), kvRow("SSO Ripple", `${t.sso_vpp.toFixed(1)} Vpp`)]],
      precharge: ["[K_PRE] 50 Ohm Precharge Resistor & Relay", [kvRow("K_PRE Relay", t.precharge_closed ? "CLOSED" : "OPEN"), kvRow("Peak Inrush", `${t.peak_inrush_a.toFixed(0)} A`), kvRow("FSM State", t.fsm_state_name)]],
      main_cont: ["[K_MAIN] 0.05 Ohm Vacuum HV Contactor", [kvRow("K_MAIN Relay", t.main_closed ? "CLOSED" : "OPEN"), kvRow("Vdc_in", `${t.v_dc_in.toFixed(1)} V`), kvRow("Peak Inrush", `${t.peak_inrush_a.toFixed(0)} A`)]],
      dc_link: ["[C_IN] 2 mF Primary DC-Link Capacitor Bank", [kvRow("Vdc_in", `${t.v_dc_in.toFixed(1)} V`), kvRow("Stored Energy", `${(0.5 * 0.002 * t.v_dc_in * t.v_dc_in).toFixed(0)} J`)]],
      cell1: ["[DAB-01] Power Cell #1 (500 kW, 0° Carrier)", [kvRow("PWM1", t.pwm1_en ? "ENABLED" : "OFF"), kvRow("I_cell1", `${t.i_cell1.toFixed(1)} A`), kvRow("Phase d1", `${(t.phase_d1 * 100).toFixed(2)}%`), kvRow("SiC Tj", `${t.tj_c.toFixed(1)} C`)]],
      cell2: ["[DAB-02] Power Cell #2 (500 kW, 180° Carrier)", [kvRow("PWM2", t.pwm2_en ? "ENABLED" : "OFF"), kvRow("I_cell2", `${t.i_cell2.toFixed(1)} A`), kvRow("Phase d2", `${(t.phase_d2 * 100).toFixed(2)}%`), kvRow("Interleave", t.interleave_en ? "180° ON" : "OFF")]],
      g474_c1: ["[MCU-G474-1] Cell #1 Controller (20 us ISR)", [kvRow("ISR WCET", `${t.wcet_us.toFixed(1)} / 20.0 us`), kvRow("Phase d1", `${(t.phase_d1 * 100).toFixed(2)}%`), kvRow("BKIN", `${t.bkin_trip_latency_ns} ns`)]],
      g474_c2: ["[MCU-G474-2] Cell #2 Controller (20 us ISR)", [kvRow("PWM2", t.pwm2_en ? "ENABLED" : "OFF"), kvRow("Phase d2", `${(t.phase_d2 * 100).toFixed(2)}%`), kvRow("Status", (t.fault_flags & 2048) ? "OFFLINE" : "ONLINE")]],
      fans: ["[FAN-PLM] Coldplate Axial Cooling Fans", [kvRow("Fan Speed", `${t.fan_speed_pct.toFixed(0)}%`), kvRow("SiC Tj", `${t.tj_c.toFixed(1)} C`), kvRow("Thermal State", t.tj_c >= 105 ? "OVERTEMP" : t.tj_c >= 85 ? "DERATING" : "NORMAL")]],
      bus800: ["[BUS-800V] Output Copper Bus & 4 mF Tank", [kvRow("Vbus / Ref", `${t.v_bus.toFixed(1)} / ${t.v_bus_ref.toFixed(0)} V`), kvRow("I_load", `${t.i_load.toFixed(1)} A`), kvRow("P_out", `${t.p_out_kw.toFixed(1)} kW`)]],
      bleeder: ["[R_BLEED] 20 Ohm Dynamic Bleeder Bank", [kvRow("State", t.fsm_state === 7 && t.v_bus >= 50 ? "BLEEDING ACTIVE" : "IDLE"), kvRow("Vbus", `${t.v_bus.toFixed(1)} V`)]],
      gpu_rack: ["[LOAD-01] 1 MW AI GPU Load Interface", [kvRow("P_out", `${t.p_out_kw.toFixed(1)} kW`), kvRow("I_load", `${t.i_load.toFixed(1)} A`), kvRow("Vbus", `${t.v_bus.toFixed(1)} V`)]],
      supervisor: ["[MCU-H743] Supervisor (1 ms Domain)", [kvRow("FSM", t.fsm_state_name), kvRow("WWDG", `0x0${t.wwdg_mask.toString(16)} (${t.wwdg_healthy_windows} ok)`), kvRow("OTA Bank", `${t.active_bank_name} ${t.running_version_str}`)]],
      fdcan_bus: ["[BUS-CAN1] FDCAN1 (0x100 / 0x201 / 0x202)", [kvRow("Bus Status", tg.can_cut || (t.fault_flags & 8) ? "CUT / TIMEOUT" : "HEALTHY"), kvRow("Cell #2", (t.fault_flags & 2048) ? "OFFLINE" : "ONLINE")]],
      bkin_bus: ["[TRIP-BKIN] Hardware BKIN / DESAT Bus", [kvRow("Trip Latency", `${t.bkin_trip_latency_ns} ns`), kvRow("LEB Masked", `${t.leb_masked_spikes} spikes`)]],
    };
    const item = specs[this.inspPartId] || ["Hardware Component", [kvRow("FSM", t.fsm_state_name)]];
    this.inspEl.innerHTML =
      `<div class="insp-head"><strong>${esc(item[0])}</strong><button type="button" class="btn-sm" id="insp-close-btn">×</button></div>` +
      `<div class="kv-grid">${item[1].join("")}</div>`;
  }
}
