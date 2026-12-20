// File: bench_ui/static/sld_mimic.js
// Responsibility: Interactive IEC 60617 Single-Line Diagram (SLD) mimic for the MV-SST-800V system.
// Contract: Exports SldMimicView(container, onSelectPart) with update(frame) updating cached SVG nodes at 50 Hz.
// Invariant: INVARIANT: Builds SVG DOM once; mutates attributes/text only so 50 Hz updates never thrash nodes.

export class SldMimicView {
  constructor(container, onSelectPart = null) {
    this.container = container;
    this.onSelectPart = onSelectPart;
    this.els = {};
    this._buildSvg();
  }

  _buildSvg() {
    if (!this.container) return;
    this.container.innerHTML = `
      <svg id="sld-svg" class="sld-svg" viewBox="0 0 760 440" role="img" aria-label="IEC 60617 Single-Line Diagram">
        <defs>
          <marker id="sld-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"/>
          </marker>
        </defs>
        <rect x="6" y="6" width="748" height="428" rx="3" fill="#0c1117" stroke="#25303d" stroke-width="1"/>
        <text x="18" y="24" class="sld-hdr">IEC 60617 SINGLE-LINE ELECTRICAL MIMIC · MV-SST-800V-01 (1200V DC -&gt; 800V DC · 1.0 MW)</text>

        <!-- HV Grid Feeder & Hall CT -->
        <g class="sld-node" data-part="grid_in">
          <line id="sld-hv-in" x1="22" y1="150" x2="108" y2="150" class="sld-bus"/>
          <polygon points="22,144 34,150 22,156" fill="#3b9eff"/>
          <circle cx="64" cy="150" r="11" fill="none" stroke="#38bdf8" stroke-width="2"/>
          <text x="22" y="128" class="sld-tag">1200V FEEDER</text>
          <text id="sld-vdc-txt" x="22" y="176" class="sld-val">0.0 V</text>
          <text id="sld-igr-txt" x="22" y="190" class="sld-sub">0.0 A</text>
        </g>

        <!-- Split to Precharge (K_PRE + 50 Ohm) & Main Contactor (K_MAIN) -->
        <line id="sld-hv-split" x1="108" y1="88" x2="108" y2="206" class="sld-bus"/>
        <g class="sld-node" data-part="precharge">
          <line x1="108" y1="88" x2="142" y2="88" class="sld-bus"/>
          <circle cx="142" cy="88" r="3" class="sld-dot"/>
          <line id="sld-kpre-blade" x1="142" y1="88" x2="176" y2="72" stroke="#94a3b8" stroke-width="2.5"/>
          <circle cx="180" cy="88" r="3" class="sld-dot"/>
          <line x1="180" y1="88" x2="196" y2="88" class="sld-bus"/>
          <rect id="sld-rpre-box" x="196" y="79" width="44" height="18" fill="#18202c" stroke="#64748b" stroke-width="1.5"/>
          <text x="200" y="92" class="sld-micro">50 Ω</text>
          <line x1="240" y1="88" x2="262" y2="88" class="sld-bus"/>
          <text x="136" y="64" class="sld-tag">K_PRE</text>
          <text id="sld-kpre-st" x="196" y="64" class="sld-sub">OPEN</text>
        </g>

        <g class="sld-node" data-part="main_cont">
          <line x1="108" y1="206" x2="142" y2="206" class="sld-bus"/>
          <circle cx="142" cy="206" r="3" class="sld-dot"/>
          <line id="sld-kmain-blade" x1="142" y1="206" x2="188" y2="188" stroke="#94a3b8" stroke-width="3"/>
          <circle cx="192" cy="206" r="3" class="sld-dot"/>
          <line x1="192" y1="206" x2="262" y2="206" class="sld-bus"/>
          <text x="138" y="226" class="sld-tag">K_MAIN (0.05 Ω)</text>
          <text id="sld-kmain-st" x="138" y="240" class="sld-sub">OPEN</text>
        </g>

        <!-- Primary DC-Link Busbar & 2 mF Capacitor -->
        <g class="sld-node" data-part="dc_link">
          <line id="sld-dclink-bus" x1="262" y1="68" x2="262" y2="246" class="sld-bus-heavy"/>
          <line x1="262" y1="246" x2="262" y2="262" stroke="#64748b" stroke-width="1.5"/>
          <line x1="250" y1="262" x2="274" y2="262" stroke="#94a3b8" stroke-width="2"/>
          <line x1="250" y1="269" x2="274" y2="269" stroke="#94a3b8" stroke-width="2"/>
          <line x1="262" y1="269" x2="262" y2="282" stroke="#64748b" stroke-width="1.5"/>
          <line x1="254" y1="282" x2="270" y2="282" stroke="#64748b" stroke-width="1.5"/>
          <text x="234" y="297" class="sld-sub">C_in 2mF</text>
        </g>

        <!-- Dual 500 kW Isolated DAB Power Cells -->
        <line x1="262" y1="100" x2="314" y2="100" class="sld-bus"/>
        <g class="sld-node" data-part="cell1">
          <rect id="sld-c1-box" x="314" y="64" width="194" height="72" rx="3" fill="#131922" stroke="#334155" stroke-width="1.5"/>
          <circle cx="388" cy="100" r="14" fill="none" stroke="#94a3b8" stroke-width="1.5"/>
          <circle cx="404" cy="100" r="14" fill="none" stroke="#94a3b8" stroke-width="1.5"/>
          <text x="322" y="80" class="sld-tag">CELL #1 (500kW · 0°)</text>
          <text id="sld-c1-val" x="322" y="127" class="sld-val">0.0 A · d=0.0%</text>
          <text id="sld-c1-pwm" x="430" y="80" class="sld-sub">PWM OFF</text>
        </g>
        <line x1="508" y1="100" x2="554" y2="100" class="sld-bus"/>

        <line x1="262" y1="206" x2="314" y2="206" class="sld-bus"/>
        <g class="sld-node" data-part="cell2">
          <rect id="sld-c2-box" x="314" y="170" width="194" height="72" rx="3" fill="#131922" stroke="#334155" stroke-width="1.5"/>
          <circle cx="388" cy="206" r="14" fill="none" stroke="#94a3b8" stroke-width="1.5"/>
          <circle cx="404" cy="206" r="14" fill="none" stroke="#94a3b8" stroke-width="1.5"/>
          <text x="322" y="186" class="sld-tag">CELL #2 (500kW · 180°)</text>
          <text id="sld-c2-val" x="322" y="233" class="sld-val">0.0 A · d=0.0%</text>
          <text id="sld-c2-pwm" x="430" y="186" class="sld-sub">PWM OFF</text>
        </g>
        <line x1="508" y1="206" x2="554" y2="206" class="sld-bus"/>

        <!-- 800V DC Output Bus + 4 mF Tank + 20 Ohm Bleeder + 1 MW GPU Load -->
        <g class="sld-node" data-part="bus800">
          <line id="sld-out-bus" x1="554" y1="68" x2="554" y2="246" class="sld-bus-heavy"/>
          <line x1="554" y1="246" x2="554" y2="262" stroke="#64748b" stroke-width="1.5"/>
          <line x1="542" y1="262" x2="566" y2="262" stroke="#94a3b8" stroke-width="2"/>
          <line x1="542" y1="269" x2="566" y2="269" stroke="#94a3b8" stroke-width="2"/>
          <line x1="554" y1="269" x2="554" y2="282" stroke="#64748b" stroke-width="1.5"/>
          <text x="528" y="297" class="sld-sub">C_out 4mF</text>
          <text id="sld-vbus-txt" x="564" y="82" class="sld-val">0.0 V</text>
        </g>

        <g class="sld-node" data-part="bleeder">
          <line x1="554" y1="226" x2="594" y2="226" stroke="#64748b" stroke-width="1.5"/>
          <rect id="sld-bleed-box" x="594" y="217" width="46" height="18" fill="#18202c" stroke="#64748b" stroke-width="1.5"/>
          <text x="598" y="230" class="sld-micro">20 Ω</text>
          <text id="sld-bleed-st" x="594" y="250" class="sld-sub">BLEED IDLE</text>
        </g>

        <g class="sld-node" data-part="gpu_rack">
          <line x1="554" y1="150" x2="626" y2="150" class="sld-bus"/>
          <rect x="626" y="108" width="114" height="84" rx="3" fill="#131922" stroke="#334155" stroke-width="1.5"/>
          <text x="636" y="128" class="sld-tag">1 MW GPU LOAD</text>
          <text id="sld-pout-txt" x="636" y="152" class="sld-val">0.0 kW</text>
          <text id="sld-iload-txt" x="636" y="170" class="sld-sub">0.0 A</text>
          <text id="sld-tj-txt" x="636" y="184" class="sld-sub">Tj: 45.0 C</text>
        </g>

        <!-- Control & Protection Plane (H743 <-> G474 FDCAN1 + HW BKIN) -->
        <line x1="18" y1="318" x2="742" y2="318" stroke="#1e293b" stroke-dasharray="4 4"/>
        <g class="sld-node" data-part="supervisor">
          <rect x="26" y="336" width="210" height="82" rx="3" fill="#101b29" stroke="#2d4a6d" stroke-width="1.5"/>
          <text x="36" y="356" class="sld-tag">STM32H743 SUPERVISOR (1 ms)</text>
          <text id="sld-fsm-txt" x="36" y="376" class="sld-val">ST_STANDBY</text>
          <text id="sld-wwdg-txt" x="36" y="394" class="sld-sub">WWDG: 0x07 · BANK A</text>
          <text id="sld-sso-txt" x="36" y="408" class="sld-sub">SSO: 0.0 Vpp · 5 mOhm</text>
        </g>

        <g class="sld-node" data-part="fdcan_bus">
          <line id="sld-can-line" x1="236" y1="376" x2="334" y2="376" stroke="#0ea5e9" stroke-width="2.5"/>
          <text id="sld-can-txt" x="242" y="366" class="sld-sub">FDCAN1 1Mbps</text>
        </g>

        <g class="sld-node" data-part="g474_c1">
          <rect x="334" y="336" width="150" height="38" rx="3" fill="#0f231d" stroke="#2b5a4b" stroke-width="1.5"/>
          <text x="342" y="353" class="sld-micro">STM32G474 #1 (20us)</text>
          <text id="sld-g1-txt" x="342" y="367" class="sld-sub">WCET 0.0 us</text>
        </g>
        <g class="sld-node" data-part="g474_c2">
          <rect x="334" y="382" width="150" height="38" rx="3" fill="#0f231d" stroke="#2b5a4b" stroke-width="1.5"/>
          <text x="342" y="399" class="sld-micro">STM32G474 #2 (20us)</text>
          <text id="sld-g2-txt" x="342" y="413" class="sld-sub">ONLINE · 180°</text>
        </g>

        <g class="sld-node" data-part="bkin_bus">
          <polyline id="sld-bkin-line" points="554,282 554,376 484,376" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="5 3"/>
          <text id="sld-bkin-txt" x="564" y="366" class="sld-sub">HW BKIN: ARMED (&lt;=500ns)</text>
          <text id="sld-leb-txt" x="564" y="382" class="sld-sub">LEB: 0 masked</text>
        </g>
      </svg>
    `;

    const svg = this.container.querySelector("#sld-svg");
    if (svg && this.onSelectPart) {
      svg.addEventListener("click", (ev) => {
        const node = ev.target.closest(".sld-node");
        if (node && node.dataset.part) this.onSelectPart(node.dataset.part);
      });
    }
    for (const id of [
      "sld-hv-in", "sld-hv-split", "sld-vdc-txt", "sld-igr-txt", "sld-kpre-blade", "sld-rpre-box", "sld-kpre-st",
      "sld-kmain-blade", "sld-kmain-st", "sld-dclink-bus", "sld-c1-box", "sld-c1-val",
      "sld-c1-pwm", "sld-c2-box", "sld-c2-val", "sld-c2-pwm", "sld-out-bus",
      "sld-vbus-txt", "sld-bleed-box", "sld-bleed-st", "sld-pout-txt", "sld-iload-txt",
      "sld-tj-txt", "sld-fsm-txt", "sld-wwdg-txt", "sld-sso-txt", "sld-can-line",
      "sld-can-txt", "sld-g1-txt", "sld-g2-txt", "sld-bkin-line", "sld-bkin-txt", "sld-leb-txt",
    ]) {
      this.els[id] = this.container.querySelector(`#${id}`);
    }
  }

  update(frame) {
    const t = frame && frame.telemetry;
    const tg = (frame && frame.toggles) || {};
    if (!t || !this.els["sld-vdc-txt"]) return;
    const e = this.els;
    const isFault = t.fsm_state === 7;
    const hvCol = isFault ? "#dc3c3c" : ((t.v_dc_in > 50 || t.precharge_closed || t.main_closed) ? "#3b9eff" : "#4b5563");
    const busCol = isFault ? "#dc3c3c" : (t.v_dc_in > 50 ? "#3b9eff" : "#4b5563");
    const outCol = isFault ? "#dc3c3c" : (t.v_bus > 50 ? "#22c55e" : "#4b5563");

    e["sld-hv-in"].setAttribute("stroke", hvCol);
    e["sld-hv-split"].setAttribute("stroke", hvCol);
    e["sld-vdc-txt"].textContent = `${t.v_dc_in.toFixed(1)} V`;
    e["sld-igr-txt"].textContent = `${t.i_grid.toFixed(1)} A`;
    e["sld-kpre-blade"].setAttribute("y2", t.precharge_closed ? "88" : "72");
    e["sld-kpre-blade"].setAttribute("stroke", t.precharge_closed ? "#22c55e" : "#94a3b8");
    e["sld-kpre-st"].textContent = t.precharge_closed ? "CLOSED" : "OPEN";
    e["sld-rpre-box"].setAttribute("stroke", t.fsm_state === 3 ? "#f59e0b" : "#64748b");

    e["sld-kmain-blade"].setAttribute("y2", t.main_closed ? "206" : "188");
    e["sld-kmain-blade"].setAttribute("stroke", t.main_closed ? "#22c55e" : "#94a3b8");
    e["sld-kmain-st"].textContent = t.main_closed ? "CLOSED" : "OPEN";

    e["sld-dclink-bus"].setAttribute("stroke", busCol);
    e["sld-out-bus"].setAttribute("stroke", outCol);
    e["sld-vbus-txt"].textContent = `${t.v_bus.toFixed(1)} V`;

    e["sld-c1-val"].textContent = `${t.i_cell1.toFixed(1)} A · d=${(t.phase_d1 * 100).toFixed(1)}%`;
    e["sld-c1-pwm"].textContent = t.pwm1_en ? "PWM ON" : "PWM OFF";
    e["sld-c1-box"].setAttribute("stroke", t.pwm1_en ? "#22c55e" : "#334155");

    const c2Dead = Boolean(tg.kill_cell2) || (t.fault_flags & 2048) !== 0;
    e["sld-c2-val"].textContent = `${t.i_cell2.toFixed(1)} A · d=${(t.phase_d2 * 100).toFixed(1)}%`;
    e["sld-c2-pwm"].textContent = c2Dead ? "OFFLINE" : (t.pwm2_en ? "PWM ON" : "PWM OFF");
    e["sld-c2-box"].setAttribute("stroke", c2Dead ? "#dc3c3c" : (t.pwm2_en ? "#22c55e" : "#334155"));

    const bleeding = isFault && t.v_bus >= 50;
    e["sld-bleed-box"].setAttribute("stroke", bleeding ? "#f59e0b" : "#64748b");
    e["sld-bleed-st"].textContent = bleeding ? "BLEEDING" : "BLEED IDLE";

    e["sld-pout-txt"].textContent = `${t.p_out_kw.toFixed(1)} kW`;
    e["sld-iload-txt"].textContent = `${t.i_load.toFixed(1)} A`;
    e["sld-tj-txt"].textContent = `Tj: ${t.tj_c.toFixed(1)} C`;

    e["sld-fsm-txt"].textContent = t.fsm_state_name;
    e["sld-wwdg-txt"].textContent = `WWDG: 0x0${t.wwdg_mask.toString(16)} · BANK ${t.active_bank_name}`;
    e["sld-sso-txt"].textContent = `SSO: ${t.sso_vpp.toFixed(1)} Vpp · ${t.damping_mode ? "20" : "5"} mOhm`;

    const canCut = Boolean(tg.can_cut) || (t.fault_flags & 8) !== 0;
    e["sld-can-line"].setAttribute("stroke", canCut ? "#dc3c3c" : "#0ea5e9");
    e["sld-can-line"].setAttribute("stroke-dasharray", canCut ? "5 4" : "none");
    e["sld-can-txt"].textContent = canCut ? "FDCAN TIMEOUT" : "FDCAN1 1Mbps";

    e["sld-g1-txt"].textContent = `WCET ${t.wcet_us.toFixed(1)} us`;
    e["sld-g2-txt"].textContent = c2Dead ? "OFFLINE" : (t.interleave_en ? "ONLINE · 180°" : "STANDBY");

    const bkinTripped = t.bkin_trip_latency_ns > 0;
    e["sld-bkin-line"].setAttribute("stroke", bkinTripped ? "#ef4444" : "#64748b");
    e["sld-bkin-txt"].textContent = bkinTripped ? `HW BKIN: TRIP (${t.bkin_trip_latency_ns}ns)` : "HW BKIN: ARMED (<=500ns)";
    e["sld-leb-txt"].textContent = `LEB: ${t.leb_masked_spikes} masked`;
  }
}
