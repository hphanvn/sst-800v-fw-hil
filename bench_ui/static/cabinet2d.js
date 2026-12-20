// File: bench_ui/static/cabinet2d.js
// Responsibility: 2D Canvas cutaway fallback renderer and hitbox picker for the real-system SST bays.
// Contract: Exposes Cabinet2DRenderer(canvas, container) with draw(...) and hitTest(x, y).
// Invariant: INVARIANT: Pure Canvas2D rendering; hitboxes stay synchronized with drawn geometry.
export class Cabinet2DRenderer {
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.hitboxes = [];
  }

  _drawBox(ctx, id, label, x, y, w, h, fill, focusedPart, hoveredPart) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    const isFocus = focusedPart === id;
    const isHover = hoveredPart === id;
    if (isFocus || isHover) {
      ctx.save();
      ctx.strokeStyle = isFocus ? "#38bdf8" : "#cbd5e1";
      ctx.lineWidth = isFocus ? 2.5 : 1.5;
      ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
      ctx.restore();
    }
    this.hitboxes.push({ id, label, x, y, w, h });
  }

  hitTest(px, py) {
    for (let i = this.hitboxes.length - 1; i >= 0; i--) {
      const b = this.hitboxes[i];
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return { id: b.id, label: b.label };
    }
    return null;
  }

  draw(tlm, fanAngle, particleOffset, arcFlash, focusedPart, hoveredPart) {
    const c = this.canvas;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext("2d");
    this.hitboxes = [];

    ctx.fillStyle = "#0b1017";
    ctx.fillRect(0, 0, w, h);

    const t = tlm || {
      v_dc_in: 0, v_bus: 0, tj_c: 45, precharge_closed: false, main_closed: false,
      pwm1_en: false, pwm2_en: false, p_out_kw: 0, fsm_state: 2, wwdg_mask: 0, fault_flags: 0,
    };

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 22, w - 36, h - 54);
    ctx.font = "11px monospace";

    this._drawBox(ctx, "precharge", "50 Ohm Precharge Relay", 34, 44, 80, 30, t.precharge_closed ? "#22c55e" : "#475569", focusedPart, hoveredPart);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText("PRE 50R", 44, 63);

    this._drawBox(ctx, "main_cont", "K_MAIN Contactor", 34, 84, 80, 34, t.main_closed ? "#22c55e" : "#475569", focusedPart, hoveredPart);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText("MAIN", 54, 105);

    const supY = Math.max(132, h - 94);
    this._drawBox(ctx, "supervisor", "STM32H743 Supervisor", 34, supY, 80, 44, t.fsm_state === 7 ? "#7f1d1d" : "#163861", focusedPart, hoveredPart);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText("H743 SUP", 42, supY + 26);

    const capH = Math.max(82, h - 120);
    this._drawBox(ctx, "dc_link", "2 mF DC Link Cap", 132, 44, 46, capH, `rgba(14, 165, 233, ${Math.min(1, 0.22 + t.v_dc_in / 1200)})`, focusedPart, hoveredPart);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`${t.v_dc_in.toFixed(0)}V`, 134, 37);

    // FDCAN bus trace from H743 to Cells
    const canCut = (t.fault_flags & 8) !== 0;
    ctx.strokeStyle = canCut ? "#ef4444" : "#0ea5e9";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(114, supY + 22);
    ctx.lineTo(192, supY + 22);
    ctx.lineTo(192, 74);
    ctx.lineTo(206, 74);
    ctx.moveTo(192, 146);
    ctx.lineTo(206, 146);
    ctx.stroke();

    const cellColor = t.tj_c >= 105 ? "#ef4444" : t.tj_c >= 85 ? "#f59e0b" : "#3b6ea5";
    const cellW = Math.max(100, w - 340);
    this._drawBox(ctx, "cell1", "Power Cell #1 (0°)", 206, 44, cellW, 58, t.pwm1_en ? cellColor : "#334155", focusedPart, hoveredPart);
    this._drawBox(ctx, "cell2", "Power Cell #2 (180°)", 206, 116, cellW, 58, t.pwm2_en ? cellColor : "#334155", focusedPart, hoveredPart);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(`CELL #1 (0°)  ${t.pwm1_en ? "PWM ON" : "OFF"}`, 216, 77);
    ctx.fillText(`CELL #2 (180°) ${t.pwm2_en ? "PWM ON" : "OFF"}`, 216, 149);

    this._drawBox(ctx, "bus800", "800 V DC Busbar", w - 98, 44, 34, capH, t.v_bus > 100 ? "#22c55e" : "#475569", focusedPart, hoveredPart);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`${t.v_bus.toFixed(0)}V`, w - 100, 37);

    this._drawBox(ctx, "bleeder", "20 Ohm Bleeder", w - 98, Math.max(132, h - 76), 56, 20, t.fsm_state === 7 && t.v_bus >= 50 ? "#ea580c" : "#475569", focusedPart, hoveredPart);
    this._drawBox(ctx, "gpu_rack", "1 MW AI GPU Load", w - 54, 44, 24, capH, "#1e293b", focusedPart, hoveredPart);

    const fx = w - 120;
    for (const fy of [73, 145]) {
      this.hitboxes.push({ id: "fans", label: "Cooling Fans", x: fx - 14, y: fy - 14, w: 28, h: 28 });
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(fanAngle);
      ctx.strokeStyle = focusedPart === "fans" || hoveredPart === "fans" ? "#38bdf8" : "#cbd5e1";
      ctx.lineWidth = focusedPart === "fans" ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(10, 0);
      ctx.moveTo(0, -10); ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.restore();
    }

    if (t.p_out_kw > 5) {
      ctx.fillStyle = "#38bdf8";
      for (let i = 0; i < 6; i++) {
        const u = (particleOffset + i / 6) % 1;
        ctx.beginPath();
        ctx.arc(182 + u * (w - 285), i % 2 === 0 ? 73 : 145, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (t.fsm_state === 7) {
      if (arcFlash > 0.05) {
        ctx.fillStyle = `rgba(254, 240, 138, ${arcFlash.toFixed(2)})`;
        ctx.beginPath(); ctx.arc(w - 80, 118, 24, 0, Math.PI * 2); ctx.fill();
      }
      if (Math.floor(performance.now() / 220) % 2 === 0) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath(); ctx.arc(w / 2, 12, 6, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}
