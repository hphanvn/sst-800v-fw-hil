// File: bench_ui/static/cabinet2d.js
// Responsibility: 2D Canvas cutaway renderer and hitbox picker for the 8 MV-SST-800V components.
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
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return { id: b.id, label: b.label };
      }
    }
    return null;
  }

  draw(tlm, fanAngle, particleOffset, arcFlash, focusedPart, hoveredPart) {
    const c = this.canvas;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d");
    this.hitboxes = [];

    ctx.fillStyle = "#0e131a";
    ctx.fillRect(0, 0, w, h);

    const t = tlm || {
      v_dc_in: 0,
      v_bus: 0,
      tj_c: 45,
      precharge_closed: false,
      main_closed: false,
      pwm1_en: false,
      pwm2_en: false,
      p_out_kw: 0,
      fsm_state: 2,
      wwdg_mask: 0,
    };

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 22, w - 40, h - 56);

    ctx.font = "11px monospace";

    // 1. Precharge & 2. Main Contactors
    this._drawBox(
      ctx,
      "precharge",
      "PRE 50Ω Relay",
      38,
      46,
      78,
      32,
      t.precharge_closed ? "#22c55e" : "#475569",
      focusedPart,
      hoveredPart
    );
    ctx.fillStyle = "#f8fafc";
    ctx.fillText("PRE 50Ω", 48, 66);

    this._drawBox(
      ctx,
      "main_cont",
      "Main Contactor",
      38,
      90,
      78,
      36,
      t.main_closed ? "#22c55e" : "#475569",
      focusedPart,
      hoveredPart
    );
    ctx.fillStyle = "#f8fafc";
    ctx.fillText("MAIN", 58, 112);

    // 8. STM32H743 Supervisor PCB (bottom-left)
    const supY = Math.max(138, h - 92);
    this._drawBox(
      ctx,
      "supervisor",
      "STM32H743 Supervisor",
      38,
      supY,
      78,
      42,
      t.fsm_state === 7 ? "#7f1d1d" : "#1e3a5f",
      focusedPart,
      hoveredPart
    );
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText("H743 SUP", 46, supY + 25);

    // 3. 1200V DC Link Cap Bank
    const capH = Math.max(80, h - 118);
    this._drawBox(
      ctx,
      "dc_link",
      "1200V DC Link Cap",
      138,
      46,
      46,
      capH,
      `rgba(56, 189, 248, ${Math.min(1, 0.22 + t.v_dc_in / 1200)})`,
      focusedPart,
      hoveredPart
    );
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`${t.v_dc_in.toFixed(0)}V`, 140, 39);

    // 4 & 5. SiC Power Cells #1 (0 deg) & #2 (180 deg)
    const cellColor = t.tj_c >= 105 ? "#ef4444" : t.tj_c >= 85 ? "#f59e0b" : "#3b6ea5";
    const cellW = Math.max(90, w - 320);
    this._drawBox(
      ctx,
      "cell1",
      "Power Cell #1 (0°)",
      208,
      46,
      cellW,
      58,
      t.pwm1_en ? cellColor : "#334155",
      focusedPart,
      hoveredPart
    );
    this._drawBox(
      ctx,
      "cell2",
      "Power Cell #2 (180°)",
      208,
      118,
      cellW,
      58,
      t.pwm2_en ? cellColor : "#334155",
      focusedPart,
      hoveredPart
    );
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(`CELL #1 (0°)  ${t.pwm1_en ? "PWM ON" : "OFF"}`, 218, 79);
    ctx.fillText(`CELL #2 (180°) ${t.pwm2_en ? "PWM ON" : "OFF"}`, 218, 151);

    // 7. 800V DC Output Busbar
    this._drawBox(
      ctx,
      "bus800",
      "800V DC Busbar",
      w - 76,
      46,
      38,
      capH,
      t.v_bus > 100 ? "#22c55e" : "#475569",
      focusedPart,
      hoveredPart
    );
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`${t.v_bus.toFixed(0)}V`, w - 78, 39);

    // 6. Rotating Fan Indicators
    const fx = w - 98;
    for (const fy of [75, 147]) {
      this.hitboxes.push({ id: "fans", label: "Cooling Fans", x: fx - 14, y: fy - 14, w: 28, h: 28 });
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(fanAngle);
      ctx.strokeStyle = focusedPart === "fans" || hoveredPart === "fans" ? "#38bdf8" : "#cbd5e1";
      ctx.lineWidth = focusedPart === "fans" ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.restore();
    }

    // Current-Flow Particles
    if (t.p_out_kw > 5) {
      ctx.fillStyle = "#38bdf8";
      for (let i = 0; i < 6; i++) {
        const u = (particleOffset + i / 6) % 1;
        const px = 186 + u * (w - 270);
        const py = i % 2 === 0 ? 75 : 147;
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // BKIN Arc-Flash Burst + Fault Beacon
    if (t.fsm_state === 7) {
      if (arcFlash > 0.05) {
        ctx.fillStyle = `rgba(254, 240, 138, ${arcFlash.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(w - 58, 118, 26, 0, Math.PI * 2);
        ctx.fill();
      }
      if (Math.floor(performance.now() / 220) % 2 === 0) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(w / 2, 12, 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
