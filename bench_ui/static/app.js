// File: bench_ui/static/app.js
// Responsibility: Frontend WebSocket/REST SCADA controller binding 3D cabinet and oscilloscope views.
// Contract: Subscribes to /ws/telemetry, posts commands to /api/cmd, and fetches /api/blackbox.
// Invariant: INVARIANT: Logs malformed telemetry frames instead of swallowing parse errors.
import { CabinetView } from "/static/cabinet3d.js";
import { ScopeView } from "/static/scope.js";
import { AcademyPanel } from "/static/academy.js";

const fsmBadge = document.getElementById("fsm-badge");
const otaBadge = document.getElementById("ota-badge");
const wcetFill = document.getElementById("wcet-fill");
const wcetVal = document.getElementById("wcet-val");
const wwdgBits = document.querySelectorAll("#wwdg-bits .bit-pill");
const powerCap = document.getElementById("power-cap");
const bkinStat = document.getElementById("bkin-stat");
const hudVdc = document.getElementById("hud-vdc");
const hudVbus = document.getElementById("hud-vbus");
const hudTj = document.getElementById("hud-tj");
const hudCont = document.getElementById("hud-contactors");
const canLog = document.getElementById("can-log");
const uartLog = document.getElementById("uart-log");
const btnSpeed = document.getElementById("btn-speed");
const btnScopeMode = document.getElementById("btn-scope-mode");
const bbBadge = document.getElementById("bb-badge");
const bbControls = document.getElementById("bb-controls");
const cmdStatus = document.getElementById("cmd-status");

let academy = null;

const cabinet = new CabinetView(
  document.getElementById("cabinet-stage"),
  document.getElementById("cabinet-2d"),
  document.getElementById("render-mode"),
  (partId) => academy && academy.openComponent(partId),
  document.getElementById("cabinet-pick-tip")
);
const scope = new ScopeView(document.getElementById("scope-canvas"));
academy = new AcademyPanel({
  drawerEl: document.getElementById("academy-drawer"),
  toggleBtn: document.getElementById("btn-academy"),
  onRunCmd: (action) => sendCmd(action),
  onFocusPart: (partId) => cabinet.setFocusedPart(partId),
});

let lastBbSeq = 0;

function stateClass(st) {
  if (st === 5) return "state-active";
  if (st === 6) return "state-derating";
  if (st === 7) return "state-fault";
  if (st === 3 || st === 4) return "state-ramp";
  return "state-standby";
}

async function fetchBlackbox() {
  const res = await fetch("/api/blackbox");
  if (!res.ok) return;
  const data = await res.json();
  bbBadge.hidden = false;
  bbBadge.textContent = `600-Cycle Black-Box (CRC32: ${data.crc_valid ? "VALID" : "INVALID"} ${data.crc32_hex})`;
  bbControls.hidden = false;
  btnScopeMode.textContent = "View: Black-Box";
  scope.setBlackbox(data);
}

function applyFrame(frame) {
  const t = frame.telemetry;
  fsmBadge.textContent = t.fsm_state_name;
  fsmBadge.className = `state-badge ${stateClass(t.fsm_state)}`;

  otaBadge.textContent = `BANK ${t.active_bank_name} · ${t.running_version_str} · ${t.reset_reason_name}`;
  const wcetPct = Math.min(100, (t.wcet_us / 20.0) * 100);
  wcetFill.style.width = `${wcetPct.toFixed(0)}%`;
  wcetVal.textContent = `${t.wcet_us.toFixed(1)} us`;

  wwdgBits.forEach((el) => {
    const bit = Number(el.dataset.bit);
    el.classList.toggle("on", (t.wwdg_mask & bit) !== 0);
  });

  const maxKw = ((t.i_cell_limit * (t.interleave_en ? 2 : 1)) * 0.8).toFixed(0);
  powerCap.textContent = `${t.p_out_kw.toFixed(1)} kW / ${maxKw} kW`;
  bkinStat.textContent = `${t.bkin_trip_latency_ns} ns · ${t.leb_masked_spikes} LEB`;

  hudVdc.textContent = `Vdc_in: ${t.v_dc_in.toFixed(1)} V`;
  hudVbus.textContent = `Vbus: ${t.v_bus.toFixed(1)} V`;
  hudTj.textContent = `Tj: ${t.tj_c.toFixed(1)} °C`;
  hudCont.textContent = `PRE: ${t.precharge_closed ? "CLOSED" : "OPEN"} · MAIN: ${t.main_closed ? "CLOSED" : "OPEN"}`;

  btnSpeed.textContent = `Time: ${frame.speed_scale > 0.5 ? "1x" : "0.1x"}`;
  document.querySelectorAll("[data-toggle]").forEach((btn) => {
    const key = btn.dataset.toggle;
    btn.classList.toggle("active-toggle", Boolean(frame.toggles && frame.toggles[key]));
  });

  canLog.textContent = (frame.can_frames || [])
    .map((f) => `${f.id} seq=${f.seq} crc=${f.crc8} [${f.data_hex}]`)
    .join("\n");
  uartLog.textContent = (frame.uart_logs || []).join("\n");

  cabinet.update(t);
  scope.pushSamples(frame.samples || [t]);
  academy.update(frame);

  if (t.blackbox_ready && t.blackbox_seq !== lastBbSeq) {
    lastBbSeq = t.blackbox_seq;
    fetchBlackbox();
  }
}

async function sendCmd(action) {
  const res = await fetch("/api/cmd", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
  const data = await res.json();
  if (cmdStatus) {
    cmdStatus.textContent = data.message || "";
    cmdStatus.style.color = data.ok ? "var(--ok)" : "var(--danger)";
  }
  if (data.state) applyFrame(data.state);
}

document.querySelectorAll("[data-cmd]").forEach((btn) => {
  btn.addEventListener("click", () => sendCmd(btn.dataset.cmd));
});

const btnCutaway = document.getElementById("btn-cutaway");
let cutaway = true;
btnCutaway.addEventListener("click", () => {
  cutaway = !cutaway;
  cabinet.setCutaway(cutaway);
  btnCutaway.textContent = `Cutaway: ${cutaway ? "ON" : "OFF"}`;
});

document.getElementById("btn-reset-cam").addEventListener("click", () => cabinet.resetCamera());
document.getElementById("btn-bb-reset-zoom").addEventListener("click", () => scope.resetZoom());

btnScopeMode.addEventListener("click", () => {
  if (scope.mode === "blackbox") {
    scope.setMode("live");
    bbControls.hidden = true;
    btnScopeMode.textContent = "View: Live";
  } else if (scope.bbData) {
    scope.setMode("blackbox");
    bbControls.hidden = false;
    btnScopeMode.textContent = "View: Black-Box";
  }
});

function connectWs() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws/telemetry`);
  ws.onmessage = (ev) => {
    try { applyFrame(JSON.parse(ev.data)); } catch (err) { console.error("Telemetry frame error:", err); }
  };
  ws.onclose = () => setTimeout(connectWs, 1000);
}
connectWs();
