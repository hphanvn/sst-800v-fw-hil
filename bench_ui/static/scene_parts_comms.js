// File: bench_ui/static/scene_parts_comms.js
// Responsibility: Builds STM32H743 Supervisor PCB on standoffs, FDCAN/BKIN/SCADA harnesses, and animated orbs.
// Contract: Exports buildSupervisorAndComms(THREE, scene, pickables, textures) returning LED, wire, and orb refs.
// Invariant: INVARIANT: Signal paths match physical architecture (H743 <-> G474 FDCAN, HW BKIN, SCADA WS).

function mkMat(THREE, color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    map: opts.map ?? null,
    metalness: opts.metalness ?? 0.35,
    roughness: opts.roughness ?? 0.48,
    emissive: opts.emissive ?? 0x000000,
  });
}

function addM(THREE, parent, geo, mat, pos, partId = null, partLabel = null, pickables = null) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  if (partId && pickables) {
    m.userData = { partId, partLabel };
    pickables.push(m);
  }
  parent.add(m);
  return m;
}

function addTube(THREE, scene, pts, radius, mat, partId = null, partLabel = null, pickables = null) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 8, false), mat);
  if (partId && pickables) {
    mesh.userData = { partId, partLabel };
    pickables.push(mesh);
  }
  scene.add(mesh);
  return curve;
}

function makeOrbs(THREE, scene, count, radius, color) {
  const geo = new THREE.SphereGeometry(radius, 8, 8);
  const mat = new THREE.MeshBasicMaterial({ color });
  const list = [];
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.visible = false;
    scene.add(m);
    list.push(m);
  }
  return list;
}

export function buildSupervisorAndComms(THREE, scene, pickables, textures = {}) {
  // LV Compartment: STM32H743 Supervisor PCB on 4 brass standoffs
  const brassMat = mkMat(THREE, 0xd97706, { metalness: 0.85, roughness: 0.28 });
  const pinMat = mkMat(THREE, 0xcbd5e1, { metalness: 0.88, roughness: 0.25 });
  for (const sx of [-1.74, -1.1]) {
    for (const sy of [0.34, 0.82]) {
      addM(THREE, scene, new THREE.CylinderGeometry(0.016, 0.016, 0.08, 8), brassMat, [sx, sy, 0.31]);
    }
  }

  const supBoardMat = mkMat(THREE, 0xffffff, { map: textures.pcbH743 || null, metalness: 0.22, roughness: 0.48 });
  addM(THREE, scene, new THREE.BoxGeometry(0.76, 0.56, 0.04), supBoardMat, [-1.42, 0.58, 0.36], "supervisor", "STM32H743 Supervisor PCB (1 ms)", pickables);
  // LQFP-176 CPU with gull-wing pin skirt + QSPI Black-Box Flash + Isolated FDCAN1 + RJ45 + Terminal Block
  addM(THREE, scene, new THREE.BoxGeometry(0.21, 0.21, 0.015), pinMat, [-1.42, 0.58, 0.388]);
  addM(THREE, scene, new THREE.BoxGeometry(0.17, 0.17, 0.03), mkMat(THREE, 0x0f172a), [-1.42, 0.58, 0.4], "supervisor", "STM32H743 Cortex-M7 MCU", pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.1, 0.08, 0.03), mkMat(THREE, 0x334155), [-1.62, 0.46, 0.4], "supervisor", "600-Cycle Black-Box Flash", pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.1, 0.08, 0.03), mkMat(THREE, 0x334155), [-1.22, 0.46, 0.4], "fdcan_bus", "ISO FDCAN1 Transceiver", pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.11, 0.11, 0.08), mkMat(THREE, 0x94a3b8, { metalness: 0.85 }), [-1.66, 0.72, 0.41], "supervisor", "SCADA Ethernet / WebSocket Link", pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.14, 0.045, 0.05), mkMat(THREE, 0x15803d), [-1.18, 0.38, 0.4]);

  // Dual-Bank A / B LEDs + 3x WWDG LEDs (ISR, FSM, COMMS)
  const bankALed = mkMat(THREE, 0x22c55e, { emissive: 0x16a34a });
  const bankBLed = mkMat(THREE, 0x334155, { emissive: 0x000000 });
  addM(THREE, scene, new THREE.SphereGeometry(0.024, 10, 10), bankALed, [-1.52, 0.74, 0.4]);
  addM(THREE, scene, new THREE.SphereGeometry(0.024, 10, 10), bankBLed, [-1.44, 0.74, 0.4]);
  const wwdgLeds = [0, 1, 2].map((i) => {
    const mat = mkMat(THREE, 0x22c55e, { emissive: 0x000000 });
    addM(THREE, scene, new THREE.SphereGeometry(0.022, 10, 10), mat, [-1.28 + i * 0.07, 0.74, 0.4]);
    return mat;
  });

  // Physical FDCAN Twisted-Pair Bus routed via vertical trunking duct
  const canBusMat = mkMat(THREE, 0x0ea5e9, { emissive: 0x0369a1 });
  const canCell2Mat = mkMat(THREE, 0x0ea5e9, { emissive: 0x0369a1 });
  const canCurve1 = addTube(
    THREE, scene, [[-1.18, 0.44, 0.42], [-0.34, 0.48, 0.62], [-0.34, 1.98, 0.62], [0.16, 1.95, 0.6]],
    0.015, canBusMat, "fdcan_bus", "FDCAN1 Bus (0x100 / 0x201)", pickables
  );
  const canCurve2 = addTube(
    THREE, scene, [[-1.18, 0.44, 0.42], [-0.34, 0.48, 0.62], [-0.34, 0.98, 0.62], [0.16, 0.97, 0.6]],
    0.015, canCell2Mat, "fdcan_bus", "FDCAN1 Bus (0x100 / 0x202)", pickables
  );

  // Hardware BKIN Trip Wire (800V Bus CT -> G474 BKIN pins)
  const bkinWireMat = mkMat(THREE, 0x7f1d1d, { emissive: 0x000000 });
  addTube(THREE, scene, [[1.46, 1.54, 0.3], [0.95, 1.98, 0.56], [0.56, 2.12, 0.6]], 0.013, bkinWireMat, "bkin_bus", "Hardware BKIN Trip Wire (<=500 ns)", pickables);
  addTube(THREE, scene, [[1.46, 1.54, 0.3], [0.95, 1.1, 0.56], [0.56, 1.14, 0.6]], 0.013, bkinWireMat, "bkin_bus", "Hardware BKIN Trip Wire (<=500 ns)", pickables);

  // Contactor Drive Wire + SCADA Ethernet Uplink Cable
  const contDriveMat = mkMat(THREE, 0x64748b, { emissive: 0x000000 });
  addTube(THREE, scene, [[-1.42, 0.84, 0.38], [-1.42, 1.54, 0.38], [-1.42, 2.12, 0.38]], 0.012, contDriveMat);
  const scadaLinkLed = mkMat(THREE, 0x38bdf8, { emissive: 0x0284c7 });
  const scadaCurve = addTube(THREE, scene, [[-1.66, 0.78, 0.42], [-1.85, 1.85, 0.46], [-1.85, 2.95, 0.2]], 0.014, scadaLinkLed, "supervisor", "SCADA 50 Hz Telemetry Uplink", pickables);

  // Main Power Flow Curves (1200V -> DC Link -> Cells -> 800V -> GPU)
  const pwrCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.15, 2.15, 0.16), new THREE.Vector3(-1.44, 1.72, 0.12),
    new THREE.Vector3(-0.66, 1.92, 0.32), new THREE.Vector3(0.36, 2.02, 0.1),
    new THREE.Vector3(1.46, 2.02, 0.16), new THREE.Vector3(2.15, 1.65, 0.05),
  ]);
  const pwrCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.15, 2.15, 0.16), new THREE.Vector3(-1.44, 1.52, 0.12),
    new THREE.Vector3(-0.66, 1.15, 0.32), new THREE.Vector3(0.36, 1.04, 0.1),
    new THREE.Vector3(1.46, 1.08, 0.16), new THREE.Vector3(2.15, 1.05, 0.05),
  ]);

  return {
    supBoardMat, bankALed, bankBLed, wwdgLeds, bkinWireMat, canBusMat, canCell2Mat, contDriveMat, scadaLinkLed,
    canCurve1, canCurve2, scadaCurve, pwrCurve1, pwrCurve2,
    pwrOrbs1: makeOrbs(THREE, scene, 7, 0.044, 0x38bdf8),
    pwrOrbs2: makeOrbs(THREE, scene, 7, 0.044, 0x38bdf8),
    canTxOrbs: makeOrbs(THREE, scene, 4, 0.028, 0x38bdf8),
    canRx1Orbs: makeOrbs(THREE, scene, 3, 0.028, 0x4ade80),
    canRx2Orbs: makeOrbs(THREE, scene, 3, 0.028, 0xc084fc),
    scadaOrbs: makeOrbs(THREE, scene, 3, 0.028, 0x60a5fa),
  };
}
