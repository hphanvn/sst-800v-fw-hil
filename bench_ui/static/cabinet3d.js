// File: bench_ui/static/cabinet3d.js
// Responsibility: 3D WebGL (Three.js) real-system SST cabinet visualizer, PBR lighting, camera presets, and 2D fallback.
// Contract: Exposes CabinetView(container, canvas2d, modeEl, onSelectPart, tipEl, labelsEl).
// Invariant: INVARIANT: Falls back gracefully to 2D canvas if WebGL/Three.js is unavailable.
import { Cabinet2DRenderer } from "/static/cabinet2d.js?v=3";
import { createCabinetTextures } from "/static/scene_textures.js?v=3";
import { buildChassisAndHvBay } from "/static/scene_parts_hv.js?v=3";
import { buildPowerCellsAndOutput } from "/static/scene_parts_cells.js?v=3";
import { buildSupervisorAndComms } from "/static/scene_parts_comms.js?v=3";

const CAM_PRESETS = {
  overview: { pos: [5.2, 3.1, 6.2], target: [0.1, 1.38, 0] },
  hv: { pos: [-2.9, 2.2, 3.3], target: [-1.1, 1.55, 0] },
  cells: { pos: [0.9, 1.85, 3.4], target: [0.38, 1.5, 0] },
  comms: { pos: [-1.8, 0.95, 2.7], target: [-0.95, 0.72, 0.3] },
  output: { pos: [3.6, 1.85, 3.3], target: [1.58, 1.32, 0] },
};

const PART_TO_CAM = {
  grid_in: "hv", precharge: "hv", main_cont: "hv", dc_link: "hv",
  cell1: "cells", cell2: "cells", g474_c1: "cells", g474_c2: "cells", fans: "cells",
  supervisor: "comms", fdcan_bus: "comms", bkin_bus: "comms",
  bus800: "output", bleeder: "output", gpu_rack: "output",
};

const LABEL_ANCHORS = [
  { key: "grid", pos: [-2.18, 2.55, 0.16], fmt: (t) => `1200V IN: ${t.v_dc_in.toFixed(0)}V` },
  { key: "pre", pos: [-1.44, 2.58, 0.14], fmt: (t) => `K_PRE: ${t.precharge_closed ? "CLOSED" : "OPEN"}` },
  { key: "main", pos: [-1.44, 1.32, 0.42], fmt: (t) => `K_MAIN: ${t.main_closed ? "CLOSED" : "OPEN"}` },
  { key: "c1", pos: [0.36, 2.38, 0.58], fmt: (t) => `CELL #1 (0°): ${t.i_cell1.toFixed(0)}A` },
  { key: "c2", pos: [0.36, 1.38, 0.58], fmt: (t) => `CELL #2 (180°): ${t.i_cell2.toFixed(0)}A` },
  { key: "sup", pos: [-1.42, 0.22, 0.44], fmt: (t) => `H743: ${t.fsm_state_name}` },
  { key: "can", pos: [-0.35, 0.48, 0.68], fmt: (_t, g) => `FDCAN: ${g && g.can_cut ? "CUT!" : "0x100/201/202"}` },
  { key: "bus", pos: [1.95, 2.15, 0.2], fmt: (t) => `800V GPU: ${t.p_out_kw.toFixed(0)}kW` },
];

export class CabinetView {
  constructor(container, canvas2d, modeEl, onSelectPart = null, tipEl = null, labelsEl = null) {
    this.container = container; this.canvas2d = canvas2d; this.modeEl = modeEl;
    this.onSelectPart = onSelectPart; this.tipEl = tipEl; this.labelsEl = labelsEl;
    this.cutaway = true; this.labelsVisible = false; this.is3D = false;
    this.tlm = null; this.toggles = {}; this.camGoal = null;
    this.fanAngle = 0; this.particleOffset = 0; this.canOffset = 0; this.arcFlash = 0;
    this.focusedPart = null; this.hoveredPart = null; this.pickables = []; this.labelNodes = [];
    this.renderer2d = new Cabinet2DRenderer(canvas2d, container);
    if (this.labelsEl) {
      this.labelsEl.innerHTML = "";
      this.labelsEl.hidden = true;
      this.labelNodes = LABEL_ANCHORS.map((a) => {
        const span = document.createElement("span"); span.className = "cab-3d-lbl";
        this.labelsEl.appendChild(span); return { anchor: a, el: span };
      });
    }
    this._init3DOrFallback();
  }

  async _init3DOrFallback() {
    try {
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("CDN timeout")), 4500));
      const [THREE, { OrbitControls }] = await Promise.race([Promise.all([import("three"), import("three/addons/controls/OrbitControls.js")]), timeout]);
      this.THREE = THREE; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0c1118);
      const w = Math.max(this.container.clientWidth, 300), h = Math.max(this.container.clientHeight, 240);
      this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100); this.camera.position.set(...CAM_PRESETS.overview.pos);
      this.renderer = new THREE.WebGLRenderer({ antialias: true }); this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.24;
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.container.insertBefore(this.renderer.domElement, this.canvas2d);

      try {
        const { RoomEnvironment } = await import("three/addons/environments/RoomEnvironment.js");
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
      } catch (envErr) { console.warn("RoomEnvironment unavailable, using direct lighting:", envErr); }

      this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true;
      this.controls.target.set(...CAM_PRESETS.overview.target);
      this.controls.addEventListener("start", () => { this.camGoal = null; });

      this.scene.add(new THREE.HemisphereLight(0xdbeafe, 0x263242, 1.05));
      const keyLight = new THREE.DirectionalLight(0xffffff, 1.35); keyLight.position.set(5, 8, 6);
      keyLight.castShadow = true; keyLight.shadow.mapSize.set(1024, 1024);
      const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.55); fillLight.position.set(-3, 4, 5);
      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.35); rimLight.position.set(-5, 3, -5);
      this.scene.add(keyLight, fillLight, rimLight);

      const textures = createCabinetTextures(THREE);
      this.hv = buildChassisAndHvBay(THREE, this.scene, this.pickables, textures);
      this.pwr = buildPowerCellsAndOutput(THREE, this.scene, this.pickables, textures);
      this.comms = buildSupervisorAndComms(THREE, this.scene, this.pickables, textures);
      this.focusOutline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
      this.focusOutline.visible = false; this.scene.add(this.focusOutline);

      this._bind3DPicking(THREE); this.is3D = true; this.canvas2d.hidden = true; this.modeEl.textContent = "(3D PBR)";
      if (this.focusedPart) this.setFocusedPart(this.focusedPart);
      window.addEventListener("resize", () => this._resize());
      if (typeof ResizeObserver !== "undefined") { this._ro = new ResizeObserver(() => this._resize()); this._ro.observe(this.container); }
      const tick = () => { requestAnimationFrame(tick); this._animate3D(); };
      tick();
    } catch (_err) { this._activate2DFallback(); }
  }

  _activate2DFallback() {
    this.is3D = false; this.canvas2d.hidden = false;
    if (this.labelsEl) this.labelsEl.hidden = true;
    this.modeEl.textContent = "(2D Cutaway Fallback)";
    const el = this.canvas2d;
    el.addEventListener("mousemove", (ev) => {
      const r = el.getBoundingClientRect(), hit = this.renderer2d.hitTest(ev.clientX - r.left, ev.clientY - r.top);
      this.hoveredPart = hit ? hit.id : null; el.style.cursor = hit ? "pointer" : "default";
      this._setTip(hit ? `${hit.label} — Click for live telemetry` : "");
    });
    el.addEventListener("mouseleave", () => { this.hoveredPart = null; this._setTip(""); });
    el.addEventListener("click", (ev) => {
      const r = el.getBoundingClientRect(), hit = this.renderer2d.hitTest(ev.clientX - r.left, ev.clientY - r.top);
      if (hit && this.onSelectPart) { this.setFocusedPart(hit.id); this.onSelectPart(hit.id); }
    });
    const draw = () => {
      requestAnimationFrame(draw);
      const t = this.tlm;
      this.fanAngle += (((t && t.fan_speed_pct) ?? 100) / 100) * 0.25;
      if (t && t.p_out_kw > 5) this.particleOffset = (this.particleOffset + 0.014 * Math.min(1.5, Math.max(0.1, t.p_out_kw / 600))) % 1;
      this.arcFlash *= 0.92;
      this.renderer2d.draw(t, this.fanAngle, this.particleOffset, this.arcFlash, this.focusedPart, this.hoveredPart);
    };
    draw();
  }

  _bind3DPicking(THREE) {
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), el = this.renderer.domElement;
    let downX = 0, downY = 0;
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
      this._setTip(hit ? `${hit.partLabel} — Click for live telemetry` : "");
    });
    el.addEventListener("pointerleave", () => { this.hoveredPart = null; this._setTip(""); });
    el.addEventListener("pointerup", (ev) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) >= 6) return;
      const hit = hitAt(ev);
      if (hit && this.onSelectPart) { this.setFocusedPart(hit.partId); this.onSelectPart(hit.partId); }
    });
  }

  _setTip(text) { if (this.tipEl) { this.tipEl.textContent = text; this.tipEl.hidden = !text; } }

  setFocusedPart(partId) {
    this.focusedPart = partId || null;
    if (!this.is3D || !this.focusOutline) return;
    const target = this.pickables.find((m) => m.userData.partId === partId);
    if (!target) { this.focusOutline.visible = false; return; }
    const box = new this.THREE.Box3().setFromObject(target);
    const size = new this.THREE.Vector3(), center = new this.THREE.Vector3();
    box.getSize(size); box.getCenter(center);
    this.focusOutline.position.copy(center);
    this.focusOutline.scale.set(size.x + 0.14, size.y + 0.14, size.z + 0.14);
    this.focusOutline.visible = true;
  }

  focusPartWithCamera(partId) {
    this.setFocusedPart(partId);
    const preset = PART_TO_CAM[partId];
    if (preset) this.setCameraPreset(preset);
  }

  _resize() {
    if (!this.is3D) return;
    const w = Math.max(this.container.clientWidth, 300), h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
  }

  setCutaway(on) { this.cutaway = on; if (this.hv && this.hv.door) this.hv.door.material.opacity = on ? 0.14 : 0.85; }
  setLabelsVisible(on) { this.labelsVisible = on; if (this.labelsEl) this.labelsEl.hidden = !on || !this.is3D; }

  setCameraPreset(name) {
    const p = CAM_PRESETS[name] || CAM_PRESETS.overview;
    if (!this.is3D || !this.THREE) return;
    this.camGoal = { pos: new this.THREE.Vector3(...p.pos), target: new this.THREE.Vector3(...p.target) };
  }
  resetCamera() { this.setCameraPreset("overview"); }

  update(tlm, toggles = {}) {
    this.tlm = tlm; this.toggles = toggles || {};
    if (tlm && tlm.bkin_trip_latency_ns > 0 && tlm.fsm_state === 7) this.arcFlash = Math.max(this.arcFlash, 0.85);
  }

  _moveOrbs(orbs, curve, offset, active, reverse = false) {
    for (let i = 0; i < orbs.length; i++) {
      orbs[i].visible = active;
      if (!active) continue;
      const u = (offset + i / orbs.length) % 1;
      orbs[i].position.copy(curve.getPointAt(reverse ? 1 - u : u));
    }
  }

  _updateLabels(t) {
    if (!this.labelsEl || !this.labelsVisible || !t) return;
    const w = this.container.clientWidth, h = this.container.clientHeight, v = new this.THREE.Vector3();
    for (const item of this.labelNodes) {
      v.set(...item.anchor.pos).project(this.camera);
      const vis = v.z < 1 && v.x > -0.95 && v.x < 0.95 && v.y > -0.95 && v.y < 0.95;
      item.el.hidden = !vis;
      if (!vis) continue;
      item.el.style.transform = `translate(${((v.x * 0.5 + 0.5) * w).toFixed(0)}px, ${((-v.y * 0.5 + 0.5) * h).toFixed(0)}px)`;
      item.el.textContent = item.anchor.fmt(t, this.toggles);
    }
  }

  _animate3D() {
    if (this.camGoal) {
      this.camera.position.lerp(this.camGoal.pos, 0.14);
      this.controls.target.lerp(this.camGoal.target, 0.14);
      if (this.camera.position.distanceTo(this.camGoal.pos) < 0.02 && this.controls.target.distanceTo(this.camGoal.target) < 0.02) {
        this.camera.position.copy(this.camGoal.pos); this.controls.target.copy(this.camGoal.target); this.camGoal = null;
      }
    }
    this.controls.update();
    const t = this.tlm;
    if (t && this.hv && this.pwr && this.comms) {
      const hv = this.hv, pwr = this.pwr, cm = this.comms;
      const isFault = t.fsm_state === 7, isActive = t.fsm_state === 5, isWarn = t.fsm_state === 6 || t.fsm_state === 3 || t.fsm_state === 4;
      hv.stackGreen.emissive.setHex(isActive ? 0x22c55e : 0x000000);
      hv.stackAmber.emissive.setHex(isWarn ? 0xf59e0b : 0x000000);
      hv.stackRed.emissive.setHex(isFault && Math.floor(performance.now() / 220) % 2 === 0 ? 0xef4444 : 0x000000);
      hv.preArmature.position.y = t.precharge_closed ? 2.22 : 2.3;
      hv.preCoilLed.emissive.setHex(t.precharge_closed ? 0x22c55e : 0x000000);
      hv.preResMat.emissive.setHex(t.fsm_state === 3 ? 0xea580c : 0x000000);
      hv.mainArmature.position.y = t.main_closed ? 1.75 : 1.84;
      hv.mainCoilLed.emissive.setHex(t.main_closed ? 0x22c55e : 0x000000);
      const glow = Math.min(1, t.v_dc_in / 1200);
      hv.dcLinkGlowMat.emissive.setRGB(0, 0.45 * glow, 0.85 * glow);

      const tjHex = t.tj_c >= 105 ? 0xef4444 : (t.tj_c >= 85 ? 0xf59e0b : 0x64748b);
      const coilGlow = Math.min(0.6, t.p_out_kw / 1200);
      pwr.cells.forEach((c, idx) => {
        c.hsMat.color.setHex(tjHex);
        c.coilMat.emissive.setRGB(coilGlow, coilGlow * 0.35, 0);
        c.pwmLed.emissive.setHex((idx === 0 ? t.pwm1_en : t.pwm2_en) ? 0x22c55e : 0x000000);
        c.bkinLed.emissive.setHex(isFault && t.bkin_trip_latency_ns > 0 ? 0xef4444 : 0x000000);
        c.rotor.rotation.y += (t.fan_speed_pct / 100) * 0.28;
      });
      pwr.bus800Mat.color.setHex(t.v_bus > 100 ? 0x22c55e : 0x475569);
      pwr.bleederMat.emissive.setHex(isFault && t.v_bus >= 50 ? 0xea580c : 0x000000);
      const loadRatio = Math.max(0.05, Math.min(1, t.p_out_kw / 1000));
      pwr.gpuLoadBar.scale.y = loadRatio; pwr.gpuLoadBar.position.y = 0.45 + 0.7 * loadRatio;
      this.arcFlash *= 0.92; pwr.arcSphere.material.opacity = isFault ? this.arcFlash : 0;

      cm.supBoardMat.emissive.setHex(isFault ? 0x3b0d0d : 0x000000);
      cm.bankALed.emissive.setHex(t.active_bank === 0 ? 0x22c55e : 0x000000);
      cm.bankBLed.emissive.setHex(t.active_bank === 1 ? 0x22c55e : 0x000000);
      cm.wwdgLeds[0].emissive.setHex((t.wwdg_mask & 1) ? 0x22c55e : 0xef4444);
      cm.wwdgLeds[1].emissive.setHex((t.wwdg_mask & 2) ? 0x22c55e : 0xef4444);
      cm.wwdgLeds[2].emissive.setHex((t.wwdg_mask & 4) ? 0x22c55e : 0xef4444);
      cm.bkinWireMat.emissive.setHex(isFault && t.bkin_trip_latency_ns > 0 ? 0xef4444 : 0x000000);
      cm.contDriveMat.emissive.setHex(t.precharge_closed || t.main_closed ? 0xd97706 : 0x000000);

      const canCut = Boolean(this.toggles.can_cut) || (t.fault_flags & 8) !== 0;
      const cell2Dead = Boolean(this.toggles.kill_cell2) || (t.fault_flags & 2048) !== 0;
      cm.canBusMat.color.setHex(canCut ? 0xef4444 : 0x0ea5e9);
      cm.canCell2Mat.color.setHex(canCut || cell2Dead ? 0xef4444 : 0x0ea5e9);

      this.particleOffset = (this.particleOffset + 0.015 * Math.min(1.5, Math.max(0.05, t.p_out_kw / 600))) % 1;
      this.canOffset = (this.canOffset + 0.025) % 1;
      this._moveOrbs(cm.pwrOrbs1, cm.pwrCurve1, this.particleOffset, t.p_out_kw > 5 && t.pwm1_en);
      this._moveOrbs(cm.pwrOrbs2, cm.pwrCurve2, this.particleOffset, t.p_out_kw > 5 && t.pwm2_en);
      this._moveOrbs(cm.canTxOrbs, cm.canCurve1, this.canOffset, !canCut);
      this._moveOrbs(cm.canRx1Orbs, cm.canCurve1, this.canOffset, !canCut, true);
      this._moveOrbs(cm.canRx2Orbs, cm.canCurve2, this.canOffset, !canCut && !cell2Dead, true);
      this._moveOrbs(cm.scadaOrbs, cm.scadaCurve, this.canOffset, true);
      this._updateLabels(t);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
