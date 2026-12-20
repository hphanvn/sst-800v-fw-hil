// File: bench_ui/static/scene_parts_cells.js
// Responsibility: Builds dual 500 kW SiC DAB Power Cells, slide-out trays, HF transformers, 800 V bus, and GPU rack.
// Contract: Exports buildPowerCellsAndOutput(THREE, scene, pickables, textures) returning animated hardware refs.
// Invariant: INVARIANT: Cell #1 (0 deg) and Cell #2 (180 deg) expose distinct partIds for inspector targeting.

function mkMat(THREE, color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    map: opts.map ?? null,
    metalness: opts.metalness ?? 0.45,
    roughness: opts.roughness ?? 0.42,
    emissive: opts.emissive ?? 0x000000,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1.0,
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

function buildOneCell(THREE, scene, pickables, yCenter, idx, textures) {
  const cellId = idx === 1 ? "cell1" : "cell2";
  const mcuId = idx === 1 ? "g474_c1" : "g474_c2";
  const label = idx === 1 ? "Power Cell #1 (500 kW, 0°)" : "Power Cell #2 (500 kW, 180°)";
  const mcuLabel = idx === 1 ? "STM32G474 Controller #1 (20 us)" : "STM32G474 Controller #2 (20 us)";

  const trayMat = mkMat(THREE, 0x334155, { metalness: 0.72, roughness: 0.36 });
  const hsMat = mkMat(THREE, 0x64748b, { metalness: 0.8, roughness: 0.28 });
  const sicMat = mkMat(THREE, 0x1e293b, { metalness: 0.32, roughness: 0.48 });
  const ferriteMat = mkMat(THREE, 0x1b2028, { metalness: 0.25, roughness: 0.68 });
  const coilMat = mkMat(THREE, 0xd97742, { metalness: 0.88, roughness: 0.24 });
  const pcbMat = mkMat(THREE, 0xffffff, { map: textures.pcbG474 || null, metalness: 0.22, roughness: 0.48 });
  const pinMat = mkMat(THREE, 0xcbd5e1, { metalness: 0.88, roughness: 0.25 });
  const termMat = mkMat(THREE, 0x15803d, { roughness: 0.55 });
  const pwmLed = mkMat(THREE, 0x334155, { emissive: 0x000000 });
  const bkinLed = mkMat(THREE, 0x450a0a, { emissive: 0x000000 });

  // Galvanized steel slide-out drawer tray + front extraction handles + coldplate + 10 cooling fins
  addM(THREE, scene, new THREE.BoxGeometry(1.48, 0.035, 1.24), trayMat, [0.36, yCenter - 0.39, 0], cellId, label, pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.18, 0.03, 0.04), pinMat, [-0.14, yCenter - 0.35, 0.64]);
  addM(THREE, scene, new THREE.BoxGeometry(0.18, 0.03, 0.04), pinMat, [0.86, yCenter - 0.35, 0.64]);
  addM(THREE, scene, new THREE.BoxGeometry(1.36, 0.08, 1.05), hsMat, [0.36, yCenter - 0.28, 0], cellId, label, pickables);
  for (let f = -4; f <= 4; f++) {
    addM(THREE, scene, new THREE.BoxGeometry(1.3, 0.08, 0.024), hsMat, [0.36, yCenter - 0.34, f * 0.11]);
  }

  // 4x 1200 V SiC MOSFET H-bridge modules + copper busbar straps
  for (const xOff of [-0.42, 0.42]) {
    for (const zOff of [-0.26, 0.26]) {
      addM(THREE, scene, new THREE.BoxGeometry(0.28, 0.14, 0.32), sicMat, [0.36 + xOff, yCenter - 0.16, zOff], cellId, label, pickables);
    }
    addM(THREE, scene, new THREE.BoxGeometry(0.22, 0.025, 0.56), coilMat, [0.36 + xOff, yCenter - 0.07, 0]);
  }
  addM(THREE, scene, new THREE.BoxGeometry(0.46, 0.03, 0.07), coilMat, [0.92, yCenter - 0.02, 0.16]);

  // 50 kHz HF E-E Ferrite Core Transformer + copper litz bobbin + Kapton insulation collar
  addM(THREE, scene, new THREE.BoxGeometry(0.38, 0.4, 0.12), ferriteMat, [0.36, yCenter - 0.02, -0.17], cellId, label, pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.38, 0.4, 0.12), ferriteMat, [0.36, yCenter - 0.02, 0.17], cellId, label, pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.42, 0.1, 0.46), ferriteMat, [0.36, yCenter + 0.15, 0]);
  addM(THREE, scene, new THREE.CylinderGeometry(0.16, 0.16, 0.24, 20), coilMat, [0.36, yCenter - 0.02, 0], cellId, label, pickables);

  // Front-mounted STM32G474 Power Cell Controller PCB + LQFP pins + Phoenix Contact block + LEDs
  addM(THREE, scene, new THREE.BoxGeometry(0.54, 0.28, 0.035), pcbMat, [0.36, yCenter + 0.02, 0.56], mcuId, mcuLabel, pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.13, 0.13, 0.015), pinMat, [0.36, yCenter + 0.02, 0.585]);
  addM(THREE, scene, new THREE.BoxGeometry(0.1, 0.1, 0.03), mkMat(THREE, 0x0f172a), [0.36, yCenter + 0.02, 0.595], mcuId, mcuLabel, pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.11, 0.04, 0.04), termMat, [0.16, yCenter - 0.07, 0.59]);
  addM(THREE, scene, new THREE.SphereGeometry(0.026, 10, 10), pwmLed, [0.16, yCenter + 0.1, 0.59]);
  addM(THREE, scene, new THREE.SphereGeometry(0.026, 10, 10), bkinLed, [0.56, yCenter + 0.1, 0.59]);

  // Dual 5-blade shrouded axial cooling fan assembly + finger guard ring
  const fanGroup = new THREE.Group();
  fanGroup.position.set(0.36, yCenter + 0.36, 0);
  const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.026, 10, 24), mkMat(THREE, 0x475569));
  shroud.rotation.x = Math.PI / 2;
  shroud.userData = { partId: "fans", partLabel: "Coldplate Axial Fans" };
  pickables.push(shroud);
  fanGroup.add(shroud);

  const guardRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.008, 8, 20), pinMat);
  guardRing.rotation.x = Math.PI / 2;
  guardRing.position.y = 0.03;
  fanGroup.add(guardRing);

  const rotor = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14), pinMat);
  hub.userData = { partId: "fans", partLabel: "Coldplate Axial Fans" };
  pickables.push(hub);
  rotor.add(hub);
  const bladeMat = mkMat(THREE, 0x94a3b8, { metalness: 0.68, roughness: 0.28 });
  for (let b = 0; b < 5; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.015, 0.06), bladeMat);
    const ang = (b * Math.PI * 2) / 5;
    blade.position.set(Math.cos(ang) * 0.12, 0, Math.sin(ang) * 0.12);
    blade.rotation.y = -ang;
    blade.rotation.x = 0.35;
    rotor.add(blade);
  }
  fanGroup.add(rotor);
  scene.add(fanGroup);

  return { hsMat, coilMat, pwmLed, bkinLed, rotor };
}

export function buildPowerCellsAndOutput(THREE, scene, pickables, textures = {}) {
  const cell1 = buildOneCell(THREE, scene, pickables, 2.02, 1, textures);
  const cell2 = buildOneCell(THREE, scene, pickables, 1.04, 2, textures);

  const copperMat = mkMat(THREE, 0xd97742, { metalness: 0.88, roughness: 0.24 });
  const bus800Mat = mkMat(THREE, 0x475569, { metalness: 0.72, roughness: 0.3, emissive: 0x000000 });
  const outCapMat = mkMat(THREE, 0x94a3b8, { metalness: 0.82, roughness: 0.25 });
  const insulatorMat = mkMat(THREE, 0x991b1b, { metalness: 0.12, roughness: 0.42 });

  // 800 V DC Output Copper Busbars on Red Epoxy Standoffs + 4 mF Output Filter Cans
  addM(THREE, scene, new THREE.BoxGeometry(0.12, 1.72, 0.26), bus800Mat, [1.46, 1.54, 0.16], "bus800", "800 V DC Output Busbar", pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.12, 1.72, 0.26), copperMat, [1.46, 1.54, -0.22], "bus800", "0 V DC Return Busbar", pickables);
  for (const ySt of [0.85, 2.15]) {
    addM(THREE, scene, new THREE.CylinderGeometry(0.036, 0.036, 0.14, 12), insulatorMat, [1.46, ySt, 0.0]);
  }
  addM(THREE, scene, new THREE.BoxGeometry(0.38, 0.05, 0.07), copperMat, [1.28, 2.0, 0.16]);
  addM(THREE, scene, new THREE.BoxGeometry(0.38, 0.05, 0.07), copperMat, [1.28, 1.02, 0.16]);
  for (let i = 0; i < 4; i++) {
    addM(THREE, scene, new THREE.CylinderGeometry(0.09, 0.09, 0.34, 16), outCapMat, [1.26, 0.78 + i * 0.42, -0.45], "bus800", "4 mF Output Bus Capacitor Bank", pickables);
  }

  // 20 Ohm Dynamic Bleeder Resistor Bank on stainless rails
  const bleederMat = mkMat(THREE, 0x78350f, { roughness: 0.65, emissive: 0x000000 });
  addM(THREE, scene, new THREE.BoxGeometry(0.46, 0.04, 0.62), mkMat(THREE, 0x334155), [1.56, 0.36, -0.22]);
  for (let i = 0; i < 4; i++) {
    const tube = addM(THREE, scene, new THREE.CylinderGeometry(0.045, 0.045, 0.38, 12), bleederMat, [1.56, 0.44, -0.45 + i * 0.16], "bleeder", "20 Ohm Dynamic Bleeder Bank", pickables);
    tube.rotation.z = Math.PI / 2;
  }

  // 1 MW AI GPU Load Interface Tower + Armored Feeder Cables
  addM(THREE, scene, new THREE.BoxGeometry(0.48, 0.1, 0.8), mkMat(THREE, 0x141b24), [2.22, 0.05, 0]);
  addM(THREE, scene, new THREE.BoxGeometry(0.44, 1.94, 0.74), mkMat(THREE, 0x1e293b, { metalness: 0.65, roughness: 0.38 }), [2.22, 1.08, 0], "gpu_rack", "1 MW AI GPU Load Feeder", pickables);
  addM(THREE, scene, new THREE.BoxGeometry(0.62, 0.06, 0.08), copperMat, [1.78, 1.72, 0.16]);
  addM(THREE, scene, new THREE.BoxGeometry(0.62, 0.06, 0.08), copperMat, [1.78, 1.42, -0.22]);
  const gpuBarMat = mkMat(THREE, 0x22c55e, { emissive: 0x052e16 });
  const gpuLoadBar = addM(THREE, scene, new THREE.BoxGeometry(0.08, 1.4, 0.18), gpuBarMat, [2.22, 1.15, 0.39], "gpu_rack", "AI GPU Load Meter", pickables);

  // Hardware BKIN arc-flash burst sphere
  const arcSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.48, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0 })
  );
  arcSphere.position.set(1.48, 1.54, 0.25);
  scene.add(arcSphere);

  return { cells: [cell1, cell2], bus800Mat, bleederMat, gpuLoadBar, gpuBarMat, arcSphere };
}
