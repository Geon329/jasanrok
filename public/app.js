const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const html = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v, digits = 0) => Number(v).toLocaleString("ko-KR", { maximumFractionDigits: digits, minimumFractionDigits: digits });
const won = v => `${num(v)}원`;
const signed = (v, digits = 0) => `${v > 0 ? "+" : ""}${num(v, digits)}`;
const tone = v => v < 0 ? "loss" : v > 0 ? "profit" : "";
const money = (v, currency) => currency === "KRW" ? num(v) : `$${num(v, 2)}`;
const dateText = d => d.replaceAll("-", ".");

const assetClassOrder = ["국내ETF", "해외ETF", "국내주식", "해외주식", "채권"];
const assetColorVar = name => {
  const idx = assetClassOrder.indexOf(name);
  return `var(--chart-${idx >= 0 ? idx + 1 : 1})`;
};

const paths = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  trades: '<path d="M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4"/>',
  trend: '<path d="M3 3v18h18M7 14l4-4 4 3 6-8"/>',
  dividends: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M16 3v4M8 3v4M8 15h3"/>',
  bonds: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M9 15h2"/>',
  import: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-17.07 7.07 1.41-1.41m11.32-11.32 1.41-1.41"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;

/* Theme Toggle */
function currentTheme() {
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function syncThemeButtons() {
  const dark = currentTheme() === "dark";
  for (const btn of $$("[data-theme-toggle]")) {
    const iconBox = btn.querySelector(".theme-toggle-icon");
    const labelBox = btn.querySelector(".theme-toggle-label");
    if (iconBox) iconBox.innerHTML = icon(dark ? "sun" : "moon");
    if (labelBox) labelBox.textContent = dark ? "라이트 모드" : "다크 모드";
    btn.setAttribute("aria-pressed", String(dark));
    btn.setAttribute("aria-label", dark ? "라이트 모드로 전환" : "다크 모드로 전환");
  }
}
function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("jasanrok-theme", next); } catch {}
  syncThemeButtons();
}
for (const btn of $$("[data-theme-toggle]")) btn.addEventListener("click", toggleTheme);
syncThemeButtons();

/* Routes & Top Floating Pill Navigation */
const routes = {
  dashboard: "대시보드",
  trend: "자산 트렌드",
  dividends: "배당",
  bonds: "채권",
  trades: "거래내역",
  import: "CSV 가져오기",
  settings: "설정"
};
const primaryNav = [
  { key: "dashboard", label: "대시보드", mobileLabel: "홈" },
  { key: "trend", label: "트렌드", mobileLabel: "트렌드" },
  { key: "dividends", label: "배당", mobileLabel: "배당" },
  { key: "bonds", label: "채권", mobileLabel: "채권" },
  { key: "trades", label: "거래내역", mobileLabel: "거래" }
];
const utilNav = [
  { key: "import", label: "가져오기", title: "CSV 거래 가져오기" },
  { key: "settings", label: "설정", title: "증권사 API 설정" }
];
$("#nav").innerHTML = primaryNav.map(({ key, label }) =>
  `<a href="#${key}" data-route="${key}">${icon(key)}<span>${label}</span></a>`
).join("");
$("#util-nav").innerHTML = utilNav.map(({ key, label, title }) =>
  `<a href="#${key}" class="util-link" data-route="${key}" title="${title}" aria-label="${title}">${icon(key)}<span>${label}</span></a>`
).join("");
const mobileTabbar = $("#mobile-tabbar");
if (mobileTabbar) {
  mobileTabbar.innerHTML = primaryNav.map(({ key, mobileLabel }) =>
    `<a href="#${key}" data-route="${key}"><span class="tab-icon">${icon(key)}</span><span>${mobileLabel}</span></a>`
  ).join("");
}

/* State */
let settings = null, settingsError = "", settingsSeq = 0;
const checkResults = {};
let data, loading = false, syncingAll = false, syncingTrades = false, syncingDividends = false, autoSyncTimer = null, initialAutoSynced = false, route = "dashboard", lastRenderedRoute = "", range = "6M", trendMobileMetric = "value", allocationMode = "broker", holdingsSort = "default", dividendMode = "net", dividendYear = "2026", mobileFiltersOpen = false, preview = null, csvText = "";
const filters = { broker: "", account: "", instrument: "", side: "", from: "", to: "" };
const content = $("#content"), editor = $("#editor");
const shortTime = value => {
  if (!value) return "";
  const d = new Date(value), p = n => String(n).padStart(2, "0");
  return Number.isNaN(d.getTime()) ? "" : `${p(d.getHours())}:${p(d.getMinutes())}`;
};
function syncAllButtonsState() {
  for (const btn of $$("[data-sync-all]")) {
    btn.disabled = syncingAll || !(data?.connectedBrokers > 0);
    btn.classList.toggle("is-spinning", syncingAll);
    const span = btn.querySelector("span");
    if (span) span.textContent = syncingAll ? "동기화 중..." : (btn.dataset.syncAllLabel || "지금 동기화");
  }
}
async function runSyncAll({ silent = false } = {}) {
  if (syncingAll || window.__DEMO_API__ || !(data?.connectedBrokers > 0)) return;
  syncingAll = true;
  syncAllButtonsState();
  try {
    const res = await api("settings/sync-all", { method: "POST", body: "{}", timeout: 30000 });
    await load();
    if (route === "settings") loadSettings();
    if (!silent) {
      const okNames = res.results.filter(r => r.ok).map(r => `${r.name} ${r.syncedCount}종목`).join(" · ");
      const failNames = res.results.filter(r => !r.ok).map(r => `${r.name} 실패`).join(", ");
      announce(failNames ? `${okNames} 동기화 완료 (${failNames})` : `${okNames} 최신 잔고를 반영했습니다.`);
    }
  } catch (err) {
    if (!silent) announce(`동기화 실패: ${err.message}`);
  } finally {
    syncingAll = false;
    syncAllButtonsState();
  }
}
function syncTradesButtonsState() {
  for (const btn of $$("[data-sync-trades]")) {
    btn.disabled = syncingTrades || !(data?.connectedBrokers > 0);
    btn.classList.toggle("is-spinning", syncingTrades);
    const span = btn.querySelector("span");
    if (span) span.textContent = syncingTrades ? "기록 중..." : (btn.dataset.syncTradesLabel || "체결내역 가져오기");
  }
}
async function runSyncTrades() {
  if (syncingTrades || window.__DEMO_API__ || !(data?.connectedBrokers > 0)) return;
  syncingTrades = true;
  syncTradesButtonsState();
  try {
    const res = await api("settings/sync-trades", { method: "POST", body: "{}", timeout: 30000 });
    await load();
    const okList = res.results.filter(r => r.ok);
    const failNames = res.results.filter(r => !r.ok).map(r => `${r.name} 실패`).join(", ");
    if (res.totalInserted > 0) {
      announce(`매수 ${res.totalBuy}건 · 매도 ${res.totalSell}건 자동 기록 완료${failNames ? ` (${failNames})` : ""}`);
    } else {
      const fetched = okList.reduce((s, r) => s + (r.fetched || 0), 0);
      announce(fetched > 0 ? `조회된 ${fetched}건이 이미 모두 기록되어 있습니다.` : `최근 ${data.tradeSyncDays || 30}일간 매수·매도 체결내역이 없습니다.`);
    }
  } catch (err) {
    announce(`체결내역 가져오기 실패: ${err.message}`);
  } finally {
    syncingTrades = false;
    syncTradesButtonsState();
  }
}
function syncDividendsButtonsState() {
  for (const btn of $$("[data-sync-dividends]")) {
    btn.disabled = syncingDividends || !(data?.connectedBrokers > 0);
    btn.classList.toggle("is-spinning", syncingDividends);
    const span = btn.querySelector("span");
    if (span) span.textContent = syncingDividends ? "조회 중..." : (btn.dataset.syncDividendsLabel || "배당내역 가져오기");
  }
}
async function runSyncDividends() {
  if (syncingDividends || window.__DEMO_API__ || !(data?.connectedBrokers > 0)) return;
  syncingDividends = true;
  syncDividendsButtonsState();
  try {
    const res = await api("settings/sync-dividends", { method: "POST", body: "{}", timeout: 30000 });
    await load();
    const okList = res.results.filter(r => r.ok);
    const notes = okList.filter(r => r.note).map(r => r.note);
    if (res.totalInserted > 0) {
      announce(`배당 ${res.totalInserted}건 (세후 ${won(res.totalNetKrw)})을 배당 탭에 자동 기록했습니다.`);
    } else {
      const fetched = okList.reduce((s, r) => s + (r.fetched || 0), 0);
      announce(fetched > 0 ? `조회된 배당 ${fetched}건이 이미 모두 기록되어 있습니다.` : (notes[0] || `최근 ${data.dividendSyncDays || 365}일간 조회된 배당 내역이 없습니다.`));
    }
  } catch (err) {
    announce(`배당 가져오기 실패: ${err.message}`);
  } finally {
    syncingDividends = false;
    syncDividendsButtonsState();
  }
}
function scheduleAutoSync() {
  clearInterval(autoSyncTimer);
  autoSyncTimer = null;
  if (window.__DEMO_API__ || !data || data.dataMode !== "live" || !(data.connectedBrokers > 0)) return;
  const mins = Number(data.autoSyncMinutes || 0);
  if (mins <= 0) return;
  const intervalMs = mins * 60 * 1000;
  autoSyncTimer = setInterval(() => {
    if (!document.hidden && !editor.open && !syncingAll) runSyncAll({ silent: true });
  }, intervalMs);
  if (!initialAutoSynced) {
    initialAutoSynced = true;
    const lastTs = data.syncedAt ? Date.parse(data.syncedAt) : 0;
    if (!lastTs || Date.now() - lastTs >= intervalMs) {
      setTimeout(() => { if (!document.hidden && !editor.open && !syncingAll) runSyncAll({ silent: true }); }, 400);
    }
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden || window.__DEMO_API__ || !data || data.dataMode !== "live" || !(data.connectedBrokers > 0) || editor.open || syncingAll) return;
  const mins = Number(data.autoSyncMinutes || 0);
  if (mins <= 0) return;
  const lastTs = data.syncedAt ? Date.parse(data.syncedAt) : 0;
  if (!lastTs || Date.now() - lastTs >= mins * 60 * 1000) runSyncAll({ silent: true });
});

async function api(path, { timeout = 15000, ...options } = {}) {
  if (window.__DEMO_READY__) await window.__DEMO_READY__;
  if (window.__DEMO_API__) return window.__DEMO_API__(path, options);
  const response = await fetch(`/api/${path}`, { ...options, headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(timeout) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "요청을 처리하지 못했습니다.");
  return result;
}
function announce(message) {
  const node = $("#notification");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(announce.timer);
  announce.timer = setTimeout(() => { node.hidden = true; }, 5000);
}
async function load() {
  if (loading) return;
  loading = true;
  try {
    data = await api("state");
    render();
    scheduleAutoSync();
  } catch (e) {
    $("#totals").innerHTML = '<span class="muted small">합계를 확인할 수 없습니다</span>';
    content.innerHTML = `<div class="panel empty"><h1>기록을 불러오지 못했습니다</h1><p>${html(e.name === "TimeoutError" ? "서버 응답 시간이 초과되었습니다." : e.message)}</p><p>로컬 서버가 실행 중인지 확인하세요.</p><button class="button primary" id="retry">다시 불러오기</button></div>`;
    $("#retry").onclick = load;
  } finally {
    loading = false;
  }
}

const account = id => data.accounts.find(a => a.id === id);
const instrument = id => data.instruments.find(i => i.id === id);
const accountName = id => `${account(id).broker} · ${account(id).name}`;
function pageHead(title, subtitle, action = "") {
  return `<div class="page-head"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}
function addButton(kind) {
  return `<button class="button primary" data-add="${kind}">${icon("plus")}${kind === "trades" ? "거래 추가" : "배당 추가"}</button>`;
}
function table(headers, rows, label, cls = "", numFrom = 2) {
  return `<div class="table-scroll ${cls}" tabindex="0" role="region" aria-label="${label}"><table><thead><tr>${headers.map((h, n) => `<th scope="col"${n >= numFrom ? ' class="num"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan="${headers.length}"><div class="empty">조건에 맞는 항목이 없습니다.</div></td></tr>`}</tbody></table></div>`;
}

function render() {
  route = location.hash.slice(1) in routes ? location.hash.slice(1) : "dashboard";
  document.title = `${routes[route]} · 자산록`;
  const mobileTitle = $("#mobile-title");
  if (mobileTitle) mobileTitle.textContent = routes[route];
  for (const a of $$("[data-route]")) a.setAttribute("aria-current", a.dataset.route === route ? "page" : "false");

  const s = data.summary;
  $("#totals").innerHTML =
    `<div><span>매수</span><strong>${num(s.costKrw)}원</strong></div>` +
    `<div><span>평가</span><strong>${num(s.valueKrw)}원</strong></div>` +
    `<div><span>수익</span><strong class="${tone(s.unrealizedPnlKrw)}">${signed(s.unrealizedPnlKrw)}원</strong><span class="delta-pill ${tone(s.unrealizedPnlKrw)}">${signed(s.unrealizedReturnPct, 2)}%</span></div>`;

  const asOfChip = $("#asof-chip");
  if (asOfChip) {
    asOfChip.textContent = `기준일 ${dateText(data.asOf)}`;
    asOfChip.hidden = false;
  }
  const modeLabelEl = $("#data-mode-label");
  if (modeLabelEl) {
    if (data.dataMode === "live") {
      const t = shortTime(data.syncedAt);
      const autoTxt = !window.__DEMO_API__ && data.autoSyncMinutes > 0 ? ` · ${data.autoSyncMinutes}분 자동` : "";
      modeLabelEl.textContent = `API 동기화${t ? ` ${t}` : ""}${autoTxt}`;
    } else {
      modeLabelEl.textContent = "로컬 가짜 데이터";
    }
  }

  const routeChanged = lastRenderedRoute !== route;
  lastRenderedRoute = route;
  content.innerHTML = ({ dashboard, trades: tradePage, trend: trendPage, dividends: dividendPage, bonds: bondPage, import: importPage, settings: settingsPage }[route])();
  if (routeChanged) {
    content.classList.remove("page-enter");
    void content.offsetWidth;
    content.classList.add("page-enter");
  }
  wirePage();
  if (route === "settings") loadSettings();
}
window.addEventListener("hashchange", () => { if (data) { render(); window.scrollTo({ top: 0, behavior: "instant" }); } });

/* Dashboard */
let dashboardClasses = [];
function dashboard() {
  const s = data.summary;
  dashboardClasses = assetClassOrder.map((name, index) => ({
    name,
    index,
    value: data.holdings.filter(h => instrument(h.instrumentId).assetClass === name).reduce((sum, h) => sum + h.valueKrw, 0)
  }));
  let offset = 0;
  const arcs = dashboardClasses.map(c => {
    const pct = s.valueKrw ? (c.value / s.valueKrw) * 100 : 0;
    const gap = pct > 1.2 ? 0.8 : 0;
    const draw = Math.max(0, pct - gap);
    const circle = `<circle class="donut-arc" data-slice="${c.index}" cx="98" cy="98" r="74" fill="none" stroke="var(--chart-${c.index + 1})" stroke-width="22" pathLength="100" stroke-dasharray="${draw} ${100 - draw}" stroke-dashoffset="${-offset}" stroke-linecap="butt"/>`;
    offset += pct;
    return circle;
  }).join("");

  const brokers = [...new Set(data.accounts.map(a => a.broker))].map((name, index) => ({
    name,
    index,
    value: data.holdings.filter(h => account(h.accountId).broker === name).reduce((sum, h) => sum + h.valueKrw, 0)
  }));
  const allocationRows = allocationMode === "broker"
    ? brokers
    : data.accounts.map((a, index) => ({
      name: a.broker,
      detail: a.name,
      index: index % 5,
      value: data.holdings.filter(h => h.accountId === a.id).reduce((sum, h) => sum + h.valueKrw, 0)
    }));

  const usdRate = data.fxRates.find(f => f.currency === "USD")?.rate || 1400;

  const syncTime = shortTime(data.syncedAt);
  const dashSub = data.dataMode === "live"
    ? `${dateText(data.asOf)} 기준 · 최근 동기화 ${syncTime || "—"}${!window.__DEMO_API__ && data.autoSyncMinutes > 0 ? ` · ${data.autoSyncMinutes}분마다 자동 갱신` : ""}`
    : `${dateText(data.asOf)} 기준 · 가짜 데이터로 자산 현황을 살펴봅니다`;
  const dashAction = !window.__DEMO_API__ && data.connectedBrokers > 0
    ? `<div class="head-actions"><button type="button" class="button sync-now-btn${syncingAll ? " is-spinning" : ""}" data-sync-all data-sync-all-label="지금 동기화"${syncingAll ? " disabled" : ""}>${icon("refresh")}<span>${syncingAll ? "동기화 중..." : "지금 동기화"}</span></button>${addButton("trades")}</div>`
    : addButton("trades");

  return pageHead("대시보드", dashSub, dashAction) +
    `<section class="summary" aria-label="자산 요약">
      <div class="stat stat-hero">
        <div>
          <div class="stat-top">
            <span class="stat-label">총 평가금액</span>
            <span class="delta-pill ${tone(s.unrealizedPnlKrw)}">${signed(s.unrealizedReturnPct, 2)}%</span>
          </div>
          <div class="stat-value">${num(s.valueKrw)}<span class="stat-unit">원</span></div>
        </div>
        <div class="stat-foot">
          <span>매수원가 ${won(s.costKrw)}</span>
          <div class="meta-chips">
            <span class="meta-chip">증권사 ${brokers.length}</span>
            <span class="meta-chip">계좌 ${data.accounts.length}</span>
            <span class="meta-chip">종목 ${data.holdings.length}</span>
          </div>
        </div>
      </div>
      <div class="stat">
        <div>
          <div class="stat-top">
            <span class="stat-label">평가 수익</span>
            <span class="delta-pill ${tone(s.unrealizedPnlKrw)}">${s.unrealizedPnlKrw >= 0 ? "수익" : "손실"}</span>
          </div>
          <div class="stat-value ${tone(s.unrealizedPnlKrw)}">${signed(s.unrealizedPnlKrw)}<span class="stat-unit">원</span></div>
        </div>
        <div class="stat-foot">
          <span>실현 수익</span>
          <strong class="${tone(s.realizedPnlKrw)}">${signed(s.realizedPnlKrw)}원</strong>
        </div>
      </div>
      <div class="stat">
        <div>
          <div class="stat-top">
            <span class="stat-label">누적 수령 배당</span>
            <span class="meta-chip">세후</span>
          </div>
          <div class="stat-value">${num(s.dividendNetKrw)}<span class="stat-unit">원</span></div>
        </div>
        <div class="stat-foot">
          <span>지급일 환율 적용</span>
          <span>USD ${num(usdRate, 2)}원</span>
        </div>
      </div>
    </section>

    <div class="split">
      <section class="panel">
        <div class="section-head">
          <h2>자산 구성</h2>
          <span class="small muted">항목에 마우스를 올려 비중 확인</span>
        </div>
        <div class="allocation" id="allocation-widget">
          <div class="donut">
            <svg viewBox="0 0 196 196" role="img" aria-label="자산 유형별 비중. 오른쪽 범례에서 수치를 확인할 수 있습니다.">${arcs}</svg>
            <div class="donut-center" id="donut-center">
              <small>자산 유형</small>
              <strong>${dashboardClasses.filter(c => c.value > 0).length}가지</strong>
              <span class="donut-sub">총 ${num(s.valueKrw / 10000)}만원</span>
            </div>
          </div>
          <ul class="legend">
            ${dashboardClasses.map(c => {
              const pct = s.valueKrw ? (c.value / s.valueKrw) * 100 : 0;
              return `<li data-slice="${c.index}" tabindex="0"><i class="swatch" style="background:var(--chart-${c.index + 1})"></i><span><span class="legend-name">${c.name}</span><small>${num(c.value / 10000)}만원</small></span><strong>${num(pct, 1)}%</strong></li>`;
            }).join("")}
          </ul>
        </div>
      </section>

      <section class="panel">
        <div class="section-head">
          <h2>계좌별 자산</h2>
          <div class="range" aria-label="자산 배분 기준">
            <button type="button" data-allocation="broker" aria-pressed="${allocationMode === "broker"}">증권사</button>
            <button type="button" data-allocation="account" aria-pressed="${allocationMode === "account"}">계좌</button>
          </div>
        </div>
        <div class="bar-list">
          ${allocationRows.map(b => {
            const pct = s.valueKrw ? (b.value / s.valueKrw) * 100 : 0;
            const detail = b.detail || data.accounts.filter(a => a.broker === b.name).map(a => a.name).join(" · ");
            return `<div class="bar-row">
              <div class="bar-label">
                <span><span class="bar-label-main">${b.name}</span><small>${detail}</small></span>
                <span class="bar-label-right"><span class="bar-pct">${num(pct, 1)}%</span><strong>${num(b.value / 10000)}만원</strong></span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:var(--chart-${b.index + 1})"></div></div>
            </div>`;
          }).join("")}
        </div>
        <p class="note">${data.holdings.some(h => instrument(h.instrumentId)?.currency !== "KRW")
          ? `적용 환율 1 USD = ${num(usdRate, 2)}원 · 모든 평가금액은 원화(KRW)로 환산됩니다.`
          : `보유종목은 모두 원화(KRW) 자산입니다 · 참고 환율 1 USD = ${num(usdRate, 2)}원`}</p>
      </section>
    </div>

    <section class="panel table-panel">
      <div class="section-head">
        <div><h2>보유종목</h2><span class="count-chip">${data.holdings.length}</span></div>
        <div class="sort-controls">
          <div class="range" aria-label="보유종목 정렬">
            ${[["default", "기본순"], ["value", "평가금순"], ["return", "수익률순"], ["pnl", "수익금순"]].map(([key, label]) =>
              `<button type="button" data-sort="${key}" aria-pressed="${holdingsSort === key}">${label}</button>`
            ).join("")}
          </div>
          <a class="button quiet" href="#trades">거래내역 보기 →</a>
        </div>
      </div>
      ${holdingsTable()}
      <div class="holdings-mobile">
        ${sortedHoldings().map(h => {
          const i = instrument(h.instrumentId);
          const qtyText = i.assetClass === "채권" ? `${num(h.quantity)}좌` : `${num(h.quantity, h.quantity % 1 ? 2 : 0)}주`;
          const avgText = i.currency === "KRW" ? `${num(h.averagePrice)}원` : `$${num(h.averagePrice, 2)}`;
          const curText = i.currency === "KRW" ? `${num(h.currentPrice)}원` : `$${num(h.currentPrice, 2)}`;
          const t = tone(h.unrealizedPnlKrw);
          return `<details class="m-row">
            <summary class="m-row-main">
              <div class="m-row-left">
                <strong class="m-name"><i class="asset-dot" style="background:${assetColorVar(i.assetClass)}"></i><span>${html(i.name)}</span></strong>
                <span class="m-sub">${qtyText} · 평단 ${avgText}</span>
              </div>
              <div class="m-row-right">
                <strong class="m-val">${won(h.valueKrw)}</strong>
                <span class="m-sub ${t}">${signed(h.unrealizedPnlKrw)}원 (${signed(h.unrealizedReturnPct, 1)}%)</span>
              </div>
            </summary>
            <div class="m-row-detail">
              <div><span>현재가</span><strong>${curText}</strong></div>
              <div><span>계좌</span><strong>${html(accountName(h.accountId))}</strong></div>
              <div><span>누적 배당 (세후)</span><strong>${won(h.dividendNetKrw)}</strong></div>
              ${i.currency !== "KRW" ? `<div><span>적용 환율</span><strong>1 USD = ${num(h.fxRate, 2)}원</strong></div>` : `<div><span>종목코드</span><strong>${html(i.symbol)} · ${i.assetClass}</strong></div>`}
            </div>
          </details>`;
        }).join("")}
      </div>
      <div class="table-foot">매수원가는 잔여 보유분의 수수료 포함 이동평균 원가입니다. 수익은 배당을 제외한 미실현 손익입니다.</div>
    </section>`;
}

function wireDonutInteraction() {
  const widget = $("#allocation-widget");
  const center = $("#donut-center");
  if (!widget || !center || !data) return;
  const total = data.summary.valueKrw || 0;
  const defaultHtml = center.innerHTML;
  const setHighlight = idx => {
    const arcs = widget.querySelectorAll(".donut-arc");
    const items = widget.querySelectorAll(".legend li");
    if (idx === null) {
      arcs.forEach(el => { el.classList.remove("is-active", "is-dimmed"); });
      items.forEach(el => { el.classList.remove("is-active", "is-dimmed"); });
      center.innerHTML = defaultHtml;
      return;
    }
    const item = dashboardClasses[idx];
    if (!item) return;
    const pct = total ? (item.value / total) * 100 : 0;
    arcs.forEach(el => {
      const match = Number(el.dataset.slice) === idx;
      el.classList.toggle("is-active", match);
      el.classList.toggle("is-dimmed", !match);
    });
    items.forEach(el => {
      const match = Number(el.dataset.slice) === idx;
      el.classList.toggle("is-active", match);
      el.classList.toggle("is-dimmed", !match);
    });
    center.innerHTML = `<small>${html(item.name)}</small><strong>${num(pct, 1)}%</strong><span class="donut-sub">${num(item.value / 10000)}만원</span>`;
  };
  let lockedIdx = null;
  widget.querySelectorAll("[data-slice]").forEach(el => {
    const idx = Number(el.dataset.slice);
    el.addEventListener("mouseenter", () => { if (lockedIdx === null) setHighlight(idx); });
    el.addEventListener("focus", () => { if (lockedIdx === null) setHighlight(idx); });
    el.addEventListener("mouseleave", () => { if (lockedIdx === null) setHighlight(null); });
    el.addEventListener("blur", () => { if (lockedIdx === null) setHighlight(null); });
    el.addEventListener("click", () => {
      lockedIdx = lockedIdx === idx ? null : idx;
      setHighlight(lockedIdx);
    });
  });
}

function sortedHoldings() {
  const list = [...data.holdings];
  if (holdingsSort === "value") list.sort((a, b) => b.valueKrw - a.valueKrw);
  else if (holdingsSort === "return") list.sort((a, b) => b.unrealizedReturnPct - a.unrealizedReturnPct);
  else if (holdingsSort === "pnl") list.sort((a, b) => b.unrealizedPnlKrw - a.unrealizedPnlKrw);
  return list;
}

function holdingsTable() {
  return table(["종목", "계좌", "수량", "평단가", "현재가", "평가금", "수익금 / 수익률", "누적 배당"], sortedHoldings().map(h => {
    const i = instrument(h.instrumentId), a = account(h.accountId);
    const t = tone(h.unrealizedPnlKrw);
    return `<tr>
      <td class="holding-name">
        <strong>${html(i.name)}</strong>
        <span class="ticker"><i class="asset-dot" style="background:${assetColorVar(i.assetClass)}"></i>${html(i.symbol)} · ${i.assetClass}</span>
      </td>
      <td>${a.broker}<span class="secondary">${a.name}</span></td>
      <td class="num">${i.assetClass === "채권" ? `${num(h.quantity)}<span class="secondary">좌</span>` : num(h.quantity, 2)}</td>
      <td class="num">${money(h.averagePrice, i.currency)}<span class="secondary">${i.currency}</span></td>
      <td class="num">${money(h.currentPrice, i.currency)}<span class="secondary">${i.currency === "USD" ? `환율 ${num(h.fxRate, 2)}` : "KRW"}</span></td>
      <td class="num"><strong>${num(h.valueKrw)}</strong></td>
      <td class="num"><div class="pnl-cell"><strong class="${t}">${signed(h.unrealizedPnlKrw)}</strong><span class="pnl-badge ${t}">${signed(h.unrealizedReturnPct, 2)}%</span></div></td>
      <td class="num">${num(h.dividendNetKrw)}<span class="secondary">세후 KRW</span></td>
    </tr>`;
  }).join(""), "보유종목 표", "holdings-desktop");
}

/* Trades */
function activeFilterCount() {
  return Object.values(filters).filter(Boolean).length;
}
function filterMarkup() {
  const options = (items, value) => items.map(([v, label]) => `<option value="${html(v)}"${String(v) === value ? " selected" : ""}>${html(label)}</option>`).join("");
  const count = activeFilterCount();
  return `<div class="mobile-filter-bar">
    <button type="button" class="button mobile-filter-toggle" id="toggle-mobile-filters" aria-expanded="${mobileFiltersOpen}">
      <span>필터${count ? ` · ${count}개 적용` : ""}</span>
      <span class="small muted">${mobileFiltersOpen ? "접기" : "열기"}</span>
    </button>
    ${count ? '<button type="button" class="button quiet" id="clear-filters-mobile">초기화</button>' : ""}
  </div>
  <form class="filters${mobileFiltersOpen ? " is-open" : ""}" id="filters">
    <div class="field"><label for="filter-broker">증권사</label><select id="filter-broker" name="broker"><option value="">전체 증권사</option>${options([...new Set(data.accounts.map(a => a.broker))].map(x => [x, x]), filters.broker)}</select></div>
    <div class="field"><label for="filter-account">계좌</label><select id="filter-account" name="account"><option value="">전체 계좌</option>${options(data.accounts.filter(a => !filters.broker || a.broker === filters.broker).map(a => [a.id, `${a.broker} · ${a.name}`]), filters.account)}</select></div>
    <div class="field"><label for="filter-instrument">종목</label><select id="filter-instrument" name="instrument"><option value="">전체 종목</option>${options(data.instruments.map(i => [i.id, i.name]), filters.instrument)}</select></div>
    <div class="field"><label for="filter-side">구분</label><select id="filter-side" name="side"><option value="">전체</option>${options([["buy", "매수"], ["sell", "매도"]], filters.side)}</select></div>
    <div class="field"><label for="filter-from">시작일</label><input id="filter-from" name="from" type="date" value="${filters.from}"></div>
    <div class="field"><label for="filter-to">종료일</label><input id="filter-to" name="to" type="date" value="${filters.to}"></div>
    <button type="button" class="button" id="clear-filters">필터 지우기</button>
  </form>`;
}
function filteredTrades() {
  return data.trades.filter(t =>
    (!filters.broker || account(t.accountId).broker === filters.broker) &&
    (!filters.account || t.accountId === Number(filters.account)) &&
    (!filters.instrument || t.instrumentId === Number(filters.instrument)) &&
    (!filters.side || t.side === filters.side) &&
    (!filters.from || t.date >= filters.from) &&
    (!filters.to || t.date <= filters.to)
  ).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}
function tradeRows() {
  const trades = filteredTrades();
  const buyKrw = trades.filter(t => t.side === "buy").reduce((s, t) => s + t.quantity * t.price * t.fxRate, 0);
  const sellKrw = trades.filter(t => t.side === "sell").reduce((s, t) => s + t.quantity * t.price * t.fxRate, 0);
  const feeKrw = trades.reduce((s, t) => s + t.fee * t.fxRate, 0);
  const invalidDateOrder = filters.from && filters.to && filters.from > filters.to;
  return `<div class="section-head"><div><h2>거래 목록</h2><span class="count-chip">${trades.length}건</span></div><span class="small muted">통화별 단가 · 금액은 KRW 환산</span></div>
    ${invalidDateOrder ? '<div class="trade-summary-bar"><span class="error">시작일이 종료일보다 늦습니다. 기간을 다시 선택해 주세요.</span></div>' : trades.length ? `<div class="trade-summary-bar"><div><span>필터 매수 합계</span><strong class="profit">${won(buyKrw)}</strong></div><div><span>필터 매도 합계</span><strong class="loss">${won(sellKrw)}</strong></div><div><span>총 수수료 (KRW)</span><strong>${won(feeKrw)}</strong></div></div>` : ""}
    ${table(["거래일", "종목 / 계좌", "구분", "수량", "단가", "수수료", "거래금액", "관리"], trades.map(t => {
    const i = instrument(t.instrumentId);
    return `<tr>
      <td>${dateText(t.date)}</td>
      <td class="holding-name"><strong>${html(i.name)}</strong><span class="secondary">${html(accountName(t.accountId))}</span></td>
      <td class="num"><span class="side-pill ${t.side}">${t.side === "buy" ? "매수" : "매도"}</span></td>
      <td class="num">${num(t.quantity, 2)}</td>
      <td class="num">${money(t.price, i.currency)}<span class="secondary">${i.currency} · 환율 ${num(t.fxRate, 2)}</span></td>
      <td class="num">${money(t.fee, i.currency)}</td>
      <td class="num"><strong>${num(t.quantity * t.price * t.fxRate)}</strong></td>
      <td class="num"><button type="button" class="button quiet" data-edit="trades:${t.id}">수정</button><button type="button" class="button quiet danger" data-delete="trades:${t.id}">삭제</button></td>
    </tr>`;
  }).join(""), "거래 목록", "trades-desktop")}
    <div class="trades-mobile">
      ${trades.length ? trades.map(t => {
        const i = instrument(t.instrumentId);
        const amountKrw = t.quantity * t.price * t.fxRate;
        const qtyText = `${num(t.quantity, t.quantity % 1 ? 2 : 0)}${i.assetClass === "채권" ? "좌" : "주"}`;
        const priceText = i.currency === "KRW" ? `${num(t.price)}원` : `$${num(t.price, 2)}`;
        return `<details class="m-row">
          <summary class="m-row-main">
            <div class="m-row-left">
              <strong class="m-name"><span>${html(i.name)}</span></strong>
              <span class="m-sub">${t.date.slice(2).replaceAll("-", ".")} · ${qtyText} · ${priceText}</span>
            </div>
            <div class="m-row-right">
              <strong class="m-val ${t.side === "buy" ? "profit" : "loss"}">${t.side === "buy" ? "매수" : "매도"} ${won(amountKrw)}</strong>
              <span class="m-sub">${html(accountName(t.accountId))}</span>
            </div>
          </summary>
          <div class="m-row-detail">
            <div><span>수수료</span><strong>${money(t.fee, i.currency)} ${i.currency}</strong></div>
            <div><span>적용 환율</span><strong>${i.currency === "KRW" ? "1 (KRW)" : `${num(t.fxRate, 2)}원`}</strong></div>
            <div class="m-row-actions">
              <button type="button" class="button quiet" data-edit="trades:${t.id}">수정</button>
              <button type="button" class="button quiet danger" data-delete="trades:${t.id}">삭제</button>
            </div>
          </div>
        </details>`;
      }).join("") : '<div class="empty">조건에 맞는 항목이 없습니다.</div>'}
    </div>`;
}
function apiExecutionsSection() {
  const execs = data.apiExecutions || [];
  if (!execs.length && data.dataMode !== "live") return "";
  const buys = execs.filter(x => x.side === "buy").length;
  const sells = execs.filter(x => x.side === "sell").length;
  const canSync = !window.__DEMO_API__ && (data.connectedBrokers > 0);
  return `<section class="panel table-panel api-exec-panel" aria-label="매수 / 매도 자동 기록">
    <div class="section-head">
      <div><h2>매수 / 매도 자동 기록</h2><span class="count-chip">총 ${execs.length}건 · 매수 ${buys} · 매도 ${sells}</span></div>
      ${canSync ? `<button type="button" class="button quiet sync-now-btn${syncingTrades ? " is-spinning" : ""}" data-sync-trades data-sync-trades-label="체결내역 동기화"${syncingTrades ? " disabled" : ""}>${icon("refresh")}<span>${syncingTrades ? "기록 중..." : "체결내역 동기화"}</span></button>` : ""}
    </div>
    ${execs.length ? `${table(["거래일", "종목 / 계좌", "구분", "수량", "체결단가", "수수료", "체결금액"], execs.map(x => `<tr>
      <td>${dateText(x.date)}</td>
      <td class="holding-name"><strong>${html(x.name)}</strong><span class="secondary">${html(x.brokerName)} · ${html(x.accountName)}</span></td>
      <td class="num"><span class="side-pill ${x.side}">${x.side === "buy" ? "매수" : "매도"}</span></td>
      <td class="num">${num(x.quantity, x.quantity % 1 ? 2 : 0)}</td>
      <td class="num">${money(x.price, x.currency)}<span class="secondary">${x.currency}${x.currency !== "KRW" ? ` · 환율 ${num(x.fxRate, 2)}` : ""}</span></td>
      <td class="num">${money(x.fee, x.currency)}</td>
      <td class="num"><strong>${num(x.quantity * x.price * x.fxRate)}</strong></td>
    </tr>`).join(""), "증권사 API 매수/매도 자동 기록", "trades-desktop")}
    <div class="trades-mobile">
      ${execs.map(x => {
        const amountKrw = x.quantity * x.price * x.fxRate;
        const qtyText = `${num(x.quantity, x.quantity % 1 ? 2 : 0)}주`;
        const priceText = x.currency === "KRW" ? `${num(x.price)}원` : `$${num(x.price, 2)}`;
        return `<details class="m-row">
          <summary class="m-row-main">
            <div class="m-row-left">
              <strong class="m-name"><span>${html(x.name)}</span></strong>
              <span class="m-sub">${x.date.slice(2).replaceAll("-", ".")} · ${qtyText} · ${priceText}</span>
            </div>
            <div class="m-row-right">
              <strong class="m-val ${x.side === "buy" ? "profit" : "loss"}">${x.side === "buy" ? "매수" : "매도"} ${won(amountKrw)}</strong>
              <span class="m-sub">${html(x.brokerName)}</span>
            </div>
          </summary>
          <div class="m-row-detail">
            <div><span>계좌</span><strong>${html(x.accountName)}</strong></div>
            <div><span>수수료</span><strong>${money(x.fee, x.currency)} ${x.currency}</strong></div>
          </div>
        </details>`;
      }).join("")}
    </div>` : `<div class="empty">최근 ${data.tradeSyncDays || 30}일간 자동 기록된 매수·매도 체결내역이 없습니다. 증권사에서 매수·매도하면 다음 동기화 시 자동으로 기록됩니다.</div>`}
  </section>`;
}
function tradePage() {
  return pageHead("거래내역", "거래를 수정하면 보유 수량과 모든 집계가 즉시 다시 계산됩니다.", addButton("trades")) +
    apiExecutionsSection() +
    filterMarkup() +
    `<section class="panel table-panel" id="trade-results">${tradeRows()}</section>`;
}

/* Trend Interactive Chart */
let trendChartState = null;
function chartLine(points) {
  if (!points.length) {
    trendChartState = null;
    return '<div class="empty">이 기간의 가격 기록이 없습니다.</div>';
  }
  const mobile = innerWidth <= 760;
  const mode = mobile ? trendMobileMetric : "both";
  const w = mobile ? Math.max(280, innerWidth - 64) : 1000, h = mobile ? 240 : 300;
  const left = mobile ? 46 : 68, right = mobile ? 14 : 58, top = 18, bottom = 34;
  const iw = w - left - right, ih = h - top - bottom;
  const max = Math.max(...points.map(p => Math.max(p.costKrw, p.valueKrw))) * 1.12 || 1;
  const minPct = Math.min(0, ...points.map(p => p.returnPct)) - 2;
  const maxPct = Math.max(...points.map(p => p.returnPct)) + 5;
  const x = n => left + (points.length === 1 ? 0.5 : n / (points.length - 1)) * iw;
  const y = v => top + ih * (1 - v / max);
  const yp = v => top + ih * (1 - (v - minPct) / (maxPct - minPct));

  const stride = Math.max(1, Math.floor(points.length / 260));
  const entries = points.map((p, n) => ({ p, n })).filter(({ n }) => n % stride === 0 || n === points.length - 1);
  const line = (key, fn) => entries.map(({ p, n }) => `${x(n).toFixed(1)},${fn(p[key]).toFixed(1)}`).join(" ");
  const valuePoints = line("valueKrw", y);
  const returnPoints = line("returnPct", yp);
  const baseY = (top + ih).toFixed(1);
  const firstX = x(entries[0].n).toFixed(1);
  const lastX = x(entries[entries.length - 1].n).toFixed(1);
  const areaPoints = mode === "return"
    ? `${firstX},${baseY} ${returnPoints} ${lastX},${baseY}`
    : `${firstX},${baseY} ${valuePoints} ${lastX},${baseY}`;

  trendChartState = { points, mode, w, h, left, right, top, bottom, iw, ih, max, minPct, maxPct };
  const steps = mobile ? [0, 1, 2, 3] : [0, 1, 2, 3, 4];
  const div = steps.length - 1;

  return `<div class="chart-stage" id="trend-chart-stage">
    <svg class="chart" id="trend-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="매수원가, 평가금액, 수익률 추이. 아래 일별 내역에서 숫자를 확인하세요.">
      <defs>
        <linearGradient id="trend-area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${mode === "return" ? "var(--chart-4)" : "var(--chart-1)"}" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="${mode === "return" ? "var(--chart-4)" : "var(--chart-1)"}" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      ${steps.map(n => {
        const yy = top + (ih * n) / div;
        const leftLabel = mode === "return"
          ? `${num(maxPct - ((maxPct - minPct) * n) / div, 0)}%`
          : (mobile ? `${num((max * (1 - n / div)) / 1e8, 1)}억` : `${num((max * (1 - n / div)) / 10000)}만`);
        const rightLabel = mode === "both" ? `<text x="${w - right + 8}" y="${yy + 4}">${num(maxPct - ((maxPct - minPct) * n) / div, 0)}%</text>` : "";
        return `<line class="gridline" x1="${left}" x2="${w - right}" y1="${yy}" y2="${yy}"/>
          <text x="${left - 8}" y="${yy + 4}" text-anchor="end">${leftLabel}</text>${rightLabel}`;
      }).join("")}
      <polygon points="${areaPoints}" fill="url(#trend-area-grad)"/>
      ${mode !== "return" ? `<polyline points="${line("costKrw", y)}" fill="none" stroke="var(--chart-3)" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ""}
      ${mode !== "return" ? `<polyline points="${valuePoints}" fill="none" stroke="var(--chart-1)" stroke-width="2.6" vector-effect="non-scaling-stroke"/>` : ""}
      ${mode !== "value" ? `<polyline points="${returnPoints}" fill="none" stroke="var(--chart-4)" stroke-width="${mode === "return" ? "2.5" : "2"}"${mode === "both" ? ' stroke-dasharray="5 4"' : ""} vector-effect="non-scaling-stroke"/>` : ""}
      <line class="chart-crosshair" id="trend-crosshair" x1="0" x2="0" y1="${top}" y2="${top + ih}"/>
      <circle class="chart-dot" id="trend-dot-cost" r="4" fill="var(--chart-3)"/>
      <circle class="chart-dot" id="trend-dot-value" r="4.8" fill="var(--chart-1)"/>
      <circle class="chart-dot" id="trend-dot-pct" r="4.5" fill="var(--chart-4)"/>
      ${(mobile ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map(n => {
        const index = Math.round((points.length - 1) * n);
        const anchor = n === 0 ? "start" : n === 1 ? "end" : "middle";
        return `<text x="${x(index)}" y="${h - 8}" text-anchor="${mobile ? anchor : "middle"}">${points[index].date.slice(2).replaceAll("-", ".")}</text>`;
      }).join("")}
      <rect id="trend-hit" x="${left}" y="${top}" width="${iw}" height="${ih}" fill="transparent" style="cursor:crosshair"/>
    </svg>
    <div class="chart-tooltip" id="trend-tooltip" aria-hidden="true"></div>
  </div>`;
}

function wireTrendInteraction() {
  const stage = $("#trend-chart-stage");
  const svg = $("#trend-svg");
  const hit = $("#trend-hit");
  const tooltip = $("#trend-tooltip");
  if (!stage || !svg || !hit || !tooltip || !trendChartState) return;

  const { points, mode, w, left, right, top, iw, ih, max, minPct, maxPct } = trendChartState;
  const crosshair = $("#trend-crosshair");
  const dotValue = $("#trend-dot-value");
  const dotCost = $("#trend-dot-cost");
  const dotPct = $("#trend-dot-pct");

  const showAt = clientX => {
    const rect = svg.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const svgX = relX * w;
    const norm = Math.max(0, Math.min(1, (svgX - left) / iw));
    const idx = points.length === 1 ? 0 : Math.round(norm * (points.length - 1));
    const p = points[idx];
    const cx = left + (points.length === 1 ? 0.5 : idx / (points.length - 1)) * iw;
    const cyVal = top + ih * (1 - p.valueKrw / max);
    const cyCost = top + ih * (1 - p.costKrw / max);
    const cyPct = top + ih * (1 - (p.returnPct - minPct) / (maxPct - minPct));

    crosshair.setAttribute("x1", cx);
    crosshair.setAttribute("x2", cx);
    crosshair.classList.add("is-visible");
    if (mode !== "return") {
      dotValue.setAttribute("cx", cx); dotValue.setAttribute("cy", cyVal); dotValue.classList.add("is-visible");
      dotCost.setAttribute("cx", cx); dotCost.setAttribute("cy", cyCost); dotCost.classList.add("is-visible");
    }
    if (mode !== "value") {
      dotPct.setAttribute("cx", cx); dotPct.setAttribute("cy", cyPct); dotPct.classList.add("is-visible");
    }

    const pnl = p.valueKrw - p.costKrw;
    tooltip.innerHTML =
      `<div class="chart-tooltip-date">${dateText(p.date)}</div>` +
      `<div class="chart-tooltip-row"><span><i class="swatch" style="background:var(--chart-1)"></i>평가금액</span><strong>${won(p.valueKrw)}</strong></div>` +
      `<div class="chart-tooltip-row"><span><i class="swatch" style="background:var(--chart-3)"></i>매수원가</span><strong>${won(p.costKrw)}</strong></div>` +
      `<div class="chart-tooltip-row"><span><i class="swatch" style="background:var(--chart-4)"></i>평가수익</span><strong class="${tone(pnl)}">${signed(pnl)}원 (${signed(p.returnPct, 2)}%)</strong></div>`;

    tooltip.classList.add("is-visible");
    const stageW = stage.clientWidth;
    const tipW = tooltip.offsetWidth || 200;
    const rightAxisPx = (right / w) * stageW;
    const px = (cx / w) * stageW;
    const placeLeft = px + tipW + rightAxisPx + 16 > stageW;
    tooltip.style.left = `${Math.max(6, placeLeft ? px - tipW - 10 : px + 10)}px`;
  };

  const hide = () => {
    crosshair.classList.remove("is-visible");
    dotValue.classList.remove("is-visible");
    dotCost.classList.remove("is-visible");
    dotPct.classList.remove("is-visible");
    tooltip.classList.remove("is-visible");
  };

  hit.addEventListener("pointermove", e => showAt(e.clientX));
  hit.addEventListener("pointerdown", e => showAt(e.clientX));
  stage.addEventListener("pointerleave", hide);
}

function trendPoints() {
  const months = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "3Y": 36, "5Y": 60 };
  const start = new Date(`${data.asOf}T00:00:00Z`);
  if (months[range]) start.setUTCMonth(start.getUTCMonth() - months[range]);
  return data.trend.filter(p => range === "전체" || p.date >= start.toISOString().slice(0, 10));
}
function trendPage() {
  const points = trendPoints(), last = points.at(-1), first = points[0];
  const valueDelta = last && first ? last.valueKrw - first.valueKrw : 0;
  const returnDelta = last && first ? last.returnPct - first.returnPct : 0;
  const mobile = innerWidth <= 760;
  return pageHead("자산 트렌드", data.dataMode === "live" ? "동기화된 일별 시세·환율과 거래 원장으로 계산한 자산 변화입니다." : "일별 가짜 시세·환율과 거래 원장으로 계산한 자산 변화입니다.") +
    `<section class="panel">
      <div class="section-head">
        <h2>자산의 흐름</h2>
        <div class="range" aria-label="조회 기간">${["1M", "3M", "6M", "1Y", "3Y", "5Y", "전체"].map(r => `<button type="button" data-range="${r}" aria-pressed="${r === range}">${r}</button>`).join("")}</div>
      </div>
      ${last ? `<div class="trend-summary desktop-only-grid">
        <div class="trend-tile"><small>현재 평가금액</small><strong>${won(last.valueKrw)}</strong><span class="tile-sub">매수원가 ${won(last.costKrw)}</span></div>
        <div class="trend-tile"><small>기간 평가금액 변화 (${range})</small><strong class="${tone(valueDelta)}">${signed(valueDelta)}원</strong><span class="tile-sub">기간 시작 ${won(first.valueKrw)}</span></div>
        <div class="trend-tile"><small>현재 평가 수익률</small><strong class="${tone(last.returnPct)}">${signed(last.returnPct, 2)}%</strong><span class="tile-sub">기간 변화 ${signed(returnDelta, 2)}%p</span></div>
      </div>
      <div class="mobile-kpi-card">
        <div class="mobile-kpi-main">
          <span class="small muted">현재 평가금액 (${range} 변화)</span>
          <strong>${won(last.valueKrw)}</strong>
          <span class="mobile-kpi-delta ${tone(valueDelta)}">${signed(valueDelta)}원 · 수익률 ${signed(last.returnPct, 2)}% (${signed(returnDelta, 2)}%p)</span>
        </div>
        <div class="mobile-kpi-foot"><span>매수원가 ${won(last.costKrw)}</span><span>${dateText(first.date)} ~ ${dateText(last.date)}</span></div>
      </div>
      <div class="trend-mobile-bar">
        <div class="range" aria-label="차트 지표 선택">
          <button type="button" data-trend-metric="value" aria-pressed="${trendMobileMetric === "value"}">금액 추이</button>
          <button type="button" data-trend-metric="return" aria-pressed="${trendMobileMetric === "return"}">수익률</button>
        </div>
        <span class="small muted">터치하여 확인</span>
      </div>
      <div class="chart-info desktop-only-flex"><span>${dateText(first.date)} — ${dateText(last.date)}</span><span>차트 위에 마우스를 올리면 일별 상세 수치를 볼 수 있습니다</span></div>` : ""}
      ${chartLine(points)}
      <div class="chart-legend">
        ${(!mobile || trendMobileMetric === "value") ? '<span><i class="swatch" style="background:var(--chart-3)"></i>매수원가</span><span><i class="swatch" style="background:var(--chart-1)"></i>평가금액</span>' : ""}
        ${(!mobile || trendMobileMetric === "return") ? `<span><i class="swatch" style="background:var(--chart-4)"></i>수익률${mobile ? "" : " (점선)"}</span>` : ""}
      </div>
    </section>
    <p class="note">수익률 = (평가금액 − 잔여 매수원가) ÷ 잔여 매수원가. 실현 손익·배당을 포함한 시간가중 수익률이 아닙니다.</p>
    <details class="panel table-panel tree">
      <summary>일별 계산 내역 <span class="num">${points.length}일</span></summary>
      ${table(["날짜", "매수원가", "평가금액", "평가 수익률"], [...points].reverse().map(p => `<tr><td>${dateText(p.date)}</td><td class="num">${num(p.costKrw)}</td><td class="num">${num(p.valueKrw)}</td><td class="num ${tone(p.returnPct)}">${signed(p.returnPct, 2)}%</td></tr>`).join(""), "일별 자산 내역", "", 1)}
    </details>`;
}

/* Dividends Interactive Chart */
let dividendChartState = null;
function dividendValue(d) { return (d.gross - (dividendMode === "net" ? d.tax : 0)) * d.fxRate; }
function dividendChart(months, max, total) {
  const mobile = innerWidth <= 760, w = mobile ? Math.max(260, innerWidth - 72) : 1000, left = mobile ? 40 : 64, iw = w - left - 16, step = iw / 12;
  const peakValue = Math.max(...months.map(m => m.value));
  dividendChartState = { months, total, w, left, step };

  return `<div class="chart-stage" id="div-chart-stage">
    <svg class="chart" id="div-svg" viewBox="0 0 ${w} 300" preserveAspectRatio="none" role="img" aria-label="${dividendYear}년 월별 배당 차트. 아래 월별 내역에서 금액을 확인하세요.">
      <defs>
        <linearGradient id="div-bar-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--chart-1)"/>
          <stop offset="100%" stop-color="var(--chart-1)" stop-opacity="0.65"/>
        </linearGradient>
        <linearGradient id="div-bar-peak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--chart-2)"/>
          <stop offset="100%" stop-color="var(--chart-1)"/>
        </linearGradient>
      </defs>
      ${[0, 1, 2, 3].map(n => {
        const val = max * (1 - n / 3);
        const label = max >= 30000 ? `${num(val / 10000)}만` : `${num(Math.round(val))}원`;
        return `<line class="gridline" x1="${left}" x2="${w - 8}" y1="${24 + n * 74}" y2="${24 + n * 74}"/><text x="${left - 10}" y="${28 + n * 74}" text-anchor="end">${label}</text>`;
      }).join("")}
      ${months.map((m, n) => {
        const barH = Math.max(m.value > 0 ? 4 : 0, (m.value / max) * 222);
        const barX = left + n * step + step * 0.22;
        const barW = step * 0.56;
        const isPeak = m.value > 0 && m.value === peakValue;
        return `<rect class="chart-bar" data-month="${n}" x="${barX}" y="${246 - barH}" width="${barW}" height="${barH}" rx="6" fill="url(#${isPeak ? "div-bar-peak" : "div-bar-grad"})"><title>${m.month}월 ${won(m.value)}</title></rect>
          <text x="${left + n * step + step * 0.5}" y="278" text-anchor="middle">${m.month}${mobile ? "" : "월"}</text>`;
      }).join("")}
    </svg>
    <div class="chart-tooltip" id="div-tooltip" aria-hidden="true"></div>
  </div>`;
}

function wireDividendInteraction() {
  const stage = $("#div-chart-stage");
  const tooltip = $("#div-tooltip");
  if (!stage || !tooltip || !dividendChartState) return;
  const { months, total, w, left, step } = dividendChartState;
  const bars = stage.querySelectorAll(".chart-bar");

  const highlight = idx => {
    if (idx === null) {
      bars.forEach(b => b.classList.remove("is-active", "is-dimmed"));
      tooltip.classList.remove("is-visible");
      return;
    }
    const m = months[idx];
    const share = total ? (m.value / total) * 100 : 0;
    bars.forEach(b => {
      const match = Number(b.dataset.month) === idx;
      b.classList.toggle("is-active", match);
      b.classList.toggle("is-dimmed", !match);
    });
    tooltip.innerHTML =
      `<div class="chart-tooltip-date">${dividendYear}년 ${m.month}월</div>` +
      `<div class="chart-tooltip-row"><span>${dividendMode === "net" ? "세후 수령액" : "세전 수령액"}</span><strong>${won(m.value)}</strong></div>` +
      `<div class="chart-tooltip-row"><span>연간 비중</span><strong>${num(share, 1)}%</strong></div>`;
    tooltip.classList.add("is-visible");
    const stageW = stage.clientWidth;
    const tipW = tooltip.offsetWidth || 190;
    const cx = ((left + idx * step + step * 0.5) / w) * stageW;
    const leftPos = Math.max(8, Math.min(stageW - tipW - 8, cx - tipW / 2));
    tooltip.style.left = `${leftPos}px`;
  };

  bars.forEach(bar => {
    const idx = Number(bar.dataset.month);
    bar.addEventListener("mouseenter", () => highlight(idx));
    bar.addEventListener("click", () => highlight(idx));
  });
  stage.addEventListener("mouseleave", () => highlight(null));
}

function dividendPage() {
  const years = [...new Set(data.dividends.map(d => d.date.slice(0, 4)))].sort().reverse();
  if (!years.includes(dividendYear)) dividendYear = years[0] || data.asOf.slice(0, 4);
  const own = data.dividends.filter(d => d.date.startsWith(dividendYear));
  const months = Array.from({ length: 12 }, (_, n) => ({
    month: n + 1,
    value: own.filter(d => Number(d.date.slice(5, 7)) === n + 1).reduce((s, d) => s + dividendValue(d), 0)
  }));
  const max = Math.max(...months.map(m => m.value), 1) * 1.15;
  const total = own.reduce((s, d) => s + dividendValue(d), 0);
  const asOfMonth = Number(data.asOf.slice(5, 7));
  const avgMonths = dividendYear === data.asOf.slice(0, 4)
    ? Math.max(1, months[asOfMonth - 1]?.value > 0 ? asOfMonth : asOfMonth - 1)
    : 12;
  const monthlyAvg = total / avgMonths;
  const modeLabel = dividendMode === "net" ? "세후" : "세전";

  const divAction = !window.__DEMO_API__ && data.connectedBrokers > 0
    ? `<div class="head-actions"><button type="button" class="button sync-now-btn${syncingDividends ? " is-spinning" : ""}" data-sync-dividends data-sync-dividends-label="배당 동기화"${syncingDividends ? " disabled" : ""}>${icon("refresh")}<span>${syncingDividends ? "조회 중..." : "배당 동기화"}</span></button>${addButton("dividends")}</div>`
    : addButton("dividends");

  return pageHead("배당", "지급일 환율로 환산한 연도·월별 배당 기록입니다.", divAction) +
    `<section class="panel">
      <div class="section-head dividend-head">
        <h2>월별 수령액</h2>
        <div class="actions dividend-controls">
          <select id="dividend-year" class="inline-select" aria-label="조회 연도">${(years.length ? years : [dividendYear]).map(y => `<option value="${y}"${y === dividendYear ? " selected" : ""}>${y}년</option>`).join("")}</select>
          <div class="range" aria-label="세금 기준">${[["net", "세후"], ["gross", "세전"]].map(([key, label]) => `<button type="button" data-mode="${key}" aria-pressed="${dividendMode === key}">${label}</button>`).join("")}</div>
        </div>
      </div>
      <div class="trend-summary desktop-only-grid">
        <div class="trend-tile"><small>${dividendYear}년 합계 (${modeLabel})</small><strong>${won(total)}</strong></div>
        <div class="trend-tile"><small>월 평균 수령액 (${avgMonths}개월 기준)</small><strong>${won(monthlyAvg)}</strong></div>
        <div class="trend-tile"><small>지급 건수</small><strong>${own.length}건</strong></div>
      </div>
      <div class="mobile-kpi-card">
        <div class="mobile-kpi-main">
          <span class="small muted">${dividendYear}년 합계 (${modeLabel})</span>
          <strong>${won(total)}</strong>
        </div>
        <div class="mobile-kpi-foot"><span>월 평균 ${won(monthlyAvg)} (${avgMonths}개월)</span><span>${own.length}건 지급</span></div>
      </div>
      ${dividendChart(months, max, total)}
    </section>
    <section class="tree">
      <div class="section-head"><h2>배당 내역</h2><span class="muted small">연도 → 월 → 종목 (${modeLabel})</span></div>
      <div class="panel table-panel">
        ${years.length ? years.map(y => {
          const yearRecords = data.dividends.filter(d => d.date.startsWith(y));
          return `<details${y === dividendYear ? " open" : ""}>
            <summary><strong>${y}년</strong><span class="count-chip">${yearRecords.length}건</span><span class="num">${won(yearRecords.reduce((s, d) => s + dividendValue(d), 0))}</span></summary>
            ${[...new Set(yearRecords.map(d => d.date.slice(0, 7)))].sort().reverse().map((month, n) => {
              const records = data.dividends.filter(d => d.date.startsWith(month));
              return `<details${y === dividendYear && n === 0 ? " open" : ""}>
                <summary>${Number(month.slice(5))}월<span class="num">${won(records.reduce((s, d) => s + dividendValue(d), 0))}</span></summary>
                ${table(["종목 / 지급일", "계좌", "세전", "세금", `${modeLabel} (KRW)`, "관리"], records.map(d => {
                  const i = instrument(d.instrumentId);
                  return `<tr>
                    <td class="holding-name"><strong>${html(i.name)}</strong><span class="secondary">${dateText(d.date)}</span></td>
                    <td>${html(accountName(d.accountId))}</td>
                    <td class="num">${money(d.gross, i.currency)}<span class="secondary">${i.currency}</span></td>
                    <td class="num">${money(d.tax, i.currency)}</td>
                    <td class="num"><strong>${num(dividendValue(d))}</strong><span class="secondary">환율 ${num(d.fxRate, 2)}</span></td>
                    <td class="num"><button type="button" class="button quiet" data-edit="dividends:${d.id}">수정</button><button type="button" class="button quiet danger" data-delete="dividends:${d.id}">삭제</button></td>
                  </tr>`;
                }).join(""), `${month} 배당 내역`, "dividends-desktop")}
                <div class="dividends-mobile">
                  ${records.map(d => {
                    const i = instrument(d.instrumentId);
                    return `<details class="m-row">
                      <summary class="m-row-main">
                        <div class="m-row-left">
                          <strong class="m-name"><span>${html(i.name)}</span></strong>
                          <span class="m-sub">${d.date.slice(2).replaceAll("-", ".")} · ${html(accountName(d.accountId))}</span>
                        </div>
                        <div class="m-row-right">
                          <strong class="m-val">${won(dividendValue(d))}</strong>
                          <span class="m-sub">세전 ${money(d.gross, i.currency)} ${i.currency}</span>
                        </div>
                      </summary>
                      <div class="m-row-detail">
                        <div><span>세금</span><strong>${money(d.tax, i.currency)} ${i.currency}</strong></div>
                        <div><span>적용 환율</span><strong>${i.currency === "KRW" ? "1 (KRW)" : `${num(d.fxRate, 2)}원`}</strong></div>
                        <div class="m-row-actions">
                          <button type="button" class="button quiet" data-edit="dividends:${d.id}">수정</button>
                          <button type="button" class="button quiet danger" data-delete="dividends:${d.id}">삭제</button>
                        </div>
                      </div>
                    </details>`;
                  }).join("")}
                </div>
              </details>`;
            }).join("")}
          </details>`;
        }).join("") : '<div class="empty">배당 내역이 없습니다. 배당 추가로 첫 기록을 입력하세요.</div>'}
      </div>
    </section>`;
}

/* Bonds */
function bondPage() {
  const totalBondValue = data.bonds.reduce((s, b) => s + b.valueKrw, 0);
  const annualInterestKrw = data.bonds.reduce((s, b) => s + b.quantity * b.faceValue * (b.couponRate / 100) * b.fxRate, 0);
  const nextEvents = data.bonds.flatMap(b => b.schedule[0] ? [{ date: b.schedule[0].date, amount: b.schedule[0].interestKrw, name: instrument(b.instrumentId).name }] : []).sort((a, b) => a.date.localeCompare(b.date));
  const nextEvent = nextEvents[0];
  const mobile = innerWidth <= 760;

  return pageHead("채권", "보유 채권의 표면금리, 이자 지급일, 만기 원금 일정을 확인하세요.") +
    `<div class="notice">예상 일정은 현재 보유 수량 기준입니다. 이자는 세전이며 외화는 ${dateText(data.asOf)} 환율로 환산합니다.</div>
    ${data.bonds.length ? `<div class="trend-summary bond-summary desktop-only-grid">
      <div class="trend-tile"><small>보유 채권 총 평가금액</small><strong>${won(totalBondValue)}</strong><span class="tile-sub">총 ${data.bonds.length}개 종목</span></div>
      <div class="trend-tile"><small>연간 예상 세전 이자</small><strong>${won(annualInterestKrw)}</strong><span class="tile-sub">현재 보유 수량 · 기준일 환율</span></div>
      <div class="trend-tile"><small>가장 빠른 이자 지급일</small><strong>${nextEvent ? dateText(nextEvent.date) : "—"}</strong><span class="tile-sub">${nextEvent ? `${html(nextEvent.name)} · ${won(nextEvent.amount)}` : "예정 일정 없음"}</span></div>
    </div>
    <div class="mobile-kpi-card bond-mobile-summary">
      <div class="mobile-kpi-main">
        <span class="small muted">보유 채권 총 평가금액 (${data.bonds.length}종목)</span>
        <strong>${won(totalBondValue)}</strong>
      </div>
      <div class="mobile-kpi-foot"><span>연 예상 이자 ${won(annualInterestKrw)}</span><span>다음 지급 ${nextEvent ? dateText(nextEvent.date) : "—"}</span></div>
    </div>` : ""}
    <div class="bond-grid tree">
      ${data.bonds.length ? data.bonds.map(b => {
        const i = instrument(b.instrumentId);
        const totalInterest = b.schedule.reduce((s, item) => s + item.interestKrw, 0);
        const totalPrincipal = b.schedule.reduce((s, item) => s + item.principalKrw, 0);
        const t = tone(b.unrealizedPnlKrw);
        return `<section class="panel bond-card">
          <div class="bond-card-head">
            <div class="bond-card-left">
              <div class="bond-title">${html(i.name)}</div>
              <p class="muted small">연 ${num(b.couponRate, 2)}% · 만기 ${dateText(b.maturityDate)} · ${i.currency}</p>
            </div>
            <div class="bond-card-right">
              <strong>${won(b.valueKrw)}</strong>
              <span class="small ${t}">${signed(b.unrealizedPnlKrw)}원 (${signed(b.unrealizedReturnPct, 1)}%)</span>
            </div>
          </div>
          <p class="bond-submeta small muted">${html(accountName(b.accountId))} · ${num(b.quantity)}좌 (액면 ${money(b.faceValue, i.currency)})</p>
          <dl class="bond-values">
            <div><dt>평가금액</dt><dd>${won(b.valueKrw)}<div class="bond-pnl ${t}">${signed(b.unrealizedPnlKrw)}원 (${signed(b.unrealizedReturnPct, 2)}%)</div></dd></div>
            <div><dt>표면금리 (연)</dt><dd>${num(b.couponRate, 2)}%</dd></div>
            <div><dt>보유 수량 / 단위 액면</dt><dd>${num(b.quantity)}좌 / ${money(b.faceValue, i.currency)}</dd></div>
            <div><dt>만기일</dt><dd>${dateText(b.maturityDate)}</dd></div>
          </dl>
          <details${mobile ? "" : " open"}>
            <summary>이자·원금 지급 일정 <span class="num">${b.schedule.length}회</span></summary>
            ${table(["예정일", "세전 이자", "만기 원금"], b.schedule.map(s => `<tr><td>${dateText(s.date)}</td><td class="num">${num(s.interestKrw)}</td><td class="num">${s.principalKrw ? `<strong>${num(s.principalKrw)}</strong>` : "—"}</td></tr>`).join(""), `${i.name} 지급 일정`, "", 1)}
            <div class="bond-foot"><span>향후 총 세전 이자 <strong>${won(totalInterest)}</strong></span><span>만기 원금 <strong>${won(totalPrincipal)}</strong></span></div>
            <p class="note">금액 단위: KRW · 채권 가격은 단위 액면 1개당 가격입니다.</p>
          </details>
        </section>`;
      }).join("") : '<div class="panel empty">보유 채권이 없습니다. 거래내역에서 채권 매수를 입력하세요.</div>'}
    </div>`;
}

/* CSV Import */
function importPage() {
  const sampleItems = [["kiwoom", "키움증권"], ["korea-investment", "한국투자증권"], ["nh", "NH 나무"]];
  return pageHead("CSV 가져오기", "파일을 선택하거나 끌어다 놓아 검토한 뒤 거래 원장에 한 번에 반영합니다.") +
    `<div class="import-grid">
      <section class="panel stack">
        <h2>거래 파일 선택</h2>
        <div class="dropzone" id="csv-dropzone">
          <div class="field">
            <label for="csv-file">UTF-8 / EUC-KR(CP949) CSV 파일 선택 또는 드래그 앤 드롭 · 최대 1MB / 1,000행</label>
            <input id="csv-file" type="file" accept=".csv,text/csv">
          </div>
        </div>
        <div class="field">
          <label for="csv-text">또는 CSV 내용 직접 붙여넣기</label>
          <textarea id="csv-text" spellcheck="false" placeholder="broker,account,symbol,date,side,quantity,price,fee,fxRate">${html(csvText)}</textarea>
        </div>
        <div class="actions"><button type="button" class="button primary" id="preview-csv">가져올 거래 검토</button></div>
        <p class="error" id="csv-error" role="alert"></p>
      </section>
      <aside class="panel stack">
        <h2>샘플로 시작하기</h2>
        <p class="muted small">아래 파일은 증권사 이름을 사용한 가짜 거래이며, 실제 증권사 원본 양식이 아닌 앱 공통 형식입니다. 바로 불러와 흐름을 시험할 수 있습니다.</p>
        <div class="sample-links">
          ${sampleItems.map(([file, name]) =>
            `<div class="sample-row">
              <span class="sample-name">${name} 샘플 CSV</span>
              <div class="sample-actions">
                <button type="button" class="button quiet sample-load" data-load-sample="${file}">바로 불러오기</button>
                <a class="sample-dl" href="./samples/${file}.csv" download title="${name} 샘플 다운로드" aria-label="${name} 샘플 CSV 다운로드">↓</a>
              </div>
            </div>`
          ).join("")}
        </div>
        <ol class="help-list">
          <li>샘플을 <strong>바로 불러오기</strong> 하거나 CSV 파일을 왼쪽 영역에 끌어다 놓으세요.</li>
          <li>미리보기에서 계좌·종목·수수료·원화 금액과 오류 여부를 확인하세요.</li>
          <li>가져온 거래는 거래내역에서 언제든 수정하거나 삭제할 수 있습니다.</li>
        </ol>
        <details class="ref-details">
          <summary>허용 계좌 · 종목코드 · 입력 기준 보기</summary>
          <div class="ref-body">
            <div>
              <strong>등록 계좌 (broker / account)</strong>
              <ul class="ref-chips">${data.accounts.map(a => `<li><code>${html(a.broker)}</code> / <code>${html(a.name)}</code></li>`).join("")}</ul>
            </div>
            <div>
              <strong>등록 종목코드 (symbol)</strong>
              <ul class="ref-chips">${data.instruments.map(i => `<li><code>${html(i.symbol)}</code> ${html(i.name)} (${i.currency})</li>`).join("")}</ul>
            </div>
            <p class="small muted">• 날짜 범위: 2020-12-01 ~ ${data.asOf} · 구분: <code>buy</code> / <code>sell</code> · 원화 환율: <code>1</code><br>• Excel에서 편집할 때는 <code>005930</code> 같은 종목코드 앞자리 0이 사라지지 않도록 텍스트 형식으로 저장하세요.</p>
          </div>
        </details>
        <p class="small muted">완전히 같은 거래는 중복으로 건너뜁니다. 오류가 있는 파일은 한 행도 반영하지 않습니다.</p>
      </aside>
    </div>
    <div id="csv-preview" class="import-preview">${preview ? previewMarkup() : ""}</div>`;
}
function previewMarkup() {
  const totalKrw = preview.rows.reduce((sum, t) => sum + t.quantity * t.price * t.fxRate, 0);
  return `<section class="panel table-panel">
    <div class="section-head">
      <div><h2>검토 결과</h2><span class="count-chip">${preview.rows.length}건 · 중복 제외 ${preview.duplicates}건</span>${preview.rows.length ? `<span class="small muted">총 거래금액 ${won(totalKrw)}</span>` : ""}</div>
      ${!preview.errors.length && preview.rows.length ? '<button type="button" class="button primary" id="commit-csv">검토한 거래 가져오기</button>' : ""}
    </div>
    ${preview.errors.length
      ? `<div class="empty error">${preview.errors.map(html).join("<br>")}</div>`
      : table(["거래일", "종목 / 계좌", "구분", "수량", "단가", "수수료", "거래금액 (KRW)"], preview.rows.map(t => {
        const i = instrument(t.instrumentId);
        return `<tr>
          <td>${dateText(t.date)}</td>
          <td><strong>${html(i.name)}</strong><span class="secondary">${html(accountName(t.accountId))}</span></td>
          <td class="num"><span class="side-pill ${t.side}">${t.side === "buy" ? "매수" : "매도"}</span></td>
          <td class="num">${num(t.quantity, 2)}</td>
          <td class="num">${money(t.price, i.currency)}<span class="secondary">${i.currency} · 환율 ${num(t.fxRate, 2)}</span></td>
          <td class="num">${money(t.fee, i.currency)}<span class="secondary">${i.currency}</span></td>
          <td class="num"><strong>${num(t.quantity * t.price * t.fxRate)}</strong></td>
        </tr>`;
      }).join(""), "가져올 거래 미리보기")}
    <div class="table-foot">공통 열: broker, account, symbol, date, side, quantity, price, fee, fxRate</div>
  </section>`;
}

/* Settings */
const timeText = value => {
  const d = new Date(value), p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const brokerOf = id => settings.brokers.find(b => b.id === id);
function settingsPage() {
  const autoMin = Number(data?.autoSyncMinutes ?? 5);
  const autoTrade = data?.autoTradeSync !== false;
  const tradeDays = Number(data?.tradeSyncDays ?? 30);
  const autoDiv = data?.autoDividendSync !== false;
  const divDays = Number(data?.dividendSyncDays ?? 365);
  const execs = data?.apiExecutions || [];
  const buys = execs.filter(x => x.side === "buy").length;
  const sells = execs.filter(x => x.side === "sell").length;
  const divCount = data?.dividends?.length || 0;
  const divNetKrw = data?.summary?.dividendNetKrw || 0;
  const lastTxt = data?.syncedAt ? `최근 동기화 ${timeText(data.syncedAt)}` : "아직 동기화 기록 없음";
  const tradeLastTxt = data?.tradeSyncedAt ? `최근 확인 ${timeText(data.tradeSyncedAt)}` : "아직 조회 기록 없음";
  const divLastTxt = data?.dividendSyncedAt ? `최근 확인 ${timeText(data.dividendSyncedAt)}` : "아직 조회 기록 없음";
  const canSync = !window.__DEMO_API__ && (data?.connectedBrokers > 0);
  const autoOpts = [[0, "끄기 (수동)"], [1, "1분마다"], [5, "5분마다 (권장)"], [15, "15분마다"], [30, "30분마다"]];
  const dayOpts = [[7, "최근 7일"], [30, "최근 30일"], [90, "최근 90일"]];
  const divDayOpts = [[90, "최근 90일"], [180, "최근 180일"], [365, "최근 1년"]];
  return pageHead("설정", "증권사 Open API 연결, 자동 잔고 동기화, 매수/매도 및 배당 자동 기록을 관리합니다.") +
    `<div class="notice">조회 전용 연결이며 주문 기능은 없습니다. 키와 계좌번호는 Windows 자격 증명 관리자에만 저장합니다. 연결 후 <strong>잔고 데이터 가져오기</strong>를 한 번 실행하면 이후 대시보드에서 자동·원클릭 갱신됩니다.</div>
    <h2 class="settings-subheading">자동 잔고 동기화</h2>
    <section class="panel autosync-bar" aria-label="자동 잔고 동기화">
      <div class="autosync-info">
        <h3>보유잔고 · 현재가 주기적 갱신</h3>
        <p class="small muted">앱이 열려 있을 때 연결된 증권사의 최신 보유잔고·현재가를 자동으로 갱신합니다. · ${html(lastTxt)}</p>
      </div>
      <div class="autosync-controls">
        <label class="visually-hidden" for="auto-sync-select">자동 동기화 주기</label>
        <select id="auto-sync-select"${window.__DEMO_API__ ? " disabled" : ""}>${autoOpts.map(([v, l]) => `<option value="${v}"${v === autoMin ? " selected" : ""}>${l}</option>`).join("")}</select>
        <button type="button" class="button primary sync-now-btn${syncingAll ? " is-spinning" : ""}" data-sync-all data-sync-all-label="전체 지금 동기화"${!canSync || syncingAll ? " disabled" : ""}>${icon("refresh")}<span>${syncingAll ? "동기화 중..." : "전체 지금 동기화"}</span></button>
      </div>
    </section>
    <h2 class="settings-subheading">매수 / 매도 자동 기록</h2>
    <section class="panel autosync-bar" aria-label="매수 / 매도 자동 기록">
      <div class="autosync-info">
        <h3>체결내역 자동 수집 <span class="count-chip">누적 ${execs.length}건 · 매수 ${buys} · 매도 ${sells}</span></h3>
        <p class="small muted">증권사에서 매수·매도한 체결내역을 중복 없이 거래내역 화면에 자동으로 기록합니다. · ${html(tradeLastTxt)}</p>
      </div>
      <div class="autosync-controls">
        <label class="visually-hidden" for="trade-sync-enabled">매수 / 매도 자동 기록 사용</label>
        <select id="trade-sync-enabled"${window.__DEMO_API__ ? " disabled" : ""}>
          <option value="1"${autoTrade ? " selected" : ""}>자동 기록 켜기</option>
          <option value="0"${!autoTrade ? " selected" : ""}>끄기 (수동)</option>
        </select>
        <label class="visually-hidden" for="trade-sync-days">조회 기간</label>
        <select id="trade-sync-days"${window.__DEMO_API__ ? " disabled" : ""}>${dayOpts.map(([v, l]) => `<option value="${v}"${v === tradeDays ? " selected" : ""}>${l}</option>`).join("")}</select>
        <button type="button" class="button sync-now-btn${syncingTrades ? " is-spinning" : ""}" data-sync-trades data-sync-trades-label="체결내역 가져오기"${!canSync || syncingTrades ? " disabled" : ""}>${icon("refresh")}<span>${syncingTrades ? "기록 중..." : "체결내역 가져오기"}</span></button>
      </div>
    </section>
    <h2 class="settings-subheading">배당금 자동 기록</h2>
    <section class="panel autosync-bar" aria-label="배당금 자동 기록">
      <div class="autosync-info">
        <h3>배당 · ETF 분배금 자동 수집 <span class="count-chip">${divCount}건 · 세후 ${won(divNetKrw)}</span></h3>
        <p class="small muted">한국투자(국내)·토스(국내+미국)·NH(국내) 배당금을 중복 없이 배당 탭에 기록합니다. · ${html(divLastTxt)}</p>
      </div>
      <div class="autosync-controls">
        <label class="visually-hidden" for="div-sync-enabled">배당금 자동 기록 사용</label>
        <select id="div-sync-enabled"${window.__DEMO_API__ ? " disabled" : ""}>
          <option value="1"${autoDiv ? " selected" : ""}>자동 기록 켜기</option>
          <option value="0"${!autoDiv ? " selected" : ""}>끄기 (수동)</option>
        </select>
        <label class="visually-hidden" for="div-sync-days">배당 조회 기간</label>
        <select id="div-sync-days"${window.__DEMO_API__ ? " disabled" : ""}>${divDayOpts.map(([v, l]) => `<option value="${v}"${v === divDays ? " selected" : ""}>${l}</option>`).join("")}</select>
        <button type="button" class="button sync-now-btn${syncingDividends ? " is-spinning" : ""}" data-sync-dividends data-sync-dividends-label="배당내역 가져오기"${!canSync || syncingDividends ? " disabled" : ""}>${icon("refresh")}<span>${syncingDividends ? "조회 중..." : "배당내역 가져오기"}</span></button>
      </div>
    </section>
    <h2 class="settings-subheading">증권사 API 연결</h2>
    <div id="broker-cards" class="broker-grid">${brokerCards()}</div>`;
}
function brokerCards() {
  if (!settings) return settingsError
    ? `<div class="panel empty"><h2>연결 상태를 불러오지 못했습니다</h2><p>${html(settingsError)}</p><button type="button" class="button primary" id="retry-settings">다시 불러오기</button></div>`
    : '<div class="panel empty" role="status">연결 상태를 확인하고 있습니다.</div>';
  return settings.brokers.map(brokerCard).join("");
}
function stepsMarkup(steps) {
  return steps.map(s => `<li><strong>${html(s.label)}</strong> ${html(s.detail)}${s.expiresAt ? ` · 만료 ${timeText(s.expiresAt)}` : ""}</li>`).join("");
}
function brokerCard(b) {
  const c = b.connection, connected = c.status !== "none", result = checkResults[b.id];
  const [statusLabel, statusClass] = { none: ["연결 안 됨", ""], connected: ["연결됨", "ok"], error: ["오류", "fail"] }[c.status];
  const facts = connected
    ? [["마지막 확인", timeText(c.checkedAt)], ["환경", c.environmentLabel], ...(c.accountMasked ? [["계좌", c.accountMasked]] : [])]
    : [["필요한 정보", b.needs], ["연결 테스트", b.testSummary]];
  const error = c.status === "error" ? c.message : result?.error;

  return `<section class="panel broker-card" aria-labelledby="broker-${b.id}">
    <div class="broker-head">
      <div><h2 id="broker-${b.id}">${html(b.name)}</h2><p class="small muted">${html(b.service)}</p></div>
      <span class="status ${statusClass}">${statusLabel}</span>
    </div>
    <dl class="broker-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${html(v)}</dd></div>`).join("")}</dl>
    ${error ? `<p class="error" role="alert">${html(error)}</p>` : ""}
    ${result?.steps && c.status === "connected" ? `<ul class="check-steps" aria-label="최근 확인 결과">${stepsMarkup(result.steps)}</ul>` : ""}
    <div class="actions">
      ${connected
        ? `<button type="button" class="button check-button${c.status === "error" ? " primary" : ""}" data-check="${b.id}">다시 확인</button><button type="button" class="button" data-connect="${b.id}">키 변경</button><button type="button" class="button danger" data-disconnect="${b.id}">연결 해제</button>`
        : `<button type="button" class="button primary" data-connect="${b.id}">연결하기</button><button type="button" class="button" data-guide="${b.id}">발급 방법 보기</button>`}
    </div>
    ${c.status === "connected"
      ? `<button type="button" class="button primary sync-button" data-sync="${b.id}">잔고 데이터 가져오기</button>`
      : `<button type="button" class="button sync-button" disabled>연결 후 데이터 가져오기 가능</button>`}
  </section>`;
}
function paintSettings(focus) {
  const node = $("#broker-cards");
  if (route !== "settings" || !node) return;
  node.innerHTML = brokerCards();
  if (focus) $(focus)?.focus();
}
async function loadSettings(focus) {
  const seq = ++settingsSeq;
  try {
    const result = await api("settings");
    if (seq !== settingsSeq) return;
    settings = result; settingsError = "";
  } catch (e) {
    if (seq !== settingsSeq) return;
    settings = null;
    settingsError = e.name === "TimeoutError" ? "서버 응답 시간이 초과되었습니다." : e.message;
  }
  paintSettings(focus);
}
async function checkBroker(id, button) {
  if (button.disabled) return;
  button.disabled = true; button.textContent = "확인 중";
  try {
    checkResults[id] = { steps: (await api(`settings/${id}/check`, { method: "POST", body: "{}", timeout: 30000 })).steps };
    announce(`${brokerOf(id).name} 연결을 확인했습니다.`);
  } catch (e) {
    checkResults[id] = { error: e.name === "TimeoutError" ? "30초 안에 응답을 받지 못했습니다. 아래 상태는 서버에 저장된 마지막 결과입니다." : e.message };
  }
  await loadSettings(`[data-check="${id}"]`);
}
function openConnect(id, mode) {
  const b = brokerOf(id);
  const envKeys = Array.isArray(b.environments) && b.environments.length ? b.environments : Object.keys(settings.environments);
  const environment = envKeys.includes(b.connection.environment) ? b.connection.environment : envKeys[0];
  const field = f => `<div class="field"><label for="connect-${f.name}">${html(f.label)}</label><input id="connect-${f.name}" name="${f.name}" type="${f.type}" value="${html(f.value || "")}"${f.pattern ? ` pattern="${f.pattern}" inputmode="${f.inputmode}"` : ""}${f.hint ? ` aria-describedby="hint-${f.name}"` : ""} autocomplete="off" spellcheck="false" required>${f.hint ? `<p class="small muted" id="hint-${f.name}">${html(f.hint)}</p>` : ""}</div>`;
  editor.classList.add("wide");
  editor.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${html(b.name)} 연결</h2><button type="button" class="button quiet" data-close aria-label="닫기" title="닫기">${icon("close")}</button></div>
    <div class="connect-grid">
      <section class="guide" aria-labelledby="guide-title">
        <h3 id="guide-title" tabindex="-1">키 발급 방법</h3>
        <ol class="steps">${b.steps.map(s => `<li>${html(s)}</li>`).join("")}</ol>
        <h3>알아둘 점</h3>
        <ul class="guide-notes">${b.notes.map(n => `<li>${html(n)}</li>`).join("")}</ul>
        <h3>공식 안내</h3>
        <ul class="guide-links">${b.links.map(([label, href]) => `<li><a href="${html(href)}" target="_blank" rel="noopener noreferrer">${html(label)}<span class="visually-hidden"> (새 창)</span><span aria-hidden="true">↗</span></a></li>`).join("")}</ul>
      </section>
      <form id="connect-form" class="connect-form" aria-labelledby="connect-title" autocomplete="off">
        <h3 id="connect-title">연결하기</h3>
        ${b.fields.map(field).join("")}
        <div class="field"><label for="connect-environment">환경</label><select id="connect-environment" name="environment" aria-describedby="hint-environment">${envKeys.map(key => `<option value="${key}"${key === environment ? " selected" : ""}>${settings.environments[key]}</option>`).join("")}</select><p class="small muted" id="hint-environment">${html(b.environmentHint)}</p></div>
        <p class="small muted">연결 테스트: ${html(b.testSummary)}. 성공하면 키를 Windows 자격 증명 관리자에 저장하고, 실패하면 저장하지 않습니다.</p>
        <div id="connect-result" aria-live="polite"></div>
        <div class="dialog-actions"><button type="button" class="button" data-close>닫기</button><button class="button primary" id="connect-test">연결 테스트</button></div>
      </form>
    </div>`;
  editor.showModal();
  (mode === "form" ? $("#connect-form input") : $("#guide-title")).focus();
  $("#connect-form").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.currentTarget, button = $("#connect-test"), output = $("#connect-result");
    if (button.disabled) return;
    const values = Object.fromEntries(new FormData(form));
    for (const control of form.elements) control.disabled = true;
    editor.dataset.busy = "true"; button.textContent = "확인 중";
    output.innerHTML = `<p class="small muted">${html(b.name)} 서버에 연결하고 있습니다.</p>`;
    try {
      const result = await api(`settings/${id}/test`, { method: "POST", body: JSON.stringify(values), timeout: 30000 });
      form.reset(); checkResults[id] = { steps: result.steps };
      output.innerHTML = `<div class="result ok"><p><strong>연결됨</strong> 키를 Windows 자격 증명 관리자에 저장했습니다.</p><ul class="check-steps">${stepsMarkup(result.steps)}</ul></div>`;
    } catch (err) {
      output.innerHTML = err.name === "TimeoutError"
        ? '<div class="result fail" role="alert"><p><strong>30초 안에 응답을 받지 못했습니다</strong></p><p class="error">서버가 아직 처리 중일 수 있습니다. 카드의 연결 상태를 확인하세요.</p></div>'
        : `<div class="result fail" role="alert"><p><strong>연결하지 못했습니다</strong> 입력한 키는 저장하지 않았습니다.</p><p class="error">${html(err.message)}</p></div>`;
    } finally {
      for (const control of form.elements) control.disabled = false;
      delete editor.dataset.busy; button.textContent = "연결 테스트";
    }
    await loadSettings();
  });
}

/* Page Event Wiring */
async function decodeCsvBuffer(buf) {
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(buf), encoding: "UTF-8" };
  } catch {
    return { text: new TextDecoder("euc-kr").decode(buf), encoding: "EUC-KR" };
  }
}

async function readCsvFile(file) {
  if (!file) return;
  if (file.size > 1000000) {
    $("#csv-error").textContent = "1MB 이하 파일을 선택하세요.";
    return;
  }
  const { text, encoding } = await decodeCsvBuffer(await file.arrayBuffer());
  csvText = text;
  $("#csv-text").value = csvText;
  preview = null;
  $("#csv-preview").innerHTML = "";
  $("#csv-error").textContent = "";
  $("#preview-csv").classList.add("primary");
  if (encoding !== "UTF-8") announce("EUC-KR(CP949) 인코딩 파일을 자동으로 변환해 불러왔습니다.");
}

async function runCsvPreview() {
  const button = $("#preview-csv");
  if (!button || button.disabled) return;
  button.disabled = true;
  $("#csv-error").textContent = "";
  try {
    preview = await api("import/preview", { method: "POST", body: JSON.stringify({ csv: csvText }) });
    $("#csv-preview").innerHTML = previewMarkup();
    button.classList.toggle("primary", !!preview.errors.length || !preview.rows.length);
  } catch (err) {
    $("#csv-error").textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

function wirePage() {
  if (route === "dashboard") wireDonutInteraction();
  if (route === "trend") wireTrendInteraction();
  if (route === "dividends") wireDividendInteraction();

  $("#filters")?.addEventListener("submit", e => e.preventDefault());
  $("#filters")?.addEventListener("change", e => {
    filters[e.target.name] = e.target.value;
    if (e.target.name === "broker") {
      filters.account = "";
      render();
      $("#filter-broker").focus();
    } else {
      $("#trade-results").innerHTML = tradeRows();
    }
  });
  $("#clear-filters")?.addEventListener("click", () => {
    for (const k in filters) filters[k] = "";
    render();
    $("#clear-filters")?.focus();
  });
  $("#clear-filters-mobile")?.addEventListener("click", () => {
    for (const k in filters) filters[k] = "";
    render();
  });
  $("#toggle-mobile-filters")?.addEventListener("click", () => {
    mobileFiltersOpen = !mobileFiltersOpen;
    render();
  });
  $("#dividend-year")?.addEventListener("change", e => {
    dividendYear = e.target.value;
    render();
    $("#dividend-year").focus();
  });
  $("#csv-file")?.addEventListener("change", e => readCsvFile(e.target.files[0]));
  const dropzone = $("#csv-dropzone");
  if (dropzone) {
    dropzone.addEventListener("dragover", e => { e.preventDefault(); dropzone.classList.add("is-dragover"); });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
    dropzone.addEventListener("drop", e => {
      e.preventDefault();
      dropzone.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      if (file) readCsvFile(file);
    });
  }
  $("#csv-text")?.addEventListener("input", e => {
    csvText = e.target.value;
    preview = null;
    $("#csv-preview").innerHTML = "";
    $("#preview-csv").classList.add("primary");
  });
  $("#preview-csv")?.addEventListener("click", runCsvPreview);
  $("#auto-sync-select")?.addEventListener("change", async e => {
    const minutes = Number(e.target.value);
    try {
      await api("settings/auto-sync", { method: "POST", body: JSON.stringify({ minutes }) });
      data.autoSyncMinutes = minutes;
      scheduleAutoSync();
      const modeLabelEl = $("#data-mode-label");
      if (modeLabelEl && data.dataMode === "live") {
        const t = shortTime(data.syncedAt);
        modeLabelEl.textContent = `API 동기화${t ? ` ${t}` : ""}${minutes > 0 ? ` · ${minutes}분 자동` : ""}`;
      }
      announce(minutes > 0 ? `자동 동기화를 ${minutes}분마다로 설정했습니다.` : "자동 동기화를 껐습니다. 필요할 때 '지금 동기화'를 누르세요.");
    } catch (err) {
      announce(`자동 동기화 설정 실패: ${err.message}`);
    }
  });
  const saveTradeSync = async () => {
    const enabled = $("#trade-sync-enabled")?.value === "1";
    const days = Number($("#trade-sync-days")?.value || 30);
    try {
      await api("settings/trade-sync", { method: "POST", body: JSON.stringify({ enabled, days }) });
      data.autoTradeSync = enabled;
      data.tradeSyncDays = days;
      announce(enabled ? `매수 / 매도 자동 기록을 켰습니다 (최근 ${days}일).` : "매수 / 매도 자동 기록을 껐습니다.");
    } catch (err) {
      announce(`자동 기록 설정 실패: ${err.message}`);
    }
  };
  $("#trade-sync-enabled")?.addEventListener("change", saveTradeSync);
  $("#trade-sync-days")?.addEventListener("change", saveTradeSync);
  const saveDivSync = async () => {
    const enabled = $("#div-sync-enabled")?.value === "1";
    const days = Number($("#div-sync-days")?.value || 365);
    try {
      await api("settings/dividend-sync", { method: "POST", body: JSON.stringify({ enabled, days }) });
      data.autoDividendSync = enabled;
      data.dividendSyncDays = days;
      announce(enabled ? `배당금 자동 기록을 켰습니다 (최근 ${days}일).` : "배당금 자동 기록을 껐습니다.");
    } catch (err) {
      announce(`배당 자동 기록 설정 실패: ${err.message}`);
    }
  };
  $("#div-sync-enabled")?.addEventListener("change", saveDivSync);
  $("#div-sync-days")?.addEventListener("change", saveDivSync);
}

content.addEventListener("click", e => {
  const target = e.target.closest("button");
  if (!target) return;
  if ("syncAll" in target.dataset) { runSyncAll({ silent: false }); return; }
  if ("syncTrades" in target.dataset) { runSyncTrades(); return; }
  if ("syncDividends" in target.dataset) { runSyncDividends(); return; }
  if (target.dataset.connect || target.dataset.guide) openConnect(target.dataset.connect || target.dataset.guide, target.dataset.connect ? "form" : "guide");
  if (target.dataset.check) checkBroker(target.dataset.check, target);
  if (target.dataset.sync) {
    const id = target.dataset.sync;
    const broker = brokerOf(id);
    const desc = data?.dataMode === "live"
      ? `${broker.name}의 최신 보유잔고를 조회해 해당 계좌 기록을 갱신합니다. (다른 증권사 기록은 유지됩니다.)`
      : `가짜 체험 데이터를 비우고 ${broker.name} API에서 조회한 실제 보유잔고로 대시보드를 전환합니다. (이후 다른 증권사도 추가로 가져와 합산할 수 있으며, 초기화 버튼으로 언제든 가짜 데이터로 돌아갈 수 있습니다.)`;
    confirmAction(`${broker.name} 잔고 데이터를 가져올까요?`, desc, "잔고 가져오기", async () => {
      const res = await api(`settings/${id}/sync`, { method: "POST", body: "{}", timeout: 30000 });
      location.hash = "#dashboard";
      await load();
      announce(`${broker.name} 보유 ${res.sync.syncedCount}종목(${won(res.sync.totalValueKrw)})을 대시보드에 반영했습니다.`);
    });
  }
  if (target.dataset.disconnect) {
    const id = target.dataset.disconnect;
    confirmAction(`${brokerOf(id).name} 연결을 해제할까요?`, "Windows 자격 증명 관리자에 저장한 앱키·시크릿과 메모리의 토큰을 지웁니다. 다시 연결하려면 키를 다시 입력해야 합니다.", "연결 해제", async () => {
      await api(`settings/${id}`, { method: "DELETE", body: "{}" });
      delete checkResults[id];
    });
  }
  if (target.id === "retry-settings") { settingsError = ""; paintSettings(); loadSettings(); }
  if (target.dataset.add) openEditor(target.dataset.add);
  if (target.dataset.edit) { const [kind, id] = target.dataset.edit.split(":"); openEditor(kind, Number(id)); }
  if (target.dataset.delete) {
    const [kind, id] = target.dataset.delete.split(":");
    confirmAction(`이 ${kind === "trades" ? "거래" : "배당"}를 삭제할까요?`, "삭제하면 관련 집계가 다시 계산됩니다. 이 작업은 취소할 수 없습니다.", "삭제", () => api(`${kind}/${id}`, { method: "DELETE" }));
  }
  if (target.dataset.range) { range = target.dataset.range; render(); $(`[data-range="${range}"]`).focus(); }
  if (target.dataset.trendMetric) { trendMobileMetric = target.dataset.trendMetric; render(); $(`[data-trend-metric="${trendMobileMetric}"]`).focus(); }
  if (target.dataset.allocation) { allocationMode = target.dataset.allocation; render(); $(`[data-allocation="${allocationMode}"]`).focus(); }
  if (target.dataset.sort) { holdingsSort = target.dataset.sort; render(); $(`[data-sort="${holdingsSort}"]`).focus(); }
  if (target.dataset.mode) { dividendMode = target.dataset.mode; render(); $(`[data-mode="${dividendMode}"]`).focus(); }
  if (target.dataset.loadSample) {
    const file = target.dataset.loadSample;
    target.disabled = true;
    fetch(`./samples/${file}.csv`).then(r => { if (!r.ok) throw new Error("샘플을 불러오지 못했습니다."); return r.text(); }).then(async text => {
      csvText = text;
      const area = $("#csv-text");
      if (area) area.value = text;
      await runCsvPreview();
      announce("샘플 CSV를 불러와 검토했습니다.");
    }).catch(err => {
      const errBox = $("#csv-error");
      if (errBox) errBox.textContent = err.message;
    }).finally(() => { target.disabled = false; });
  }
  if (target.id === "commit-csv") {
    confirmAction("검토한 거래를 가져올까요?", `${preview.rows.length}건을 원장에 추가합니다. 중복 ${preview.duplicates}건은 제외됩니다.`, "가져오기", async () => {
      const result = await api("import", { method: "POST", body: JSON.stringify({ csv: csvText }) });
      preview = null; csvText = "";
      return result;
    });
  }
});

/* Record Editor Dialog */
function openEditor(kind, id) {
  const row = id ? data[kind].find(r => r.id === id) : null;
  const trade = kind === "trades", title = `${trade ? "거래" : "배당"} ${id ? "수정" : "추가"}`;
  const defaultInstrument = row ? instrument(row.instrumentId) : data.instruments[0];
  const defaultPrice = defaultInstrument ? (data.holdings.find(h => h.instrumentId === defaultInstrument.id)?.currentPrice || 1) : 1;
  const defaultFx = defaultInstrument?.currency === "KRW" ? 1 : (data.fxRates.find(f => f.currency === defaultInstrument?.currency)?.rate || 1);
  const field = (name, label, type = "number", value = "", extra = "") =>
    `<div class="field"><label for="edit-${name}">${label}</label><input id="edit-${name}" name="${name}" type="${type}" value="${html(row?.[name] ?? value)}" ${extra} required></div>`;
  editor.innerHTML = `<form id="edit-form">
    <div class="dialog-head"><h2 id="dialog-title">${title}</h2><button type="button" class="button quiet" data-close aria-label="닫기" title="닫기">${icon("close")}</button></div>
    <div class="form-grid">
      <div class="field full"><label for="edit-accountId">계좌</label><select id="edit-accountId" name="accountId">${data.accounts.map(a => `<option value="${a.id}"${row?.accountId === a.id ? " selected" : ""}>${html(a.broker)} · ${html(a.name)}</option>`).join("")}</select></div>
      <div class="field full"><label for="edit-instrumentId">종목</label><select id="edit-instrumentId" name="instrumentId">${data.instruments.map(i => `<option value="${i.id}"${row?.instrumentId === i.id ? " selected" : ""}>${html(i.name)} · ${i.symbol} (${i.currency})</option>`).join("")}</select></div>
      ${field("date", trade ? "거래일" : "지급일", "date", data.asOf, `min="2020-12-01" max="${data.asOf}"`)}
      ${trade
        ? `<div class="field"><label for="edit-side">구분</label><select id="edit-side" name="side"><option value="buy"${row?.side === "buy" ? " selected" : ""}>매수</option><option value="sell"${row?.side === "sell" ? " selected" : ""}>매도</option></select></div>
          ${field("quantity", "수량", "number", 1, 'min="0.000001" step="any"')}
          ${field("price", "단가 (종목 통화)", "number", defaultPrice, 'min="0.000001" step="any"')}
          ${field("fee", "수수료 (종목 통화)", "number", 0, 'min="0" step="any"')}`
        : `${field("gross", "세전 배당 (종목 통화)", "number", "", "min='0.000001' step='any'")}
          ${field("tax", "세금 (종목 통화)", "number", 0, "min='0' step='any'")}`}
      ${field("fxRate", "적용 환율 (1외화당 KRW)", "number", defaultFx, 'min="0.000001" step="any"')}
    </div>
    <p class="dialog-note small">원화 종목 환율은 1입니다. 외화는 거래·지급일에 적용한 환율을 입력하세요.${trade ? " 채권 수량 1은 단위 액면 1개입니다." : ""}</p>
    <p id="form-error" class="error" role="alert"></p>
    <div class="dialog-actions"><button class="button" type="button" data-close>취소</button><button class="button primary" type="submit" id="save-record">저장</button></div>
  </form>`;
  editor.showModal();
  $("#edit-instrumentId").addEventListener("change", e => {
    const i = instrument(Number(e.target.value));
    $("#edit-fxRate").value = i.currency === "KRW" ? 1 : data.fxRates.find(f => f.currency === i.currency).rate;
    if (trade) $("#edit-price").value = data.holdings.find(h => h.instrumentId === i.id)?.currentPrice || 1;
  });
  $("#edit-form").addEventListener("submit", async e => {
    e.preventDefault();
    const button = $("#save-record");
    if (button.disabled) return;
    const form = e.target, values = Object.fromEntries(new FormData(form));
    for (const control of form.elements) control.disabled = true;
    editor.dataset.busy = "true"; button.textContent = "저장 중"; form.querySelector("#form-error").textContent = "";
    try {
      await api(`${kind}${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(values) });
      editor.close(); await load(); announce("기록을 저장하고 집계를 갱신했습니다.");
    } catch (err) {
      form.querySelector("#form-error").textContent = err.message;
    } finally {
      for (const control of form.elements) control.disabled = false;
      delete editor.dataset.busy; button.textContent = "저장";
    }
  });
}

editor.addEventListener("cancel", e => { if (editor.dataset.busy) e.preventDefault(); });
editor.addEventListener("close", () => editor.classList.remove("wide"));
editor.addEventListener("click", e => { if (e.target.closest("[data-close]") && !editor.dataset.busy) editor.close(); });

function confirmAction(title, description, label, action) {
  editor.innerHTML = `<form id="confirm-form">
    <h2 id="dialog-title">${title}</h2>
    <p class="dialog-note">${description}</p>
    <p id="form-error" class="error" role="alert"></p>
    <div class="dialog-actions"><button type="button" class="button" data-close autofocus>취소</button><button type="button" class="button ${["가져오기", "잔고 가져오기"].includes(label) ? "primary" : "danger"}" id="confirm-action">${label}</button></div>
  </form>`;
  editor.showModal();
  editor.querySelector("[data-close]").focus();
  $("#confirm-form").onsubmit = e => e.preventDefault();
  $("#confirm-action").onclick = async e => {
    const b = e.currentTarget;
    if (b.disabled) return;
    b.disabled = true; editor.dataset.busy = "true"; editor.querySelector("[data-close]").disabled = true;
    try {
      await action(); editor.close(); await load(); announce("변경 내용을 반영했습니다.");
    } catch (err) {
      $("#form-error").textContent = err.message;
    } finally {
      b.disabled = false; delete editor.dataset.busy; editor.querySelector("[data-close]").disabled = false;
    }
  };
}

let chartWidth = innerWidth;
window.addEventListener("resize", () => {
  if (chartWidth === innerWidth) return;
  chartWidth = innerWidth;
  if (data && ["trend", "dividends", "bonds"].includes(route)) render();
});

$("#reset").onclick = () => confirmAction(
  "가짜 데이터를 초기화할까요?",
  "추가·수정한 거래와 배당이 모두 지워지고 처음의 가짜 데이터로 돌아갑니다.",
  "초기화",
  async () => {
    await api("reset", { method: "POST", body: JSON.stringify({ confirm: "RESET_FAKE_DATA" }) });
    preview = null; csvText = "";
  }
);

await load();
