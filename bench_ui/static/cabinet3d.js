// File: bench_ui/static/cabinet3d.js
// Responsibility: 3D WebGL (Three.js) and 2D fallback cabinet visualizer with interactive picking.
// Contract: Exposes CabinetView(container, canvas2d, modeEl, onSelectPart, tipEl) with update, setFocusedPart.
// Invariant: INVARIANT: Falls back gracefully to 2D canvas if WebGL/Three.js is unavailable.
import { Cabinet2DRenderer } from "/static/cabinet2d.js";

export class CabinetView {
  constructor(container, canvas2d, modeEl, onSelectPart = null, tipEl = null) {
    this.container = container;
    this.canvas2d = canvas2d;
    this.modeEl = modeEl;
    this.onSelectPart = onSelectPart;
    this.tipEl = tipEl;
    this.cutaway = true;
    this.is3D = false;
    this.tlm = null;
    this.fanAngle = 0;
    this.particleOffset = 0;
    this.arcFlash = 0;
    this.focusedPart = null;
    this.hoveredPart = null;
    this.pickables = [];
    this.renderer2d = new Cabinet2DRenderer(canvas2d, container);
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
      this._bind3DPicking(THREE);
      this.is3D = true;
      this.canvas2d.hidden = true;
      this.modeEl.textContent = "(3D)";
      if (this.focusedPart) this.setFocusedPart(this.focusedPart);

      window.addEventListener("resize", () => this._resize());
      if (typeof ResizeObserver !== "undefined") {
        this._ro = new ResizeObserver(() => this._resize());
        this._ro.observe(this.container);
      }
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
    this._bind2DPicking();
    const draw = () => {
      requestAnimationFrame(draw);
      const t = this.tlm;
      this.fanAngle += (((t && t.fan_speed_pct) ?? 100) / 100) * 0.25;
      if (t && t.p_out_kw > 5) {
        const kwNorm = Math.min(1.5, Math.max(0.1, t.p_out_kw / 600));
        this.particleOffset = (this.particleOffset + 0.015 * kwNorm) % 1;
      }
      this.arcFlash *= 0.92;
      this.renderer2d.draw(t, this.fanAngle, this.particleOffset, this.arcFlash, this.focusedPart, this.hoveredPart);
    };
    draw();
  }

  _addBox(THREE, dims, pos, color, partId = null, partLabel = null, extraMat = {}) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...dims),
      new THREE.MeshStandardMaterial({ color, ...extraMat })
    );
    mesh.position.set(...pos);
    if (partId) {
      mesh.userData = { partId, partLabel };
      this.pickables.push(mesh);
    }
    this.scene.add(mesh);
    return mesh;
  }

  _buildCabinet3D(THREE) {
    this.scene.add(new THREE.AmbientLight(0x8aa0b8, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(5, 8, 6);
    this.scene.add(dir);

    this._addBox(THREE, [3.5, 2.6, 1.8], [0, 1.3, 0], 0x1e2733, null, null, { metalness: 0.4, roughness: 0.6, wireframe: true });
    this.door = this._addBox(THREE, [3.45, 2.55, 0.06], [0, 1.3, 0.9], 0x263241, null, null, { transparent: true, opacity: 0.18 });
    this.preRelay = this._addBox(THREE, [0.36, 0.26, 0.32], [-1.12, 2.1, 0], 0x4b5563, "precharge", "PRE 50Ω Relay");
    this.mainCont = this._addBox(THREE, [0.46, 0.32, 0.36], [-1.12, 1.48, 0], 0x4b5563, "main_cont", "Main Contactor");
    this.supBoard = this._addBox(THREE, [0.48, 0.3, 0.28], [-1.12, 0.68, 0.08], 0x1e3a5f, "supervisor", "STM32H743 Supervisor");
    this.cell1Mesh = this._addBox(THREE, [0.9, 0.62, 1.05], [0.55, 1.85, 0], 0x3b6ea5, "cell1", "Power Cell #1 (0°)");
    this.cell2Mesh = this._addBox(THREE, [0.9, 0.62, 1.05], [0.55, 0.95, 0], 0x3b6ea5, "cell2", "Power Cell #2 (180°)");
    this.fan1 = this._addBox(THREE, [0.4, 0.06, 0.4], [0.55, 2.25, 0], 0x94a3b8, "fans", "Cooling Fans");
    this.fan2 = this._addBox(THREE, [0.4, 0.06, 0.4], [0.55, 1.35, 0], 0x94a3b8, "fans", "Cooling Fans");
    this.bus800Bar = this._addBox(THREE, [0.22, 1.35, 0.34], [1.36, 1.4, 0], 0x475569, "bus800", "800V DC Busbar");

    this.dcLinkBar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.95, 16), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x000000 }));
    this.dcLinkBar.position.set(-0.42, 1.5, 0);
    this.dcLinkBar.userData = { partId: "dc_link", partLabel: "1200V DC Link Cap" };
    this.pickables.push(this.dcLinkBar);

    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), new THREE.MeshStandardMaterial({ color: 0x334155, emissive: 0x000000 }));
    this.beacon.position.set(0, 2.75, 0);
    this.beacon.userData = { partId: "supervisor", partLabel: "Fault Beacon / Supervisor" };
    this.pickables.push(this.beacon);

    this.arcSphere = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 16), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0 }));
    this.arcSphere.position.set(1.32, 1.4, 0.2);

    this.focusOutline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
    this.focusOutline.visible = false;
    this.scene.add(this.dcLinkBar, this.beacon, this.arcSphere, this.focusOutline);

    this.particles = [];
    const pGeo = new THREE.SphereGeometry(0.05, 8, 8);
    const pMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(pGeo, pMat);
      this.scene.add(m);
      this.particles.push(m);
    }
  }

  _bind3DPicking(THREE) {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const el = this.renderer.domElement;
    let downX = 0;
    let downY = 0;
    const hitAt = (ev) => {
      const rect = el.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      ray.setFromCamera(ndc, this.camera);
      const hits = ray.intersectObjects(this.pickables, false);
      return hits.length ? hits[0].object.userData : null;
    };
    el.addEventListener("pointerdown", (ev) => { downX = ev.clientX; downY = ev.clientY; });
    el.addEventListener("pointermove", (ev) => {
      const hit = hitAt(ev);
      this.hoveredPart = hit ? hit.partId : null;
      el.style.cursor = hit ? "pointer" : "grab";
      this._setTip(hit ? `${hit.partLabel} — Click to inspect` : "");
    });
    el.addEventListener("pointerleave", () => { this.hoveredPart = null; this._setTip(""); });
    el.addEventListener("pointerup", (ev) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) >= 6) return;
      const hit = hitAt(ev);
      if (hit && this.onSelectPart) {
        this.setFocusedPart(hit.partId);
        this.onSelectPart(hit.partId);
      }
    });
  }

  _bind2DPicking() {
    const el = this.canvas2d;
    el.addEventListener("mousemove", (ev) => {
      const rect = el.getBoundingClientRect();
      const hit = this.renderer2d.hitTest(ev.clientX - rect.left, ev.clientY - rect.top);
      this.hoveredPart = hit ? hit.id : null;
      el.style.cursor = hit ? "pointer" : "default";
      this._setTip(hit ? `${hit.label} — Click to inspect` : "");
    });
    el.addEventListener("mouseleave", () => { this.hoveredPart = null; this._setTip(""); });
    el.addEventListener("click", (ev) => {
      const rect = el.getBoundingClientRect();
      const hit = this.renderer2d.hitTest(ev.clientX - rect.left, ev.clientY - rect.top);
      if (hit && this.onSelectPart) {
        this.setFocusedPart(hit.id);
        this.onSelectPart(hit.id);
      }
    });
  }

  _setTip(text) {
    if (!this.tipEl) return;
    this.tipEl.textContent = text;
    this.tipEl.hidden = !text;
  }

  setFocusedPart(partId) {
    this.focusedPart = partId || null;
    if (!this.is3D || !this.focusOutline) return;
    const target = this.pickables.find((m) => m.userData.partId === partId);
    if (!target) {
      this.focusOutline.visible = false;
      return;
    }
    const box = new this.THREE.Box3().setFromObject(target);
    const size = new this.THREE.Vector3();
    const center = new this.THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    this.focusOutline.position.copy(center);
    this.focusOutline.scale.set(size.x + 0.14, size.y + 0.14, size.z + 0.14);
    this.focusOutline.visible = true;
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
      this.bus800Bar.material.color.setHex(t.v_bus > 100 ? 0x22c55e : 0x475569);
      this.supBoard.material.color.setHex(t.fsm_state === 7 ? 0x7f1d1d : 0x1e3a5f);
      const glow = Math.min(1, t.v_dc_in / 1200);
      this.dcLinkBar.material.emissive.setRGB(0, 0.35 * glow, 0.7 * glow);
      const cHex = this._thermalColorHex(t.tj_c);
      this.cell1Mesh.material.color.setHex(t.pwm1_en ? cHex : 0x334155);
      this.cell2Mesh.material.color.setHex(t.pwm2_en ? cHex : 0x334155);
      const fanSpeed = (t.fan_speed_pct / 100) * 0.25;
      this.fan1.rotation.y += fanSpeed;
      this.fan2.rotation.y += fanSpeed;
      const faultFlash = t.fsm_state === 7 && Math.floor(performance.now() / 220) % 2 === 0;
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
}
