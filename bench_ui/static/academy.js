// File: bench_ui/static/academy.js
// Responsibility: Interactive system guide docked drawer controller, lab progress, and live updates.
// Contract: Exposes AcademyPanel({ drawerEl, toggleBtn, onRunCmd, onFocusPart }) with update, openComponent.
// Invariant: INVARIANT: Never rebuilds drawer DOM on 50 Hz frames; updates targeted live slots only.
import { ACADEMY_LABS } from "/static/academy_curriculum.js";
import { ACADEMY_COMPONENTS } from "/static/academy_components.js";
import { renderArchTab, updateArchLive } from "/static/academy_diagrams.js";

const STORAGE_DONE = "sst_academy_done";
const STORAGE_OPEN = "sst_academy_open";

export class AcademyPanel {
  constructor({ drawerEl, toggleBtn, onRunCmd, onFocusPart }) {
    this.drawerEl = drawerEl;
    this.toggleBtn = toggleBtn;
    this.onRunCmd = onRunCmd;
    this.onFocusPart = onFocusPart;
    this.tab = "labs";
    this.activeLabIdx = 0;
    this.selectedCompId = ACADEMY_COMPONENTS[0].id;
    this.completedLabs = this._loadDone();
    this.quizAnswers = {};
    this.lastTelemetry = null;
    this.ctx = this._freshCtx();

    const savedOpen = this._safeGet(STORAGE_OPEN);
    this.isOpen = savedOpen === null ? true : savedOpen === "1";

    this.toggleBtn.addEventListener("click", () => this.toggle());
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.isOpen) this.setOpen(false);
    });

    this.render();
    this.setOpen(this.isOpen, false);
  }

  _safeGet(k) {
    try { return window.localStorage.getItem(k); } catch (_e) { return null; }
  }

  _safeSet(k, v) {
    try { window.localStorage.setItem(k, v); } catch (_e) { return; }
  }

  _freshCtx() {
    return {
      inspectedParts: new Set(),
      seenActive: false,
      maxPowerKw: 0,
      seenCellOrThermalDerate: false,
      seenSsoDerate: false,
      seenBlackbox: false,
      seenNanFault: false,
      seenWwdgEvent: false,
      seenOtaRollback: false,
      seenOtaSuccess: false,
    };
  }

  _loadDone() {
    const raw = this._safeGet(STORAGE_DONE);
    if (!raw) return new Set();
    try {
      const validIds = new Set(ACADEMY_LABS.map((l) => l.id));
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? new Set(arr.filter((id) => validIds.has(id))) : new Set();
    } catch (_e) { return new Set(); }
  }

  _saveDone() {
    this._safeSet(STORAGE_DONE, JSON.stringify([...this.completedLabs]));
  }

  toggle() {
    this.setOpen(!this.isOpen);
  }

  setOpen(open, persist = true) {
    this.isOpen = Boolean(open);
    this.drawerEl.hidden = !this.isOpen;
    document.body.classList.toggle("academy-open", this.isOpen);
    this.toggleBtn.setAttribute("aria-expanded", String(this.isOpen));
    this.toggleBtn.classList.toggle("is-open", this.isOpen);
    if (persist) this._safeSet(STORAGE_OPEN, this.isOpen ? "1" : "0");
    this._syncHighlight();
  }

  openComponent(partId) {
    const match = ACADEMY_COMPONENTS.find((c) => c.id === partId);
    if (!match) return;
    this.ctx.inspectedParts.add(partId);
    this.selectedCompId = partId;
    this.tab = "components";
    this.setOpen(true);
    this.render();
    if (this.lastTelemetry) this._updateLiveSlots(this.lastTelemetry);
  }

  _clearSpotlights() {
    document.querySelectorAll(".academy-spotlight").forEach((el) => el.classList.remove("academy-spotlight"));
  }

  _syncHighlight() {
    this._clearSpotlights();
    if (!this.isOpen) {
      if (this.onFocusPart) this.onFocusPart(null);
      return;
    }
    if (this.tab === "labs") {
      const lab = ACADEMY_LABS[this.activeLabIdx];
      if (this.onFocusPart) this.onFocusPart(lab.focusPart || null);
      if (lab.spotlight) {
        document.querySelectorAll(lab.spotlight).forEach((el) => el.classList.add("academy-spotlight"));
      }
    } else if (this.tab === "components") {
      if (this.onFocusPart) this.onFocusPart(this.selectedCompId);
    } else if (this.onFocusPart) {
      this.onFocusPart(null);
    }
  }

  _recordTelemetryMilestones(t) {
    if (t.fsm_state === 5) this.ctx.seenActive = true;
    if (t.p_out_kw > this.ctx.maxPowerKw) this.ctx.maxPowerKw = t.p_out_kw;
    if (t.fsm_state === 6 && (t.warn_flags & 3) !== 0) this.ctx.seenCellOrThermalDerate = true;
    if (t.damping_mode && t.sso_vpp > 25) this.ctx.seenSsoDerate = true;
    if (t.blackbox_ready && t.bkin_trip_latency_ns > 0) this.ctx.seenBlackbox = true;
    if ((t.fault_flags & 256) !== 0) this.ctx.seenNanFault = true;
    if (t.wwdg_resets > 0) this.ctx.seenWwdgEvent = true;
    if (t.reset_reason === 3) this.ctx.seenOtaRollback = true;
    if (t.reset_reason === 2) this.ctx.seenOtaSuccess = true;
  }

  update(frame) {
    if (!frame || !frame.telemetry) return;
    const t = frame.telemetry;
    this.lastTelemetry = t;
    this._recordTelemetryMilestones(t);

    let changed = false;
    for (const lab of ACADEMY_LABS) {
      if (!this.completedLabs.has(lab.id) && lab.check(t, this.ctx)) {
        this.completedLabs.add(lab.id);
        changed = true;
      }
    }
    if (changed) {
      this._saveDone();
      this.render();
    }
    this.toggleBtn.textContent = `Guide · ${this.completedLabs.size}/${ACADEMY_LABS.length}`;
    if (this.isOpen) this._updateLiveSlots(t);
  }

  _updateLiveSlots(t) {
    if (this.tab === "labs") {
      const lab = ACADEMY_LABS[this.activeLabIdx];
      lab.metrics.forEach((m, i) => {
        const el = this.drawerEl.querySelector(`[data-live-metric="${i}"]`);
        if (el) el.textContent = m.fn(t);
      });
    } else if (this.tab === "components") {
      const comp = ACADEMY_COMPONENTS.find((c) => c.id === this.selectedCompId) || ACADEMY_COMPONENTS[0];
      comp.live(t).forEach((m, i) => {
        const el = this.drawerEl.querySelector(`[data-comp-live="${i}"]`);
        if (el) el.textContent = m.value;
      });
    } else {
      updateArchLive(this.drawerEl, t);
    }
  }

  _renderLabsBody() {
    const lab = ACADEMY_LABS[this.activeLabIdx];
    const done = this.completedLabs.has(lab.id);
    const rail = ACADEMY_LABS.map((l, idx) => {
      const cls = `lab-pip${idx === this.activeLabIdx ? " is-active" : ""}${this.completedLabs.has(l.id) ? " is-done" : ""}`;
      return `<button type="button" class="${cls}" data-lab-idx="${idx}" title="Lab ${l.num}: ${l.title}">${l.num}</button>`;
    }).join("");
    const metrics = lab.metrics.map((m, i) => `<div class="live-cell"><span class="live-lbl">${m.label}</span><span class="mono-val" data-live-metric="${i}">—</span></div>`).join("");
    const primaryBtn = lab.actionCmd ? `<button type="button" class="btn btn-primary" data-academy-cmd="${lab.actionCmd}">${lab.actionLabel}</button>` : "";
    const secBtn = lab.secondaryCmd ? `<button type="button" class="btn" data-academy-cmd="${lab.secondaryCmd}">${lab.secondaryLabel}</button>` : "";

    return `
      <div class="lab-rail" role="navigation" aria-label="Curriculum labs">${rail}</div>
      <div class="lab-header">
        <h3>Lab ${lab.num}: ${lab.title}</h3>
        <span class="lab-status ${done ? "is-done" : ""}">${done ? "PASSED" : "IN PROGRESS"}</span>
      </div>
      <p class="ac-copy">${lab.summary}</p>
      <div class="ac-deep">${lab.deepDive}</div>
      <div class="ac-code">${lab.codeRef}</div>
      <div class="ac-goal"><strong>Mission:</strong> ${lab.goal}</div>
      <div class="live-strip">${metrics}</div>
      <div class="ac-actions">
        ${primaryBtn}
        ${secBtn}
        <button type="button" class="btn" id="ac-prev" ${this.activeLabIdx === 0 ? "disabled" : ""}>Prev</button>
        <button type="button" class="btn" id="ac-next" ${this.activeLabIdx === ACADEMY_LABS.length - 1 ? "disabled" : ""}>Next</button>
      </div>
    `;
  }

  _renderComponentsBody() {
    const comp = ACADEMY_COMPONENTS.find((c) => c.id === this.selectedCompId) || ACADEMY_COMPONENTS[0];
    const pills = ACADEMY_COMPONENTS.map((c) => `<button type="button" class="comp-pill${c.id === comp.id ? " is-active" : ""}" data-comp-id="${c.id}">${c.shortName}</button>`).join("");
    const safeStub = { precharge_closed: false, main_closed: false, v_dc_in: 0, peak_inrush_a: 0, i_grid: 0, fsm_state_name: "ST_STANDBY", sso_vpp: 0, damping_mode: false, pwm1_en: false, pwm2_en: false, i_cell1: 0, i_cell2: 0, phase_d1: 0, interleave_en: true, fan_speed_pct: 100, tj_c: 45, warn_flags: 0, v_bus: 0, i_load: 0, p_out_kw: 0, active_bank_name: "A", running_version_str: "v1.0.0", wwdg_mask: 7, reset_reason_name: "POR" };
    const live = comp.live(safeStub)
      .map((m, i) => `<div class="live-cell"><span class="live-lbl">${m.label}</span><span class="mono-val" data-comp-live="${i}">—</span></div>`).join("");

    return `
      <div class="comp-grid">${pills}</div>
      <div class="lab-header"><h3>${comp.name}</h3></div>
      <div class="ac-rating">${comp.rating}</div>
      <div class="ac-spec"><div><strong>What:</strong> ${comp.what}</div><div><strong>How:</strong> ${comp.how}</div><div><strong>Control:</strong> ${comp.control}</div></div>
      <div class="ac-code">${comp.codeFile}</div>
      <div class="live-strip">${live}</div>
      <div class="ac-actions"><button type="button" class="btn btn-primary" data-academy-cmd="${comp.tryCmd}">${comp.tryLabel}</button></div>
    `;
  }

  render() {
    this.drawerEl.innerHTML = `
      <div class="ac-top">
        <div class="ac-title-wrap"><h2>Interactive System Guide</h2><span class="mono-val">${this.completedLabs.size}/${ACADEMY_LABS.length} labs</span></div>
        <div class="panel-actions"><button type="button" class="btn-sm" id="ac-reset" title="Reset guide progress">Reset</button><button type="button" class="btn-sm" id="ac-close" aria-label="Close Guide">Close</button></div>
      </div>
      <div class="ac-tabs" role="tablist">
        <button type="button" role="tab" aria-selected="${this.tab === "labs"}" class="ac-tab${this.tab === "labs" ? " is-active" : ""}" data-ac-tab="labs">8-Lab Path</button>
        <button type="button" role="tab" aria-selected="${this.tab === "components"}" class="ac-tab${this.tab === "components" ? " is-active" : ""}" data-ac-tab="components">Components</button>
        <button type="button" role="tab" aria-selected="${this.tab === "arch"}" class="ac-tab${this.tab === "arch" ? " is-active" : ""}" data-ac-tab="arch">Control &amp; Quiz</button>
      </div>
      <div class="ac-body" id="ac-body"></div>
    `;

    const body = this.drawerEl.querySelector("#ac-body");
    if (this.tab === "labs") body.innerHTML = this._renderLabsBody();
    else if (this.tab === "components") body.innerHTML = this._renderComponentsBody();
    else {
      renderArchTab(body, this.quizAnswers, (qid, choice) => {
        this.quizAnswers[qid] = choice;
        this.render();
      }, (labId) => {
        const idx = ACADEMY_LABS.findIndex((l) => l.id === labId);
        if (idx >= 0) { this.activeLabIdx = idx; this.tab = "labs"; this.render(); }
      });
    }

    this.drawerEl.querySelector("#ac-close").addEventListener("click", () => this.setOpen(false));
    this.drawerEl.querySelector("#ac-reset").addEventListener("click", () => {
      this.completedLabs.clear();
      this.quizAnswers = {};
      this.ctx = this._freshCtx();
      this._saveDone();
      this.toggleBtn.textContent = `Guide · 0/${ACADEMY_LABS.length}`;
      this.render();
    });
    this.drawerEl.querySelectorAll("[data-ac-tab]").forEach((b) => {
      b.addEventListener("click", () => { this.tab = b.dataset.acTab; this.render(); if (this.lastTelemetry) this._updateLiveSlots(this.lastTelemetry); });
    });
    this.drawerEl.querySelectorAll("[data-lab-idx]").forEach((b) => {
      b.addEventListener("click", () => { this.activeLabIdx = Number(b.dataset.labIdx); this.render(); if (this.lastTelemetry) this._updateLiveSlots(this.lastTelemetry); });
    });
    this.drawerEl.querySelectorAll("[data-comp-id]").forEach((b) => {
      b.addEventListener("click", () => { this.selectedCompId = b.dataset.compId; this.ctx.inspectedParts.add(this.selectedCompId); this.render(); if (this.lastTelemetry) this._updateLiveSlots(this.lastTelemetry); });
    });
    this.drawerEl.querySelectorAll("[data-academy-cmd]").forEach((b) => {
      b.addEventListener("click", () => this.onRunCmd && this.onRunCmd(b.dataset.academyCmd));
    });
    const prev = this.drawerEl.querySelector("#ac-prev");
    const next = this.drawerEl.querySelector("#ac-next");
    if (prev) prev.addEventListener("click", () => { if (this.activeLabIdx > 0) { this.activeLabIdx--; this.render(); } });
    if (next) next.addEventListener("click", () => { if (this.activeLabIdx < ACADEMY_LABS.length - 1) { this.activeLabIdx++; this.render(); } });

    if (this.lastTelemetry) this._updateLiveSlots(this.lastTelemetry);
    this._syncHighlight();
  }
}
