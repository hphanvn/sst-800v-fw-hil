// File: bench_ui/static/scope.js
// Responsibility: Industrial DSO 50 Hz oscilloscope and zoomable 600-cycle blackbox waveform renderer.
// Contract: Exposes ScopeView(canvas) with pushSamples(), setBlackbox(), setMode(), resetZoom().
// Invariant: INVARIANT: Pure Canvas2D rendering; never mutates telemetry payloads.
export class ScopeView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.history = [];
    this.maxSamples = 240;
    this.mode = "live";
    this.bbData = null;
    this.bbZoom = 1;
    this.bbPan = 0;
    this.hoverIdx = -1;
    this._bindEvents();
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      this._ro = new ResizeObserver(() => this.render());
      this._ro.observe(canvas.parentElement);
    }
  }

  _bindEvents() {
    let dragging = false;
    let lastX = 0;
    this.canvas.addEventListener("wheel", (e) => {
      if (this.mode !== "blackbox" || !this.bbData) return;
      e.preventDefault();
      this.bbZoom = Math.min(16, Math.max(1, this.bbZoom * (e.deltaY < 0 ? 1.25 : 0.8)));
      this.render();
    }, { passive: false });

    this.canvas.addEventListener("mousedown", (e) => { dragging = true; lastX = e.clientX; });
    window.addEventListener("mouseup", () => { dragging = false; });
    this.canvas.addEventListener("mousemove", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      if (dragging && this.mode === "blackbox" && this.bbData && this.bbZoom > 1) {
        const dx = (e.clientX - lastX) / rect.width;
        lastX = e.clientX;
        this.bbPan = Math.min(1 - 1 / this.bbZoom, Math.max(0, this.bbPan - dx / this.bbZoom));
      }
      if (this.mode === "blackbox" && this.bbData) {
        const n = this.bbData.records.length;
        const win = n / this.bbZoom;
        const start = this.bbPan * n;
        this.hoverIdx = Math.min(n - 1, Math.max(0, Math.round(start + nx * win)));
      }
      this.render();
    });
  }

  pushSamples(samples) {
    for (const s of samples) this.history.push(s);
    if (this.history.length > this.maxSamples) this.history.splice(0, this.history.length - this.maxSamples);
    if (this.mode === "live") this.render();
  }

  setBlackbox(bbData) {
    this.bbData = bbData; this.bbZoom = 1; this.bbPan = 0;
    this.hoverIdx = bbData ? bbData.trigger_index : -1;
    this.mode = "blackbox"; this.render();
  }
  setMode(mode) { this.mode = mode; this.render(); }
  resetZoom() { this.bbZoom = 1; this.bbPan = 0; this.render(); }

  render() {
    const c = this.canvas, rect = c.parentElement.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width)), h = Math.max(220, Math.floor(rect.height));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = this.ctx;
    ctx.fillStyle = "#0b0f14";
    ctx.fillRect(0, 0, w, h);
    if (this.mode === "blackbox" && this.bbData) this._renderBlackbox(ctx, w, h);
    else this._renderLive(ctx, w, h);
  }

  _drawGraticule(ctx, w, yTop, yH, minV, maxV, unit) {
    ctx.strokeStyle = "#161f2b";
    ctx.lineWidth = 1;
    for (let col = 1; col < 10; col++) {
      const gx = (col / 10) * w;
      ctx.beginPath(); ctx.moveTo(gx, yTop); ctx.lineTo(gx, yTop + yH); ctx.stroke();
    }
    for (let row = 1; row < 4; row++) {
      const gy = yTop + (row / 4) * yH;
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }
    ctx.strokeStyle = "#263344";
    ctx.strokeRect(0, yTop, w, yH);
    ctx.fillStyle = "#64748b";
    ctx.font = "10px monospace";
    ctx.fillText(`${maxV}${unit}`, w - 44, yTop + 11);
    ctx.fillText(`${minV}${unit}`, w - 44, yTop + yH - 4);
  }

  _drawLimit(ctx, w, yTop, yH, minV, maxV, val, color, tag) {
    const y = yTop + yH - ((val - minV) / (maxV - minV)) * yH;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = color;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.font = "10px monospace";
    ctx.fillText(tag, w - 102, Math.max(yTop + 10, y - 3));
  }

  _drawTrace(ctx, data, getter, minV, maxV, yTop, yH, color, label, xLbl = 8, yLblOff = 14) {
    const w = this.canvas.width;
    if (data.length > 1) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = (i / (data.length - 1)) * w;
        const val = Math.min(maxV, Math.max(minV, getter(data[i])));
        const y = yTop + yH - ((val - minV) / (maxV - minV)) * yH;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.font = "bold 11px monospace";
    const last = data.length ? getter(data[data.length - 1]).toFixed(1) : "0.0";
    ctx.fillText(`${label}: ${last}`, xLbl, yTop + yLblOff);
  }

  _renderLive(ctx, w, h) {
    const chH = h / 4, d = this.history;
    this._drawGraticule(ctx, w, 0, chH, 0, 950, "V");
    this._drawLimit(ctx, w, 0, chH, 0, 950, 860, "#991b1b", "860V OV");
    this._drawLimit(ctx, w, 0, chH, 0, 950, 800, "#475569", "800V REF");
    this._drawLimit(ctx, w, 0, chH, 0, 950, 720, "#92400e", "720V UV");
    this._drawTrace(ctx, d, (s) => s.v_bus, 0, 950, 0, chH, "#38bdf8", "CH1 V_bus (V)");

    this._drawGraticule(ctx, w, chH, chH, 0, 1000, "A");
    this._drawTrace(ctx, d, (s) => s.i_cell1, 0, 1000, chH, chH, "#4ade80", "CH2 I_cell1 (A)");
    this._drawTrace(ctx, d, (s) => s.i_cell2, 0, 1000, chH, chH, "#a78bfa", "I_cell2 (A)", 154);

    this._drawGraticule(ctx, w, chH * 2, chH, 0, 50, "%");
    this._drawTrace(ctx, d, (s) => s.phase_d1 * 100, 0, 50, chH * 2, chH, "#fbbf24", "CH3 d1 (%)");
    this._drawTrace(ctx, d, (s) => s.phase_d2 * 100, 0, 50, chH * 2, chH, "#c084fc", "d2 (%)", 134);

    this._drawGraticule(ctx, w, chH * 3, chH, 20, 120, "C");
    this._drawLimit(ctx, w, chH * 3, chH, 20, 120, 105, "#991b1b", "105C TRIP");
    this._drawLimit(ctx, w, chH * 3, chH, 20, 120, 85, "#92400e", "85C WARN");
    this._drawTrace(ctx, d, (s) => s.tj_c, 20, 120, chH * 3, chH, "#f87171", "CH4 SiC Tj (C)");
  }

  _renderBlackbox(ctx, w, h) {
    const recs = this.bbData.records, n = recs.length;
    const start = Math.floor(this.bbPan * n);
    const count = Math.max(10, Math.floor(n / this.bbZoom));
    const slice = recs.slice(start, start + count);
    const chH = (h - 32) / 4;

    this._drawGraticule(ctx, w, 0, chH, 0, 950, "V");
    this._drawLimit(ctx, w, 0, chH, 0, 950, 800, "#475569", "800V REF");
    this._drawTrace(ctx, slice, (s) => s.v_bus, 0, 950, 0, chH, "#38bdf8", "BB V_bus (V)");

    this._drawGraticule(ctx, w, chH, chH, 0, 4000, "A");
    this._drawTrace(ctx, slice, (s) => s.i_load, 0, 4000, chH, chH, "#f43f5e", "BB I_load (A)");

    this._drawGraticule(ctx, w, chH * 2, chH, 0, 1000, "A");
    this._drawTrace(ctx, slice, (s) => s.i_cell1, 0, 1000, chH * 2, chH, "#4ade80", "BB I_cell1 (A)");

    this._drawGraticule(ctx, w, chH * 3, chH, 0, 50, "%");
    this._drawTrace(ctx, slice, (s) => s.phase_d1 * 100, 0, 50, chH * 3, chH, "#fbbf24", "BB d1 (%)");

    const trigRel = this.bbData.trigger_index - start;
    if (trigRel >= 0 && trigRel < slice.length) {
      const tx = (trigRel / Math.max(1, slice.length - 1)) * w;
      ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(tx, 0); ctx.lineTo(tx, h - 32); ctx.stroke();
      ctx.fillStyle = "#ef4444"; ctx.font = "bold 11px monospace";
      ctx.fillText(`t=0 (BKIN ${this.bbData.bkin_latency_ns}ns)`, Math.min(w - 150, tx + 4), 14);
    }
    if (this.hoverIdx >= start && this.hoverIdx < start + slice.length) {
      const hx = ((this.hoverIdx - start) / Math.max(1, slice.length - 1)) * w;
      const r = recs[this.hoverIdx];
      ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(hx, 0); ctx.lineTo(hx, h - 32); ctx.stroke();
      ctx.fillStyle = "#e2e8f0"; ctx.font = "11px monospace";
      ctx.fillText(`t=${r.t_rel_us}us Vbus=${r.v_bus}V Iload=${r.i_load}A d1=${(r.phase_d1 * 100).toFixed(1)}%`, 8, h - 38);
    }
  }
}
