// File: bench_ui/static/academy_diagrams.js
// Responsibility: Renders live-annotated HV FSM & 50 kHz DAB SVG diagrams, timing table, and quiz.
// Contract: Exports renderArchTab(container, quizAnswers, onAnswer, onJumpLab) and updateArchLive(container, t).
// Invariant: INVARIANT: Pure DOM/SVG rendering; updates live text nodes in-place without layout thrash.
import { ACADEMY_QUIZ } from "/static/academy_components.js";

const FSM_NODES = [
  { id: 0, label: "INIT", x: 10, y: 12, w: 62 },
  { id: 1, label: "SELF_TEST", x: 94, y: 12, w: 78 },
  { id: 2, label: "STANDBY", x: 196, y: 12, w: 76 },
  { id: 3, label: "PRECHARGE", x: 292, y: 12, w: 80 },
  { id: 4, label: "SOFT_START", x: 288, y: 74, w: 84 },
  { id: 5, label: "ACTIVE", x: 196, y: 74, w: 76 },
  { id: 6, label: "DERATING", x: 94, y: 74, w: 78 },
  { id: 7, label: "FAULT_LATCH", x: 136, y: 134, w: 112 },
];

function buildFsmSvg() {
  const nodes = FSM_NODES.map(
    (n) => `<g class="svg-node" data-fsm-node="${n.id}">
      <rect x="${n.x}" y="${n.y}" width="${n.w}" height="28" rx="4"/>
      <text x="${n.x + n.w / 2}" y="${n.y + 18}" text-anchor="middle">${n.label}</text>
    </g>`
  ).join("");
  const normEdges = ["M72,26 H94", "M172,26 H196", "M272,26 H292", "M332,40 V74", "M288,88 H272", "M196,88 H172"]
    .map((d) => `<path class="svg-edge" d="${d}" marker-end="url(#arr)"/>`)
    .join("");
  const warnEdges = ["M133,102 V148 H136", "M235,102 V134", "M332,102 V148 H248"]
    .map((d) => `<path class="svg-edge svg-edge-warn" d="${d}" marker-end="url(#arr)"/>`)
    .join("");
  return `<svg class="arch-svg" viewBox="0 0 382 174" role="img" aria-label="HV FSM State Diagram">
    <defs><marker id="arr" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#64748b"/></marker></defs>
    ${normEdges}
    ${warnEdges}
    <path class="svg-edge svg-edge-muted" d="M136,148 H38 V26 H196" stroke-dasharray="3 3" marker-end="url(#arr)"/>
    ${nodes}
    <text class="svg-cap" x="234" y="124" text-anchor="middle">Any Crit Fault / BKIN -&gt; Latch (Clear: Vbus&lt;50V, Tj&lt;95°C)</text>
  </svg>`;
}

function buildDabSvg() {
  return `<svg class="arch-svg" viewBox="0 0 382 118" role="img" aria-label="50 kHz Cascaded DAB Control Loop">
    <g class="svg-node"><rect x="6" y="14" width="66" height="30" rx="4"/><text x="39" y="33" text-anchor="middle">V_ref - R·I</text></g>
    <g class="svg-node"><rect x="86" y="14" width="64" height="30" rx="4"/><text x="118" y="33" text-anchor="middle">V-PI (I_ref)</text></g>
    <g class="svg-node"><rect x="164" y="14" width="76" height="30" rx="4"/><text x="202" y="33" text-anchor="middle">I-PI + u_ff</text></g>
    <g class="svg-node"><rect x="254" y="14" width="56" height="30" rx="4"/><text x="282" y="33" text-anchor="middle">0.5-√</text></g>
    <g class="svg-node"><rect x="322" y="14" width="54" height="30" rx="4"/><text x="349" y="33" text-anchor="middle">Clamp</text></g>
    <path class="svg-edge" d="M72,29 H86 M150,29 H164 M240,29 H254 M310,29 H322"/>
    <rect x="6" y="60" width="370" height="48" rx="4" fill="var(--bg-stage)" stroke="var(--border-hairline)"/>
    <text class="svg-live" x="16" y="79">Vbus: <tspan data-dab-slot="vbus">0.0 V</tspan> · Droop: <tspan data-dab-slot="droop">5 mΩ</tspan> · I_lim: <tspan data-dab-slot="ilim">750 A</tspan></text>
    <text class="svg-live" x="16" y="97">I_cell1: <tspan data-dab-slot="i1">0.0 A</tspan> · d1: <tspan data-dab-slot="d1">0.0%</tspan> · HRTIM PREEN (0°/180°)</text>
  </svg>`;
}

export function renderArchTab(container, quizAnswers, onAnswer, onJumpLab) {
  const answered = Object.keys(quizAnswers).length;
  const score = ACADEMY_QUIZ.reduce((acc, q) => acc + (quizAnswers[q.id] === q.answer ? 1 : 0), 0);

  const quizHtml = ACADEMY_QUIZ.map((q, idx) => {
    const picked = quizAnswers[q.id];
    const hasPicked = typeof picked === "number";
    const opts = q.choices
      .map((c, ci) => {
        let cls = "quiz-opt";
        if (hasPicked) {
          if (ci === q.answer) cls += " is-correct";
          else if (ci === picked) cls += " is-wrong";
        }
        return `<button type="button" class="${cls}" data-quiz-id="${q.id}" data-choice="${ci}">${c}</button>`;
      })
      .join("");
    const fb = hasPicked
      ? `<div class="quiz-fb ${picked === q.answer ? "ok" : "bad"}">${q.why} <button type="button" class="link-btn" data-jump-lab="${q.labId}">Open Lab</button></div>`
      : "";
    return `<div class="quiz-item">
      <div class="quiz-q">${idx + 1}. ${q.q}</div>
      <div class="quiz-opts">${opts}</div>
      ${fb}
    </div>`;
  }).join("");

  container.innerHTML = `
    <div class="arch-section">
      <div class="arch-title">Live HV Supervisor FSM (hv_fsm.c · 1 ms AO)</div>
      ${buildFsmSvg()}
    </div>
    <div class="arch-section">
      <div class="arch-title">50 kHz Cascaded DAB Control Loop (control_loop.c)</div>
      ${buildDabSvg()}
    </div>
    <div class="arch-section">
      <div class="arch-title">Real-Time Determinism &amp; 90/10 STM32 Split</div>
      <table class="arch-table">
        <thead><tr><th>Rate</th><th>Portable C11</th><th>STM32 Silicon</th></tr></thead>
        <tbody>
          <tr><td>250 ns</td><td>LEB + BKIN trip</td><td>HRTIM Fault Comp</td></tr>
          <tr><td>20 us</td><td>Cascaded PI + Clamp</td><td>G474 CCMRAM + PREEN</td></tr>
          <tr><td>1 ms</td><td>5 AOs + Goertzel SSO</td><td>H743 D2 SRAM1 DMA</td></tr>
          <tr><td>4–12 ms</td><td>WWDG + A/B OTA</td><td>Dual-Bank Flash + Opt</td></tr>
        </tbody>
      </table>
    </div>
    <div class="arch-section">
      <div class="arch-title">Knowledge Check <span class="mono-val">(${score}/${ACADEMY_QUIZ.length} · ${answered} answered)</span></div>
      <div class="quiz-list">${quizHtml}</div>
    </div>
  `;

  container.querySelectorAll("[data-quiz-id]").forEach((btn) => {
    btn.addEventListener("click", () => onAnswer(btn.dataset.quizId, Number(btn.dataset.choice)));
  });
  container.querySelectorAll("[data-jump-lab]").forEach((btn) => {
    btn.addEventListener("click", () => onJumpLab(btn.dataset.jumpLab));
  });
}

export function updateArchLive(container, t) {
  if (!t) return;
  container.querySelectorAll("[data-fsm-node]").forEach((el) => {
    el.classList.toggle("node-live", Number(el.dataset.fsmNode) === t.fsm_state);
  });
  const setSlot = (name, val) => {
    const el = container.querySelector(`[data-dab-slot="${name}"]`);
    if (el) el.textContent = val;
  };
  setSlot("vbus", `${t.v_bus.toFixed(1)} V`);
  setSlot("droop", t.damping_mode ? "20 mΩ" : "5 mΩ");
  setSlot("ilim", `${t.i_cell_limit.toFixed(0)} A`);
  setSlot("i1", `${t.i_cell1.toFixed(1)} A`);
  setSlot("d1", `${(t.phase_d1 * 100).toFixed(1)}%`);
}
