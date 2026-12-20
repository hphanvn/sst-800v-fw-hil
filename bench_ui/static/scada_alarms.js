// File: bench_ui/static/scada_alarms.js
// Responsibility: IEC 62682 Alarm Manager, operator ACK state, and Sequence-of-Events (SOE) recorder.
// Contract: Exports ScadaAlarms({ bannerEl, unackEl, actEl, ackBtn, panelEl }) with update(telemetry), ackAll().
// Invariant: INVARIANT: Escapes all dynamic text; wires ACK buttons once without 50 Hz listener duplication.

const FAULT_BITS = [
  [0, "BKIN_OCP"], [1, "VBUS_OV"], [2, "VDC_IN_OV"], [3, "CAN_TIMEOUT"],
  [4, "ESTOP"], [5, "OVERTEMP"], [6, "PRECHARGE_TO"], [7, "UNDERVOLTAGE"],
  [8, "NAN_BOUNDS"], [9, "SSO_SEVERE"], [10, "SELF_TEST"], [11, "CELL2_OFFLINE"], [12, "INRUSH_OCP"],
];
const WARN_BITS = [[0, "THERMAL_DERATE"], [1, "CELL2_DERATE"], [2, "SSO_DETECTED"]];

function esc(v) {
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export class ScadaAlarms {
  constructor({ bannerEl, unackEl, actEl, ackBtn, panelEl }) {
    this.bannerEl = bannerEl; this.unackEl = unackEl; this.actEl = actEl;
    this.ackBtn = ackBtn; this.panelEl = panelEl;
    this.initialized = false;
    this.prevFaults = 0; this.prevWarns = 0; this.prevFsm = -1;
    this.activeMap = new Map();
    this.soeLog = [];
    this.dirty = true;
    this.bannerDirty = true;
    this.lastRenderMs = 0;
    this.lastTelemetry = null;

    if (this.ackBtn) this.ackBtn.addEventListener("click", () => this.ackAll());
    if (this.panelEl) {
      this.panelEl.addEventListener("click", (ev) => {
        if (ev.target && ev.target.id === "btn-soe-ack") this.ackAll();
        if (ev.target && ev.target.id === "btn-soe-clear") {
          this.soeLog = []; this.dirty = true; this.renderPanel(true);
        }
      });
    }
  }

  _pushSoe(tsMs, prio, tag, detail, status) {
    this.soeLog.unshift({ tsMs: tsMs.toFixed(1), prio, tag, detail, status });
    if (this.soeLog.length > 80) this.soeLog.length = 80;
    this.dirty = true;
  }

  ackAll() {
    let changed = false;
    for (const item of this.activeMap.values()) {
      if (item.state === "UNACK") { item.state = "ACK"; changed = true; }
    }
    if (changed) {
      this._pushSoe(this.lastSimMs || 0, "INFO", "OPERATOR.ACK", "All active alarms acknowledged", "ACK");
    }
    this.dirty = true;
    this.bannerDirty = true;
    this._renderBanner();
    this.renderPanel(true);
  }

  update(t) {
    if (!t) return;
    this.lastSimMs = t.sim_time_ms;
    this.lastTelemetry = t;
    if (!this.initialized) {
      this.initialized = true;
      this.prevFaults = t.fault_flags; this.prevWarns = t.warn_flags; this.prevFsm = t.fsm_state;
      this._pushSoe(t.sim_time_ms, "INFO", "SCADA.LINK", `Synchronized (${t.fsm_state_name})`, "OK");
      this._syncMask(FAULT_BITS, 0, t.fault_flags, "P1 CRIT", "TRIP", t.sim_time_ms);
      this._syncMask(WARN_BITS, 0, t.warn_flags, "P2 WARN", "WARN", t.sim_time_ms);
    } else {
      if (t.fsm_state !== this.prevFsm) {
        this._pushSoe(t.sim_time_ms, "INFO", "FSM.STATE", `-> ${t.fsm_state_name}`, "CHG");
        this.prevFsm = t.fsm_state;
      }
      if (t.fault_flags !== this.prevFaults) {
        this._syncMask(FAULT_BITS, this.prevFaults, t.fault_flags, "P1 CRIT", "TRIP", t.sim_time_ms);
        this.prevFaults = t.fault_flags;
      }
      if (t.warn_flags !== this.prevWarns) {
        this._syncMask(WARN_BITS, this.prevWarns, t.warn_flags, "P2 WARN", "WARN", t.sim_time_ms);
        this.prevWarns = t.warn_flags;
      }
    }
    this._renderBanner();
    this.renderPanel(false);
  }

  _syncMask(bits, prev, curr, prio, prefix, tsMs) {
    for (const [b, name] of bits) {
      const was = (prev & (1 << b)) !== 0;
      const now = (curr & (1 << b)) !== 0;
      const tag = `${prefix}.${name}`;
      if (!was && now) {
        this.activeMap.set(tag, { tag, prio, sinceMs: tsMs.toFixed(1), state: "UNACK" });
        this._pushSoe(tsMs, prio, tag, "Limit/Interlock asserted", "ACTIVE UNACK");
        this.bannerDirty = true;
      } else if (was && !now) {
        this.activeMap.delete(tag);
        this._pushSoe(tsMs, prio, tag, "Condition returned to normal", "CLEARED");
        this.bannerDirty = true;
      }
    }
  }

  _renderBanner() {
    if (!this.bannerDirty) return;
    this.bannerDirty = false;
    const entries = Array.from(this.activeMap.values());
    const unack = entries.filter((e) => e.state === "UNACK").length;
    if (this.unackEl) {
      this.unackEl.textContent = `UNACK: ${unack}`;
      this.unackEl.classList.toggle("is-hot", unack > 0);
    }
    if (this.actEl) this.actEl.textContent = `ACT: ${entries.length}`;
    if (this.ackBtn) this.ackBtn.disabled = unack === 0;
    if (!this.bannerEl) return;

    if (!entries.length) {
      this.bannerEl.innerHTML = '<span class="alm-normal">NO ACTIVE ALARMS — ALL INTERLOCKS NORMAL</span>';
      return;
    }
    this.bannerEl.innerHTML = entries
      .sort((a, b) => (a.prio === b.prio ? 0 : a.prio === "P1 CRIT" ? -1 : 1))
      .map((e) => {
        const cls = e.prio === "P1 CRIT" ? "alm-p1" : "alm-p2";
        const uCls = e.state === "UNACK" ? "alm-unack" : "";
        return `<span class="alm-chip ${cls} ${uCls}">${esc(e.prio)} · ${esc(e.tag)} [${esc(e.state)}]</span>`;
      }).join("");
  }

  renderPanel(force = false) {
    if (!this.panelEl || this.panelEl.hidden) return;
    const now = performance.now();
    if (!force && !this.dirty && now - this.lastRenderMs < 250) return;
    this.dirty = false;
    this.lastRenderMs = now;

    const actRows = Array.from(this.activeMap.values()).map((a) =>
      `<tr><td><span class="lamp ${a.prio === "P1 CRIT" ? "lamp-fault" : "lamp-warn"}">${esc(a.prio)}</span></td>` +
      `<td class="mono-val">${esc(a.tag)}</td><td class="mono-val">${esc(a.sinceMs)} ms</td>` +
      `<td><span class="lamp ${a.state === "UNACK" ? "lamp-fault" : "lamp-ok"}">${esc(a.state)}</span></td></tr>`
    ).join("") || '<tr><td colspan="4" class="dim-cell">No active alarms</td></tr>';

    const soeRows = this.soeLog.map((r) =>
      `<tr><td class="mono-val">${esc(r.tsMs)} ms</td><td>${esc(r.prio)}</td>` +
      `<td class="mono-val">${esc(r.tag)}</td><td>${esc(r.detail)}</td><td>${esc(r.status)}</td></tr>`
    ).join("");
    const lt = this.lastTelemetry || { fault_flags: 0, warn_flags: 0 };
    const matrixHtml = FAULT_BITS.map(([b, n]) =>
      `<span class="lamp ${(lt.fault_flags & (1 << b)) ? "lamp-fault" : ""}">${esc(n)}</span>`
    ).concat(WARN_BITS.map(([b, n]) =>
      `<span class="lamp ${(lt.warn_flags & (1 << b)) ? "lamp-warn" : ""}">${esc(n)}</span>`
    )).join("");

    this.panelEl.innerHTML =
      `<div class="scada-cards">` +
        `<section class="scada-box"><div class="box-head"><h3>IEC 62682 Active Alarm Summary</h3>` +
          `<div class="panel-actions"><button id="btn-soe-ack" class="btn-sm" type="button">ACK ALL</button>` +
          `<button id="btn-soe-clear" class="btn-sm" type="button">Clear SOE</button></div></div>` +
          `<div class="table-wrap"><table class="scada-tbl"><thead><tr><th>Prio</th><th>Alarm Tag</th><th>Raised</th><th>Ack State</th></tr></thead>` +
          `<tbody>${actRows}</tbody></table></div></section>` +
        `<section class="scada-box"><h3>13-Fault &amp; 3-Warning Interlock Matrix</h3>` +
          `<div class="lamp-grid">${matrixHtml}</div></section>` +
        `<section class="scada-box"><h3>Sequence of Events (SOE · Newest First)</h3>` +
          `<div class="table-wrap"><table class="scada-tbl"><thead><tr><th>Sim Time</th><th>Prio</th><th>Tag</th><th>Event</th><th>Status</th></tr></thead>` +
          `<tbody>${soeRows}</tbody></table></div></section>` +
      `</div>`;
  }
}
