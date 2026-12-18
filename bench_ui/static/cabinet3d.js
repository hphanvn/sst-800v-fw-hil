// File: bench_ui/static/cabinet3d.js
// Responsibility: 3D WebGL (Three.js) and 2D fallback cabinet visualizer for MV-SST-800V.
// Contract: Exposes CabinetView(container, canvas2d, modeEl) with update(t), setCutaway(), resetCamera().
// Invariant: INVARIANT: Falls back gracefully to 2D canvas if WebGL/Three.js is unavailable.
export class CabinetView {
  constructor(container, canvas2d, modeEl) {
    this.container = container;
    this.canvas2d = canvas2d;
    this.modeEl = modeEl;
    this.cutaway = true;
    this.is3D = false;
    this.tlm = null;
    this.fanAngle = 0;
    this.particleOffset = 0;
    this.arcFlash = 0;
    this._init3DOrFallback();
  }

  async _init3DOrFallback() {
    try {
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("CDN timeout")), 2500));
      const [THREE, { OrbitControls }] = await Promise.race([
        Promise.all([import("three"), import("three/addons/controls/OrbitControls.js")]),
        timeout,
      ]);
      this.THREE = THREE;
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0e131a);

      const w = Math.max(this.container.clientWidth, 300);
      const h = Math.max(this.container.clientHeight, 240);
      this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
      this.camera.position.set(4.8, 3.2, 5.8);

      this.renderer = new THREE.WebGLRenderer({ antialias: true });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.container.insertBefore(this.renderer.domElement, this.canvas2d);

      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.target.set(0, 1.2, 0);

      this._buildCabinet3D(THREE);
      this.is3D = true;
      this.canvas2d.hidden = true;
      this.modeEl.textContent = "(3D)";

      window.addEventListener("resize", () => this._resize());
      const tick = () => {
        requestAnimationFrame(tick);
        this._animate3D();
      };
      tick();
    } catch (_err) {
      this._activate2DFallback();
    }
  }

  _activate2DFallback() {
    this.is3D = false;
    this.canvas2d.hidden = false;
    this.modeEl.textContent = "(2D Cutaway Fallback)";
    const draw = () => {
      requestAnimationFrame(draw);
      this._draw2D();
    };
    draw();
  }

  _buildCabinet3D(THREE) {
    this.scene.add(new THREE.AmbientLight(0x8aa0b8, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(5, 8, 6);
    this.scene.add(dir);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 2.6, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x1e2733, metalness: 0.4, roughness: 0.6, wireframe: true })
    );
    frame.position.set(0, 1.3, 0);
    this.scene.add(frame);

    this.door = new THREE.Mesh(
      new THREE.BoxGeometry(3.35, 2.55, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x263241, transparent: true, opacity: 0.25 })
    );
    this.door.position.set(0, 1.3, 0.9);
    this.scene.add(this.door);

    this.preRelay = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.25, 0.3), new THREE.MeshStandardMaterial({ color: 0x4b5563 }));
    this.preRelay.position.set(-1.1, 2.1, 0);
    this.mainCont = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.35), new THREE.MeshStandardMaterial({ color: 0x4b5563 }));
    this.mainCont.position.set(-1.1, 1.5, 0);
    this.dcLinkBar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x000000 }));
    this.dcLinkBar.position.set(-0.4, 1.8, 0);

    this.cell1Mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 1.1), new THREE.MeshStandardMaterial({ color: 0x3b6ea5 }));
    this.cell1Mesh.position.set(0.65, 1.85, 0);
    this.cell2Mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 1.1), new THREE.MeshStandardMaterial({ color: 0x3b6ea5 }));
    this.cell2Mesh.position.set(0.65, 0.95, 0);

    this.fan1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.4), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
    this.fan1.position.set(0.65, 2.25, 0);
    this.fan2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.4), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
    this.fan2.position.set(0.65, 1.35, 0);

    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), new THREE.MeshStandardMaterial({ color: 0x334155, emissive: 0x000000 }));
    this.beacon.position.set(0, 2.75, 0);

    this.arcSphere = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 16), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0 }));
    this.arcSphere.position.set(1.25, 1.4, 0.2);

    this.particles = [];
    const pGeo = new THREE.SphereGeometry(0.05, 8, 8);
    const pMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(pGeo, pMat);
      this.scene.add(m);
      this.particles.push(m);
    }

    this.scene.add(this.preRelay, this.mainCont, this.dcLinkBar, this.cell1Mesh, this.cell2Mesh, this.fan1, this.fan2, this.beacon, this.arcSphere);
  }

  _resize() {
    if (!this.is3D) return;
    const w = Math.max(this.container.clientWidth, 300);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setCutaway(on) {
    this.cutaway = on;
    if (this.door) this.door.material.opacity = on ? 0.18 : 0.85;
  }

  resetCamera() {
    if (!this.is3D) return;
    this.camera.position.set(4.8, 3.2, 5.8);
    this.controls.target.set(0, 1.2, 0);
    this.controls.update();
  }

  update(tlm) {
    this.tlm = tlm;
    if (tlm && tlm.bkin_trip_latency_ns > 0 && tlm.fsm_state === 7) {
      this.arcFlash = Math.max(this.arcFlash, 0.8);
    }
  }

  _thermalColorHex(tj) {
    if (tj >= 105) return 0xef4444;
    if (tj >= 85) return 0xf59e0b;
    return 0x3b6ea5;
  }

  _animate3D() {
    this.controls.update();
    const t = this.tlm;
    if (t) {
      this.preRelay.material.color.setHex(t.precharge_closed ? 0x22c55e : 0x4b5563);
      this.mainCont.material.color.setHex(t.main_closed ? 0x22c55e : 0x4b5563);
      const glow = Math.min(1, t.v_dc_in / 1200);
      this.dcLinkBar.material.emissive.setRGB(0, 0.35 * glow, 0.7 * glow);

      const cHex = this._thermalColorHex(t.tj_c);
      this.cell1Mesh.material.color.setHex(t.pwm1_en ? cHex : 0x334155);
      this.cell2Mesh.material.color.setHex(t.pwm2_en ? cHex : 0x334155);

      const fanSpeed = (t.fan_speed_pct / 100) * 0.25;
      this.fan1.rotation.y += fanSpeed;
      this.fan2.rotation.y += fanSpeed;

      const faultFlash = t.fsm_state === 7 && (Math.floor(performance.now() / 220) % 2 === 0);
      this.beacon.material.emissive.setHex(faultFlash ? 0xef4444 : 0x000000);

      this.arcFlash *= 0.92;
      this.arcSphere.material.opacity = t.fsm_state === 7 ? this.arcFlash : 0;

      const kwNorm = Math.min(1.5, Math.max(0.05, t.p_out_kw / 600));
      this.particleOffset = (this.particleOffset + 0.015 * kwNorm) % 1;
      for (let i = 0; i < this.particles.length; i++) {
        const u = (this.particleOffset + i / this.particles.length) % 1;
        this.particles[i].visible = t.p_out_kw > 5;
        this.particles[i].position.set(-1.3 + u * 2.8, i % 2 === 0 ? 1.85 : 0.95, 0.58);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  _draw2D() {
    const c = this.canvas2d;
    const rect = this.container.getBoundingClientRect();
    if (c.width !== Math.floor(rect.width) || c.height !== Math.floor(rect.height)) {
      c.width = Math.max(300, Math.floor(rect.width));
      c.height = Math.max(200, Math.floor(rect.height));
    }
    const ctx = c.getContext("2d");
    const w = c.width, h = c.height;
    ctx.fillStyle = "#0e131a";
    ctx.fillRect(0, 0, w, h);

    const t = this.tlm || { v_dc_in: 0, v_bus: 0, tj_c: 45, precharge_closed: false, main_closed: false, pwm1_en: false, pwm2_en: false, p_out_kw: 0, fsm_state: 2 };
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, w - 48, h - 64);

    // Precharge & Main Contactors
    ctx.fillStyle = t.precharge_closed ? "#22c55e" : "#475569";
    ctx.fillRect(46, 56, 74, 34);
    ctx.fillStyle = t.main_closed ? "#22c55e" : "#475569";
    ctx.fillRect(46, 110, 74, 38);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "11px monospace";
    ctx.fillText("PRE 50Ω", 54, 77);
    ctx.fillText("MAIN", 64, 133);

    // DC Link Cap
    ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(1, 0.2 + t.v_dc_in / 1200)})`;
    ctx.fillRect(150, 56, 48, h - 130);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`${t.v_dc_in.toFixed(0)}V`, 154, 48);

    // SiC Power Cells + Fans
    const cellColor = t.tj_c >= 105 ? "#ef4444" : (t.tj_c >= 85 ? "#f59e0b" : "#3b6ea5");
    ctx.fillStyle = t.pwm1_en ? cellColor : "#334155";
    ctx.fillRect(230, 56, w - 340, 62);
    ctx.fillStyle = t.pwm2_en ? cellColor : "#334155";
    ctx.fillRect(230, 134, w - 340, 62);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(`CELL #1 (0°)  ${t.pwm1_en ? "PWM ON" : "OFF"}`, 244, 92);
    ctx.fillText(`CELL #2 (180°) ${t.pwm2_en ? "PWM ON" : "OFF"}`, 244, 170);

    // 800V DC Output Busbar
    ctx.fillStyle = t.v_bus > 100 ? "#22c55e" : "#475569";
    ctx.fillRect(w - 92, 56, 40, h - 130);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`${t.v_bus.toFixed(0)}V`, w - 92, 48);

    // Rotating Fan Indicators
    this.fanAngle += ((t.fan_speed_pct ?? 100) / 100) * 0.25;
    for (const fy of [87, 165]) {
      const fx = w - 126;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(this.fanAngle);
      ctx.strokeStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(10, 0);
      ctx.moveTo(0, -10); ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.restore();
    }

    // Current-Flow Particles
    if (t.p_out_kw > 5) {
      const kwNorm = Math.min(1.5, Math.max(0.1, t.p_out_kw / 600));
      this.particleOffset = (this.particleOffset + 0.015 * kwNorm) % 1;
      ctx.fillStyle = "#38bdf8";
      for (let i = 0; i < 6; i++) {
        const u = (this.particleOffset + i / 6) % 1;
        const px = 198 + u * (w - 295);
        const py = i % 2 === 0 ? 87 : 165;
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // BKIN Arc-Flash Burst + Fault Beacon
    if (t.fsm_state === 7) {
      this.arcFlash *= 0.92;
      if (this.arcFlash > 0.05) {
        ctx.fillStyle = `rgba(254, 240, 138, ${this.arcFlash.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(w - 72, 125, 28, 0, Math.PI * 2);
        ctx.fill();
      }
      if (Math.floor(performance.now() / 220) % 2 === 0) {
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(w / 2, 14, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
