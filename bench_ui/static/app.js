// File: bench_ui/static/app.js
// Responsibility: Industrial SCADA WebSocket/REST controller binding 3D twin, SLD mimic, scope, alarms, and MCU panels.
// Contract: Subscribes to /ws/telemetry, posts commands to /api/cmd, and fetches /api/blackbox.
// Invariant: INVARIANT: Logs malformed telemetry frames instead of swallowing parse errors.
import { CabinetView } from "/static/cabinet3d.js?v=3";
import { ScopeView } from "/static/scope.js?v=3";
import { ScadaPanels } from "/static/scada_panels.js?v=3";
import { SldMimicView } from "/static/sld_mimic.js?v=3";
import { ScadaAlarms } from "/static/scada_alarms.js?v=3";

const fsmBadge = document.getElementById("fsm-badge");
const otaBadge = document.getElementById("ota-badge");
const kpiVbusVal = document.getElementById("kpi-vbus-val");
const kpiVbusNeedle = document.getElementById("kpi-vbus-needle");
const kpiPwrFill = document.getElementById("kpi-pwr-fill");
const kpiTjVal = document.getElementById("kpi-tj-val");
const kpiTjNeedle = document.getElementById("kpi-tj-needle");
const wcetFill = document.getElementById("wcet-fill");
const wcetVal = document.getElementById("wcet-val");
const wwdgBits = document.querySelectorAll("#wwdg-bits .bit-pill");
const powerCap = document.getElementById("power-cap");
const wsStatus = document.getElementById("ws-status");
const canLog = document.getElementById("can-log");
const uartLog = document.getElementById("uart-log");
const controllerPanel = document.getElementById("controller-panel");
const btnSpeed = document.getElementById("btn-speed");
const btnScopeMode = document.getElementById("btn-scope-mode");
const bbBadge = document.getElementById("bb-badge");
const bbControls = document.getElementById("bb-controls");
const cmdStatus = document.getElementById("cmd-status");
const permStart = document.getElementById("perm-start");
const permReset = document.getElementById("perm-reset");
const permOta = document.getElementById("perm-ota");

const scada = new ScadaPanels({
  cardsEl: document.getElementById("controller-cards"),
  tabEl: controllerPanel,
  inspEl: document.getElementById("part-inspector"),
});

const alarms = new ScadaAlarms({
  bannerEl: document.getElementById("annunciator-strip"),
  unackEl: document.getElementById("alm-unack-cnt"),
  actEl: document.getElementById("alm-act-cnt"),
  ackBtn: document.getElementById("btn-ack-alarms"),
  panelEl: document.getElementById("alarm-panel"),
});

const cabinet = new CabinetView(
  document.getElementById("cabinet-stage"),
  document.getElementById("cabinet-2d"),
  document.getElementById("render-mode"),
  (partId) => scada.inspectPart(partId),
  document.getElementById("cabinet-pick-tip"),
  document.getElementById("cabinet-labels")
);

const sld = new SldMimicView(document.getElementById("sld-panel"), (partId) => {
  cabinet.focusPartWithCamera(partId);
  scada.inspectPart(partId);
});

const scope = new ScopeView(document.getElementById("scope-canvas"));
let lastBbSeq = 0;

function stateClass(st) {
  if (st === 5) return "state-active";
  if (st === 6) return "state-derating";
  if (st === 7) return "state-fault";
  if (st === 3 || st === 4) return "state-ramp";
  return "state-standby";
}

function activateRightTab(target) {
  document.querySelectorAll("[data-rtab]").forEach((b) => {
    const on = b.dataset.rtab === target;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-selected", String(on));
  });
  document.getElementById("scope-tab-pane").hidden = target !== "scope";
  document.getElementById("sld-panel").hidden = target !== "sld";
  controllerPanel.hidden = target !== "controller";
  document.getElementById("alarm-panel").hidden = target !== "alarms";
  if (target === "scope") scope.render();
  if (target === "alarms") alarms.renderPanel(true);
  if (target === "controller" && scada.lastFrame) {
    scada.update(scada.lastFrame, true);
    updateLogs(scada.lastFrame);
  }
}

function updateLogs(frame) {
  if (controllerPanel.hidden) return;
  canLog.textContent = (frame.can_frames || []).map((f) => `${f.id} seq=${f.seq} crc=${f.crc8} [${f.data_hex}]`).join("\n");
  uartLog.textContent = (frame.uart_logs || []).join("\n");
}

async function fetchBlackbox() {
  try {
    const res = await fetch("/api/blackbox");
    if (!res.ok) { console.error("Black-Box fetch failed:", res.status); return; }
    const data = await res.json();
    bbBadge.hidden = false;
    bbBadge.textContent = `600-Cycle Black-Box (CRC32: ${data.crc_valid ? "VALID" : "INVALID"} ${data.crc32_hex})`;
    btnScopeMode.hidden = false;
    bbControls.hidden = false;
    btnScopeMode.textContent = "View: Black-Box";
    scope.setBlackbox(data);
  } catch (err) {
    console.error("Black-Box fetch error:", err);
  }
}

function updatePermits(t) {
  const isFault = t.fsm_state === 7, isStandby = t.fsm_state === 2;
  if (permStart) {
    permStart.textContent = isFault ? "START: FAULT LATCHED" : (t.fsm_state >= 3 ? "START: RUNNING" : (isStandby ? "START: READY" : "START: INIT"));
    permStart.className = `perm-chip ${isFault ? "is-blocked" : (t.fsm_state >= 2 ? "is-ready" : "")}`;
  }
  if (permReset) {
    const canClr = isFault && t.v_bus < 50;
    permReset.textContent = !isFault ? "RESET: STANDBY" : (canClr ? "RESET: PERMITTED" : "RESET: Vbus>=50V");
    permReset.className = `perm-chip ${!isFault ? "" : (canClr ? "is-ready" : "is-blocked")}`;
  }
  if (permOta) {
    permOta.textContent = isStandby ? "OTA: PERMITTED" : "OTA: ST_STANDBY ONLY";
    permOta.className = `perm-chip ${isStandby ? "is-ready" : "is-blocked"}`;
  }
}

function applyFrame(frame) {
  const t = frame.telemetry;
  fsmBadge.textContent = t.fsm_state_name;
  fsmBadge.className = `state-badge ${stateClass(t.fsm_state)}`;
  otaBadge.textContent = `BANK ${t.active_bank_name} · ${t.running_version_str} · ${t.reset_reason_name}`;

  kpiVbusVal.textContent = `${t.v_bus.toFixed(1)} V`;
  kpiVbusNeedle.style.left = `${Math.min(97, Math.max(0, (t.v_bus / 950) * 100)).toFixed(0)}%`;
  const vCrit = t.v_bus > 860 || (t.v_bus < 720 && t.fsm_state === 5);
  kpiVbusNeedle.style.background = vCrit ? "var(--danger)" : "var(--ink-primary)";

  const maxKw = (t.i_cell_limit * (t.interleave_en ? 2 : 1)) * 0.8;
  const capKw = maxKw > 1 ? maxKw : 1000;
  powerCap.textContent = `${t.p_out_kw.toFixed(1)} / ${capKw.toFixed(0)} kW`;
  kpiPwrFill.style.width = `${Math.min(100, (t.p_out_kw / 1000) * 100).toFixed(0)}%`;
  kpiPwrFill.style.background = t.fsm_state === 6 ? "var(--warn)" : "#475569";

  kpiTjVal.textContent = `${t.tj_c.toFixed(1)} °C`;
  kpiTjNeedle.style.left = `${Math.min(97, Math.max(0, ((t.tj_c - 20) / 100) * 100)).toFixed(0)}%`;
  kpiTjNeedle.style.background = t.tj_c >= 105 ? "var(--danger)" : (t.tj_c >= 85 ? "var(--warn)" : "var(--ink-primary)");

  wcetFill.style.width = `${Math.min(100, (t.wcet_us / 20.0) * 100).toFixed(0)}%`;
  wcetFill.style.background = t.wcet_us >= 18 ? "var(--danger)" : (t.wcet_us >= 15 ? "var(--warn)" : "#475569");
  wcetVal.textContent = `${t.wcet_us.toFixed(1)} us`;
  wwdgBits.forEach((el) => el.classList.toggle("on", (t.wwdg_mask & Number(el.dataset.bit)) !== 0));

  btnSpeed.textContent = `Time: ${frame.speed_scale > 0.5 ? "1x" : "0.1x"}`;
  document.querySelectorAll("[data-toggle]").forEach((btn) => {
    btn.classList.toggle("active-toggle", Boolean(frame.toggles && frame.toggles[btn.dataset.toggle]));
  });

  updatePermits(t);
  updateLogs(frame);
  cabinet.update(t, frame.toggles);
  scope.pushSamples(frame.samples || [t]);
  sld.update(frame);
  scada.update(frame);
  alarms.update(t);

  if (t.blackbox_ready && t.blackbox_seq !== lastBbSeq) {
    lastBbSeq = t.blackbox_seq;
    fetchBlackbox();
  }
}

async function sendCmd(action) {
  try {
    const res = await fetch("/api/cmd", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      cmdStatus.textContent = `Command rejected (HTTP ${res.status})`;
      cmdStatus.style.color = "var(--danger)";
      return;
    }
    const data = await res.json();
    cmdStatus.textContent = data.message || "";
    cmdStatus.style.color = data.ok ? "var(--ok)" : "var(--danger)";
    if (data.state) applyFrame(data.state);
  } catch (err) {
    console.error("Command request error:", err);
    cmdStatus.textContent = "SCADA backend unreachable";
    cmdStatus.style.color = "var(--danger)";
  }
}

document.querySelectorAll("[data-cmd]").forEach((btn) => btn.addEventListener("click", () => sendCmd(btn.dataset.cmd)));

const btnCutaway = document.getElementById("btn-cutaway");
let cutaway = true;
btnCutaway.addEventListener("click", () => {
  cutaway = !cutaway; cabinet.setCutaway(cutaway); btnCutaway.textContent = `Cutaway: ${cutaway ? "ON" : "OFF"}`;
});

const btnLabels = document.getElementById("btn-labels");
let labelsOn = false;
btnLabels.addEventListener("click", () => {
  labelsOn = !labelsOn; cabinet.setLabelsVisible(labelsOn); btnLabels.textContent = `Labels: ${labelsOn ? "ON" : "OFF"}`;
});

document.querySelectorAll("[data-cam]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-cam]").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    cabinet.setCameraPreset(btn.dataset.cam);
  });
});

document.getElementById("btn-bb-reset-zoom").addEventListener("click", () => scope.resetZoom());
document.getElementById("annunciator-strip").addEventListener("click", () => activateRightTab("alarms"));

btnScopeMode.addEventListener("click", () => {
  if (scope.mode === "blackbox") { scope.setMode("live"); bbControls.hidden = true; btnScopeMode.textContent = "View: Live"; }
  else if (scope.bbData) { scope.setMode("blackbox"); bbControls.hidden = false; btnScopeMode.textContent = "View: Black-Box"; }
});

document.querySelectorAll("[data-rtab]").forEach((btn) => {
  btn.addEventListener("click", () => activateRightTab(btn.dataset.rtab));
});

function connectWs() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws/telemetry`);
  ws.onopen = () => { wsStatus.textContent = "LINK LIVE 50Hz"; wsStatus.className = "ws-pill is-live"; };
  ws.onmessage = (ev) => {
    try { applyFrame(JSON.parse(ev.data)); } catch (err) { console.error("Telemetry frame error:", err); }
  };
  ws.onclose = () => {
    wsStatus.textContent = "LINK RETRY"; wsStatus.className = "ws-pill";
    setTimeout(connectWs, 1000);
  };
}
connectWs();
