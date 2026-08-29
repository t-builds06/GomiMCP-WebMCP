import { getDisposalRule, prepareBulkyPickup, resolveItem } from "./rule-engine.js?v=20260829-judge2";

export const state = {
  municipality: "midori",
  municipalityData: null,
  lastResolvedItem: null,
  lastRuleResult: null,
  pendingAction: null,
  pendingActions: []
};

const els = {};

export async function loadMunicipalityRules(cityId) {
  const response = await fetch(`./rules/${cityId}.json`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Failed to load municipality rules: ${response.status}`);
  const manifest = await response.json();
  let data = manifest;
  if (manifest.format === "gzip-json") {
    if (typeof DecompressionStream !== "function") throw new Error("This browser cannot decompress the rule dataset.");
    const compressed = await fetch(`./rules/${manifest.file}`, { cache: "no-store" });
    if (!compressed.ok) throw new Error(`Failed to load compressed rules: ${compressed.status}`);
    const stream = compressed.body.pipeThrough(new DecompressionStream("gzip"));
    data = JSON.parse(await new Response(stream).text());
  }
  state.municipality = cityId;
  state.municipalityData = data;
  state.lastResolvedItem = null;
  state.lastRuleResult = null;
  state.pendingAction = null;
  state.pendingActions = [];
  return data;
}

export function renderOfficialCard(result) {
  state.lastRuleResult = result;
  const card = els.resultCard;
  card.hidden = false;

  if (result.status !== "resolved") {
    card.innerHTML = `<p class="eyebrow">OFFICIAL TEST RULE</p><h2>確認が必要です</h2><pre>${escapeHtml(JSON.stringify(result, null, 2))}</pre>`;
    return;
  }

  const fee = result.rule.fee === 0 ? "無料" : result.rule.fee == null ? "—" : `${result.rule.fee}円`;
  card.innerHTML = `
    <div class="card-head">
      <div>
        <p class="eyebrow">OFFICIAL TEST RULE</p>
        <h2>${escapeHtml(result.municipality.name)}</h2>
      </div>
      <span class="demo-badge">架空自治体データ</span>
    </div>
    <dl class="result-grid">
      <div><dt>品目</dt><dd>${escapeHtml(result.item.label)}</dd></div>
      <div><dt>区分</dt><dd>${escapeHtml(result.rule.category_label_ja)}</dd></div>
      <div><dt>手数料</dt><dd>${escapeHtml(fee)}</dd></div>
      <div><dt>収集日</dt><dd>${escapeHtml(result.rule.collection_day ?? "—")}</dd></div>
      <div><dt>予約</dt><dd>${result.rule.reservation_required ? "必要" : "不要"}</dd></div>
      <div><dt>Risk</dt><dd>${escapeHtml(result.item.risk_level)}</dd></div>
    </dl>
    ${result.item.risk_level === "high" ? '<p class="instruction"><strong>注意:</strong> High Risk品目です。AIによる自動確定は禁止され、公式記載の確認が必要です。</p>' : ""}
    <p class="instruction">${escapeHtml(result.rule.instruction_ja ?? "")}</p>
    <div class="provenance">
      <span>Rule version: ${escapeHtml(result.provenance.rule_version ?? "—")}</span>
      <span>Verified: ${escapeHtml(result.provenance.last_verified ?? "—")}</span>
    </div>`;
}

function contextFromQuery(query) {
  const quantityMatch = String(query).match(/(\d+)\s*(?:本|個|点|枚)?/);
  return {
    quantity: quantityMatch ? Number(quantityMatch[1]) : 1,
    contents_remaining: /中身(?:が)?(?:ある|あり|残)/.test(query) ? true
      : /中身(?:が)?(?:ない|なし)|使い切/.test(query) ? false : undefined
  };
}

export function showConfirmation(prepared) {
  state.pendingAction = prepared;
  const alreadyQueued = state.pendingActions.some((candidate) =>
    candidate.pickup.item_id === prepared.pickup.item_id &&
    candidate.pickup.quantity === prepared.pickup.quantity
  );
  if (!alreadyQueued) state.pendingActions.push(prepared);

  const dialog = els.confirmDialog;
  const pickups = state.pendingActions.map((candidate) => candidate.pickup);
  const knownTotal = pickups.every((pickup) => typeof pickup.total_fee === "number")
    ? pickups.reduce((sum, pickup) => sum + pickup.total_fee, 0)
    : null;
  els.confirmBody.innerHTML = `
    <div class="pickup-list">
      ${pickups.map((pickup) => `<div class="pickup-row">
        <div><strong>${escapeHtml(pickup.item)}</strong><span>数量 ${pickup.quantity}</span></div>
        <strong>${pickup.total_fee == null ? "料金未確定" : `${pickup.total_fee}円`}</strong>
      </div>`).join("")}
    </div>
    <p class="pickup-total"><span>${pickups.length}件の申込準備</span><strong>${knownTotal == null ? "合計料金は申込時に確認" : `合計 ${knownTotal}円`}</strong></p>
    <p class="muted">AI / Agent はここまでしか準備できません。確定は人間のクリックでのみ行います。</p>`;
  if (!dialog.open) dialog.showModal();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function handleCheck() {
  const query = els.query.value;
  const resolved = resolveItem(query, state.municipalityData);
  if (resolved.status !== "resolved") {
    renderOfficialCard(resolved);
    return;
  }
  state.lastResolvedItem = resolved.item_id;
  const result = getDisposalRule({ itemId: resolved.item_id, ...contextFromQuery(query) }, state.municipalityData);
  renderOfficialCard(result);

  els.prepareButton.hidden = !(result.status === "resolved" && result.rule.reservation_required);
}

function bindEvents() {
  els.municipality.addEventListener("change", async (event) => {
    await loadMunicipalityRules(event.target.value);
    els.cityName.textContent = state.municipalityData.municipality.name_en;
    els.query.value = "壊れた傘";
    els.prepareButton.hidden = true;
    els.resultCard.hidden = true;
  });

  els.checkButton.addEventListener("click", handleCheck);
  els.query.addEventListener("keydown", (event) => {
    if (event.key === "Enter") handleCheck();
  });

  els.prepareButton.addEventListener("click", () => {
    if (!state.lastResolvedItem) return;
    const prepared = prepareBulkyPickup({ itemId: state.lastResolvedItem, ...contextFromQuery(els.query.value) }, state.municipalityData);
    if (prepared.status === "confirmation_required") showConfirmation(prepared);
    else renderOfficialCard(prepared);
  });

  els.cancelConfirm.addEventListener("click", () => {
    state.pendingAction = null;
    state.pendingActions = [];
    els.confirmDialog.close("cancelled");
  });

  els.confirmAction.addEventListener("click", () => {
    if (!state.pendingAction) return;
    const summaries = state.pendingActions.map((candidate) => candidate.pickup);
    state.pendingAction = null;
    state.pendingActions = [];
    els.confirmDialog.close("confirmed");
    els.toast.textContent = `デモ確定: ${summaries.length}件（実際の予約・決済は行われません）`;
    els.toast.hidden = false;
    setTimeout(() => { els.toast.hidden = true; }, 5000);
  });
}

const toolActivities = new Map();

function outcomeFor(result) {
  if (!result) return { tone: "neutral", label: "completed" };
  if (result.status === "manual_review_required" || result.safety?.auto_confirmation_allowed === false || result.rule?.safety?.auto_confirmation_allowed === false) {
    return { tone: "danger", label: "manual_review_required" };
  }
  if (result.status === "confirmation_required") return { tone: "pause", label: "waiting for human confirmation" };
  if (result.status === "ambiguous") return { tone: "warning", label: "ambiguous — agent must ask" };
  return { tone: "success", label: result.status ?? "completed" };
}

function itemFor(activity) {
  const result = activity.result;
  return result?.item?.label ?? result?.rule?.item?.label ?? result?.pickup?.item ?? activity.input?.query ?? activity.input?.item_id ?? "";
}

function renderToolActivities() {
  const activities = [...toolActivities.values()];
  els.activityEmpty.hidden = activities.length > 0;
  els.activitySummary.hidden = activities.length === 0;
  els.activityTimeline.hidden = activities.length === 0;
  if (!activities.length) return;

  const completed = activities.filter((activity) => activity.phase === "completed");
  const counts = completed.reduce((map, activity) => map.set(activity.name, (map.get(activity.name) ?? 0) + 1), new Map());
  const highRisk = completed.filter((activity) => outcomeFor(activity.result).tone === "danger");
  const confirmations = completed.filter((activity) => activity.result?.status === "confirmation_required");

  els.activitySummary.innerHTML = `
    ${["resolve_item", "get_disposal_rule", "prepare_bulky_pickup"].map((name) => `
      <div class="activity-count ${counts.has(name) ? "active" : ""}">
        <span>${counts.has(name) ? "✓" : "·"} <code>${name}</code></span><strong>× ${counts.get(name) ?? 0}</strong>
      </div>`).join("")}
    ${highRisk.length ? `<div class="activity-alert danger"><strong>⚠ ${escapeHtml(itemFor(highRisk.at(-1)))}</strong><span>manual_review_required</span></div>` : ""}
    ${confirmations.length ? `<div class="activity-alert pause"><strong>⏸ bulky waste × ${confirmations.length}</strong><span>waiting for human confirmation</span></div>` : ""}`;

  els.activityTimeline.innerHTML = activities.map((activity) => {
    const outcome = activity.phase === "started" ? { tone: "running", label: "calling…" }
      : activity.phase === "failed" ? { tone: "danger", label: "failed" }
      : outcomeFor(activity.result);
    return `<li data-tone="${outcome.tone}"><i></i><div><strong>${escapeHtml(activity.name)}</strong>${itemFor(activity) ? `<span>${escapeHtml(itemFor(activity))}</span>` : ""}</div><code>${escapeHtml(outcome.label)}</code></li>`;
  }).join("");
}

async function startJudgeDemo() {
  toolActivities.clear();
  renderToolActivities();
  els.judgePrompt.hidden = false;
  els.municipality.value = "aoba";
  await loadMunicipalityRules("aoba");
  els.cityName.textContent = state.municipalityData.municipality.name_en;
  els.query.value = "";
  els.query.placeholder = "ChatGPT’s resolved tool calls appear above";
  els.prepareButton.hidden = true;
  els.resultCard.hidden = true;
  els.runJudgeDemo.textContent = "Reset Judge Demo";
  els.copyStatus.textContent = "Prompt ready";
  try {
    await navigator.clipboard.writeText(els.judgePromptText.textContent.trim());
    els.copyStatus.textContent = "Copied";
  } catch {
    // Clipboard access may be unavailable; the visible prompt remains usable.
  }
  els.activityPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

document.addEventListener("gomimcp:tool-activity", (event) => {
  toolActivities.set(event.detail.id, event.detail);
  renderToolActivities();
});

async function init() {
  Object.assign(els, {
    municipality: document.querySelector("#municipality"),
    cityName: document.querySelector("#city-name"),
    query: document.querySelector("#item-query"),
    checkButton: document.querySelector("#check-rule"),
    prepareButton: document.querySelector("#prepare-pickup"),
    resultCard: document.querySelector("#result-card"),
    confirmDialog: document.querySelector("#confirm-dialog"),
    confirmBody: document.querySelector("#confirm-body"),
    cancelConfirm: document.querySelector("#cancel-confirm"),
    confirmAction: document.querySelector("#confirm-action"),
    toast: document.querySelector("#toast"),
    runJudgeDemo: document.querySelector("#run-judge-demo"),
    judgePrompt: document.querySelector("#judge-prompt"),
    judgePromptText: document.querySelector("#judge-prompt-text"),
    copyStatus: document.querySelector("#copy-status"),
    activityPanel: document.querySelector(".activity-panel"),
    activityEmpty: document.querySelector("#activity-empty"),
    activitySummary: document.querySelector("#activity-summary"),
    activityTimeline: document.querySelector("#activity-timeline")
  });
  await loadMunicipalityRules(state.municipality);
  els.cityName.textContent = state.municipalityData.municipality.name_en;
  bindEvents();
  els.runJudgeDemo.addEventListener("click", startJudgeDemo);
  document.dispatchEvent(new CustomEvent("gomimcp:ready"));
}

init().catch((error) => {
  console.error(error);
  const root = document.querySelector("#result-card");
  root.hidden = false;
  root.innerHTML = `<h2>Initialization failed</h2><pre>${escapeHtml(error.message)}</pre>`;
});
