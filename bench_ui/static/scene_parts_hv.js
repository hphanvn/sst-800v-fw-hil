// File: bench_ui/static/scene_parts_hv.js
// Responsibility: Builds industrial NEMA cabinet, substation floor, 1200 V switchgear, busbars, and 2 mF DC-link.
// Contract: Exports buildChassisAndHvBay(THREE, scene, pickables, textures) returning animated mesh/material refs.
// Invariant: INVARIANT: Every interactive hardware group sets userData.partId and pushes to pickables.

function mkMat(THREE, color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    map: opts.map ?? null,
    metalness: opts.metalness ?? 0.38,
    roughness: opts.roughness ?? 0.52,
    emissive: opts.emissive ?? 0x000000,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1.0,
  });
}

function addMesh(THREE, parent, geo, mat, pos, partId = null, partLabel = null, pickables = null, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  if (partId && pickables) {
    m.userData = { partId, partLabel };
    pickables.push(m);
  }
  parent.add(m);
  return m;
}

export function buildChassisAndHvBay(THREE, scene, pickables, textures = {}) {
  // Grounded substation epoxy floor + safety perimeter stripe
  const floorMat = mkMat(THREE, 0xffffff, { map: textures.floorTex || null, metalness: 0.15, roughness: 0.78 });
  const floor = addMesh(THREE, scene, new THREE.PlaneGeometry(14, 10), floorMat, [0, -0.02, 0], null, null, null, false);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const steelMat = mkMat(THREE, 0x263242, { metalness: 0.72, roughness: 0.38 });
  const darkRackMat = mkMat(THREE, 0x141b24, { metalness: 0.45, roughness: 0.62 });
  const louverMat = mkMat(THREE, 0xffffff, { map: textures.louverTex || null, metalness: 0.55, roughness: 0.45 });
  const copperMat = mkMat(THREE, 0xd97742, { metalness: 0.88, roughness: 0.24 });
  const ceramicMat = mkMat(THREE, 0xe2e8f0, { metalness: 0.08, roughness: 0.38 });
  const insulatorMat = mkMat(THREE, 0x991b1b, { metalness: 0.12, roughness: 0.42 });
  const hazardMat = mkMat(THREE, 0xffffff, { map: textures.hazardTex || null, metalness: 0.15, roughness: 0.5 });

  // Heavy plinth, rear backplane, 4 corner uprights, louvered side walls & top canopy
  addMesh(THREE, scene, new THREE.BoxGeometry(4.24, 0.14, 2.02), darkRackMat, [0, 0.05, 0]);
  addMesh(THREE, scene, new THREE.BoxGeometry(4.06, 2.68, 0.06), darkRackMat, [0, 1.46, -0.88]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.05, 2.66, 1.76), louverMat, [-2.02, 1.46, 0]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.05, 2.66, 1.76), louverMat, [2.02, 1.46, 0]);
  for (const x of [-2.02, 2.02]) {
    for (const z of [-0.88, 0.88]) {
      addMesh(THREE, scene, new THREE.BoxGeometry(0.09, 2.74, 0.09), steelMat, [x, 1.49, z]);
    }
  }
  addMesh(THREE, scene, new THREE.BoxGeometry(4.16, 0.1, 1.88), steelMat, [0, 2.84, 0]);
  addMesh(THREE, scene, new THREE.BoxGeometry(1.9, 0.22, 0.03), hazardMat, [0, 2.91, 0.94]);

  // Internal LV/HV steel barrier, DIN rail & vertical slotted wire trunking duct
  addMesh(THREE, scene, new THREE.BoxGeometry(1.02, 0.04, 1.66), steelMat, [-1.46, 1.04, 0]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.04, 1.65, 1.66), steelMat, [-0.95, 1.88, 0]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.74, 0.04, 0.03), steelMat, [-1.44, 0.94, 0.28]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.08, 1.95, 0.08), darkRackMat, [-0.34, 1.38, 0.62]);

  // Hinged cutaway inspection door + vertical aluminum latch handle
  const doorMat = mkMat(THREE, 0x263445, { transparent: true, opacity: 0.14, metalness: 0.4, roughness: 0.22 });
  const door = addMesh(THREE, scene, new THREE.BoxGeometry(3.96, 2.64, 0.03), doorMat, [0, 1.46, 0.9], null, null, null, false);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.04, 0.34, 0.05), steelMat, [1.86, 1.46, 0.93]);

  // 3-tier industrial stack light tower with stainless base collar
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.05, 0.06, 0.06, 16), steelMat, [-1.72, 2.92, 0]);
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.028, 0.028, 0.2, 12), steelMat, [-1.72, 3.04, 0]);
  const stackGreen = mkMat(THREE, 0x166534, { emissive: 0x000000 });
  const stackAmber = mkMat(THREE, 0x92400e, { emissive: 0x000000 });
  const stackRed = mkMat(THREE, 0x991b1b, { emissive: 0x000000 });
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.075, 0.075, 0.11, 16), stackGreen, [-1.72, 3.18, 0]);
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.075, 0.075, 0.11, 16), stackAmber, [-1.72, 3.3, 0]);
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.075, 0.075, 0.11, 16), stackRed, [-1.72, 3.42, 0]);

  // 1200 V DC Input feeder cables + Hall CT ring + epoxy busbar standoffs
  const redCable = mkMat(THREE, 0xb91c1c, { roughness: 0.52 });
  const blkCable = mkMat(THREE, 0x334155, { roughness: 0.58 });
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.045, 0.045, 1.05, 14), redCable, [-2.28, 2.15, 0.16]);
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.045, 0.045, 1.05, 14), blkCable, [-2.28, 2.15, -0.16]);
  const ctMesh = addMesh(
    THREE, scene, new THREE.TorusGeometry(0.11, 0.032, 12, 24), mkMat(THREE, 0x38bdf8, { metalness: 0.6 }),
    [-1.96, 2.15, 0.16], "grid_in", "1200 V Grid Input & Hall CT", pickables
  );
  ctMesh.rotation.y = Math.PI / 2;

  // Solid copper input busbar bridging Grid CT -> K_PRE / K_MAIN on red epoxy standoffs
  addMesh(THREE, scene, new THREE.BoxGeometry(0.62, 0.05, 0.08), copperMat, [-1.82, 2.15, 0.16], "grid_in", "1200 V Input Copper Busbar", pickables);
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.035, 0.035, 0.14, 12), insulatorMat, [-1.82, 2.06, 0.16]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.06, 0.68, 0.08), copperMat, [-1.66, 1.84, 0.16]);

  // 50 Ohm ribbed ceramic precharge resistor + mounting brackets + K_PRE contactor
  const preResMat = mkMat(THREE, 0xb45309, { roughness: 0.68 });
  const preResistor = addMesh(
    THREE, scene, new THREE.CylinderGeometry(0.075, 0.075, 0.44, 16), preResMat,
    [-1.44, 2.46, -0.22], "precharge", "50 Ohm Precharge Resistor & K_PRE", pickables
  );
  preResistor.rotation.z = Math.PI / 2;
  for (let i = -2; i <= 2; i++) {
    addMesh(THREE, scene, new THREE.CylinderGeometry(0.095, 0.095, 0.022, 16), ceramicMat, [-1.44 + i * 0.078, 2.46, -0.22]);
  }
  addMesh(THREE, scene, new THREE.BoxGeometry(0.04, 0.16, 0.14), steelMat, [-1.68, 2.42, -0.22]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.04, 0.16, 0.14), steelMat, [-1.2, 2.42, -0.22]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.38, 0.24, 0.34), darkRackMat, [-1.44, 2.1, 0.14], "precharge", "50 Ohm Precharge Relay (K_PRE)", pickables);
  const preArmature = addMesh(THREE, scene, new THREE.BoxGeometry(0.28, 0.04, 0.14), copperMat, [-1.44, 2.26, 0.14]);
  const preCoilLed = mkMat(THREE, 0x475569, { emissive: 0x000000 });
  addMesh(THREE, scene, new THREE.SphereGeometry(0.03, 10, 10), preCoilLed, [-1.29, 2.14, 0.32]);

  // K_MAIN 0.05 Ohm Vacuum HV Contactor + arc chute + copper lugs
  addMesh(THREE, scene, new THREE.BoxGeometry(0.48, 0.32, 0.42), steelMat, [-1.44, 1.46, 0.12], "main_cont", "K_MAIN 0.05 Ohm HV Contactor", pickables);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.36, 0.16, 0.28), ceramicMat, [-1.44, 1.66, 0.12]);
  const mainArmature = addMesh(THREE, scene, new THREE.BoxGeometry(0.34, 0.05, 0.18), copperMat, [-1.44, 1.8, 0.12]);
  const mainCoilLed = mkMat(THREE, 0x475569, { emissive: 0x000000 });
  addMesh(THREE, scene, new THREE.SphereGeometry(0.034, 10, 10), mainCoilLed, [-1.24, 1.54, 0.34]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.54, 0.05, 0.08), copperMat, [-1.04, 1.62, 0.24]);
  addMesh(THREE, scene, new THREE.CylinderGeometry(0.035, 0.035, 0.16, 12), insulatorMat, [-1.04, 1.52, 0.24]);

  // 2 mF Primary DC-Link Capacitor Bank (6 cans + top screw studs + laminated busbar + cell feed stubs)
  const dcLinkGlowMat = mkMat(THREE, 0x0ea5e9, { emissive: 0x000000 });
  const canMat = mkMat(THREE, 0x94a3b8, { metalness: 0.82, roughness: 0.25 });
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 2; col++) {
      const cx = -0.78 + col * 0.24, cy = 1.02 + row * 0.56, cz = -0.18 + col * 0.32;
      addMesh(THREE, scene, new THREE.CylinderGeometry(0.11, 0.11, 0.42, 18), canMat, [cx, cy, cz], "dc_link", "2 mF Primary DC-Link Bank", pickables);
      addMesh(THREE, scene, new THREE.CylinderGeometry(0.02, 0.02, 0.06, 10), copperMat, [cx, cy + 0.23, cz]);
    }
  }
  addMesh(THREE, scene, new THREE.BoxGeometry(0.46, 1.58, 0.05), copperMat, [-0.66, 1.62, 0.32], "dc_link", "2 mF DC-Link Laminated Bus", pickables);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.05, 1.48, 0.07), dcLinkGlowMat, [-0.42, 1.62, 0.34]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.36, 0.05, 0.07), copperMat, [-0.36, 2.02, 0.18]);
  addMesh(THREE, scene, new THREE.BoxGeometry(0.36, 0.05, 0.07), copperMat, [-0.36, 1.04, 0.18]);

  return {
    door, stackGreen, stackAmber, stackRed,
    preArmature, preCoilLed, preResMat,
    mainArmature, mainCoilLed, dcLinkGlowMat,
  };
}
