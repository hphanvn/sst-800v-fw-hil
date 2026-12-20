// File: bench_ui/static/scene_textures.js
// Responsibility: Generates procedural CanvasTexture maps for HV placards, cabinet louvers, PCBs, and substation floor.
// Contract: Exports createCabinetTextures(THREE) returning { hazardTex, louverTex, pcbH743, pcbG474, floorTex }.
// Invariant: INVARIANT: Zero external image assets; works 100% offline with graceful Canvas2D generation.

function toTex(THREE, canvas, repeat = null) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function makeHazardPlacardTex(THREE) {
  const [c, ctx] = makeCanvas(1024, 160);
  ctx.fillStyle = "#161b22";
  ctx.fillRect(0, 0, 1024, 160);
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 1016, 152);

  // Left yellow/black ANSI/IEC HV hazard block
  ctx.fillStyle = "#eab308";
  ctx.fillRect(14, 14, 330, 132);
  ctx.fillStyle = "#111827";
  ctx.fillRect(20, 20, 318, 36);
  ctx.fillStyle = "#eab308";
  ctx.font = "bold 24px monospace";
  ctx.fillText("! DANGER HIGH VOLTAGE", 30, 46);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 26px monospace";
  ctx.fillText("1200V DC / 800V DC", 32, 92);
  ctx.font = "bold 17px monospace";
  ctx.fillText("DUAL SOURCE · ISOLATE BEFORE OPEN", 24, 126);

  // Right industrial asset nameplate
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "bold 30px monospace";
  ctx.fillText("ASSET: MV-SST-800V-01", 374, 58);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "22px monospace";
  ctx.fillText("1.0 MW SiC DAB · BAY-A · 50 kHz · N+1", 374, 98);
  ctx.fillStyle = "#64748b";
  ctx.font = "18px monospace";
  ctx.fillText("IEC 61439-2 / ISA-101 HIL SWITCHGEAR ENCLOSURE", 374, 132);
  return toTex(THREE, c);
}

function makeLouverTex(THREE) {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = "#1b232e";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "#2b3646";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 492);

  // Upper & lower louvered vent banks
  for (const yBase of [70, 290]) {
    ctx.fillStyle = "#131922";
    ctx.fillRect(60, yBase - 12, 392, 165);
    for (let i = 0; i < 10; i++) {
      const y = yBase + i * 15;
      ctx.fillStyle = "#0b0f14";
      ctx.fillRect(78, y, 356, 7);
      ctx.fillStyle = "#2e3a4a";
      ctx.fillRect(78, y + 7, 356, 3);
    }
  }

  // Perimeter hex bolts
  ctx.fillStyle = "#64748b";
  for (const x of [28, 484]) {
    for (const y of [28, 256, 484]) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return toTex(THREE, c);
}

function makePcbTex(THREE, variant) {
  const isH7 = variant === "h743";
  const [c, ctx] = makeCanvas(512, 384);
  ctx.fillStyle = isH7 ? "#102f52" : "#0e3b2b";
  ctx.fillRect(0, 0, 512, 384);

  // Copper micro-traces
  ctx.strokeStyle = isH7 ? "#1e5185" : "#1a6148";
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const y = 26 + i * 14;
    ctx.beginPath();
    ctx.moveTo(22, y);
    ctx.lineTo(180 + (i % 5) * 24, y);
    ctx.lineTo(220 + (i % 5) * 24, y + 18);
    ctx.lineTo(488, y + 18);
    ctx.stroke();
  }

  // Silkscreen outlines & gold fiducial pads
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 484, 356);
  ctx.strokeRect(175, 110, 160, 160);
  ctx.fillStyle = "#d97706";
  for (const x of [28, 484]) {
    for (const y of [28, 356]) {
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "bold 20px monospace";
  ctx.fillText(isH7 ? "STM32H743 SUPERVISOR" : "STM32G474 POWER CELL", 28, 46);
  ctx.font = "15px monospace";
  ctx.fillStyle = "#94a3b8";
  ctx.fillText(isH7 ? "1ms FSM · WWDG · QSPI · FDCAN1" : "20us HRTIM · BKIN · LEB 250ns", 28, 344);
  return toTex(THREE, c);
}

function makeSubstationFloorTex(THREE) {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = "#0e131a";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "#1a2330";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  return toTex(THREE, c, [6, 4]);
}

export function createCabinetTextures(THREE) {
  return {
    hazardTex: makeHazardPlacardTex(THREE),
    louverTex: makeLouverTex(THREE),
    pcbH743: makePcbTex(THREE, "h743"),
    pcbG474: makePcbTex(THREE, "g474"),
    floorTex: makeSubstationFloorTex(THREE),
  };
}
