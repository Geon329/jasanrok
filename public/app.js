import { calculateSavingsPreview, addMonthsClamped, TAX_RATES, buildCalendarEvents } from "./calculations.js";

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const html = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v, digits = 0) => Number(v).toLocaleString("ko-KR", { maximumFractionDigits: digits, minimumFractionDigits: digits });
const won = v => `${num(v)}원`;
const signed = (v, digits = 0) => `${v > 0 ? "+" : ""}${num(v, digits)}`;
const tone = v => v < 0 ? "loss" : v > 0 ? "profit" : "";
const money = (v, currency) => currency === "KRW" ? num(v) : `$${num(v, 2)}`;
const dateText = d => d.replaceAll("-", ".");

const assetClassOrder = ["국내ETF", "해외ETF", "국내주식", "해외주식", "채권", "현금·예적금"];
const assetColorVar = name => {
  const idx = assetClassOrder.indexOf(name);
  return `var(--chart-${idx >= 0 ? idx + 1 : 1})`;
};

const paths = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M3 9.5h18M8 2.5v3M16 2.5v3M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01"/>',
  banking: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18M15.5 14.5h3"/>',
  trades: '<path d="M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4"/>',
  trend: '<path d="M3 3v18h18M7 14l4-4 4 3 6-8"/>',
  dividends: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.5a3 3 0 0 0-5.6 1c0 2 3 2.2 3 4.2a2.8 2.8 0 0 1-5.4.8M12 6.5v1.3M12 16.2v1.3"/>',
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
  document.documentElement.classList.add("theme-switching");
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("jasanrok-theme", next); } catch {}
  syncThemeButtons();
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove("theme-switching")));
}
for (const btn of $$("[data-theme-toggle]")) btn.addEventListener("click", toggleTheme);
syncThemeButtons();

/* Routes & Top Floating Pill Navigation */
const routes = {
  dashboard: "대시보드",
  calendar: "자산 캘린더",
  banking: "현금 · 예·적금",
  trend: "자산 트렌드",
  dividends: "배당",
  bonds: "채권",
  trades: "거래내역",
  import: "CSV 가져오기",
  settings: "설정"
};
const primaryNav = [
  { key: "dashboard", label: "대시보드", mobileLabel: "홈", group: ["dashboard"] },
  { key: "trend", label: "트렌드", mobileLabel: "트렌드", group: ["trend"] },
  { key: "calendar", label: "캘린더·배당", mobileLabel: "캘린더", group: ["calendar", "dividends"] },
  { key: "banking", label: "예적금·채권", mobileLabel: "예적금", group: ["banking", "bonds"] },
  { key: "trades", label: "거래내역", mobileLabel: "거래", group: ["trades"] }
];
const utilNav = [
  { key: "import", label: "가져오기·설정", title: "CSV 가져오기 및 증권사 API 설정", group: ["import", "settings"] }
];
$("#nav").innerHTML = primaryNav.map(({ key, label, group }) =>
  `<a href="#${key}" data-route="${key}" data-group="${group.join(",")}">${icon(key)}<span>${label}</span></a>`
).join("");
$("#util-nav").innerHTML = utilNav.map(({ key, label, title, group }) =>
  `<a href="#${key}" class="util-link" data-route="${key}" data-group="${group.join(",")}" title="${title}" aria-label="${title}">${icon(key)}<span>${label}</span></a>`
).join("");
const mobileNavItems = [
  { key: "dashboard", mobileLabel: "홈", group: ["dashboard"] },
  { key: "trend", mobileLabel: "트렌드", group: ["trend"] },
  { key: "calendar", mobileLabel: "캘린더", group: ["calendar"] },
  { key: "trades", mobileLabel: "거래", group: ["trades"] }
];
const mobileTabbar = $("#mobile-tabbar");
if (mobileTabbar) {
  mobileTabbar.innerHTML =
    mobileNavItems.map(({ key, mobileLabel, group }) =>
      `<a href="#${key}" data-route="${key}" data-group="${group.join(",")}"><span class="tab-icon">${icon(key)}</span><span>${mobileLabel}</span></a>`
    ).join("") +
    `<button type="button" id="open-more-sheet" data-group="banking,dividends,bonds,import,settings" aria-haspopup="dialog" aria-controls="more-sheet"><span class="tab-icon">${icon("settings")}</span><span>더보기</span></button>`;
}

/* State */
let settings = null, settingsError = "", settingsSeq = 0;
const checkResults = {};
let data, loading = false, syncingAll = false, syncingTrades = false, syncingDividends = false, autoSyncTimer = null, initialAutoSynced = false, route = "dashboard", lastRenderedRoute = "", range = "6M", trendMobileMetric = "value", allocationMode = "broker", selectedAssetClass = null, holdingsSort = "value", showAllHoldings = false, selectedHoldingKey = null, dividendMode = "net", dividendYear = "2026", bankingFilter = "all", calMonth = "", calSelectedDate = "", calFilter = "all", calOpenYears = null, calOpenMonths = null, mobileFiltersOpen = false, preview = null, csvText = "";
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
function announce(message, { onUndo = null } = {}) {
  const node = $("#notification");
  node.innerHTML = `<span>${html(message)}</span>${onUndo ? '<button type="button" class="notif-undo" id="notif-undo">실행 취소</button>' : ""}`;
  node.hidden = false;
  clearTimeout(announce.timer);
  if (onUndo) {
    $("#notif-undo")?.addEventListener("click", async () => {
      try {
        await onUndo();
        node.hidden = true;
        await load();
        announce("방금 변경한 기록을 되돌렸습니다.");
      } catch (err) {
        announce(`되돌리기 실패: ${err.message}`);
      }
    });
  }
  announce.timer = setTimeout(() => { node.hidden = true; }, onUndo ? 7000 : 5000);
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
function pageHead(title, subtitle = "", action = "") {
  return `<div class="page-head"><div><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ""}</div>${action}</div>`;
}
function addButton(kind) {
  const label = kind === "trades" ? "거래 추가" : kind === "dividends" ? "배당 추가" : "계좌 · 예적금 추가";
  return `<button class="button primary" data-add="${kind}">${icon("plus")}${label}</button>`;
}
function table(headers, rows, label, cls = "", numFrom = 2) {
  return `<div class="table-scroll ${cls}" tabindex="0" role="region" aria-label="${label}"><table><thead><tr>${headers.map((h, n) => `<th scope="col"${n >= numFrom ? ' class="num"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan="${headers.length}"><div class="empty">조건에 맞는 항목이 없습니다.</div></td></tr>`}</tbody></table></div>`;
}

function subRouteSwitch(items) {
  return `<div class="sub-route-bar"><div class="range" role="navigation" aria-label="관련 화면">${items.map(([k, label]) =>
    `<button type="button" data-jump-route="${k}" aria-pressed="${route === k}">${label}</button>`
  ).join("")}</div></div>`;
}
function render() {
  route = location.hash.slice(1) in routes ? location.hash.slice(1) : "dashboard";
  document.title = `${routes[route]} · 자산록`;
  const mobileTitle = $("#mobile-title");
  if (mobileTitle) mobileTitle.textContent = routes[route];
  for (const el of $$("[data-group]")) {
    const grp = (el.dataset.group || "").split(",");
    el.setAttribute("aria-current", grp.includes(route) ? "page" : "false");
  }
  const tickerBar = $(".ticker-bar");
  if (tickerBar) tickerBar.hidden = (route === "dashboard");

  const s = data.summary;
  const b = data.banking || { totalBalanceKrw: 0, liquidCashKrw: 0, savingsKrw: 0, accruedInterestNetKrw: 0, expectedInterestNetKrw: 0, maturityTotalNetKrw: 0, netWorthKrw: s.valueKrw };
  $("#totals").innerHTML =
    `<div><span>총자산</span><strong>${num(b.netWorthKrw)}원</strong></div>` +
    `<div><span>증권 평가</span><strong>${num(s.valueKrw)}원</strong><span class="delta-pill ${tone(s.unrealizedPnlKrw)}">${signed(s.unrealizedReturnPct, 2)}%</span></div>` +
    `<div><span>현금·예적금</span><strong>${num(b.totalBalanceKrw)}원</strong></div>`;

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
  content.innerHTML = ({ dashboard, calendar: calendarPage, banking: bankingPage, trades: tradePage, trend: trendPage, dividends: dividendPage, bonds: bondPage, import: importPage, settings: settingsPage }[route])();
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
let donutDefaultCenterHtml = "";

function assetDetailPanelMarkup(className, animateEnter = false) {
  const clsIndex = assetClassOrder.indexOf(className);
  const colorVar = `var(--chart-${clsIndex >= 0 ? clsIndex + 1 : 1})`;
  const netWorth = data.banking?.netWorthKrw ?? data.summary.valueKrw ?? 0;

  if (className === "현금·예적금") {
    const items = [...(data.cashHoldings || [])].sort((a, b) => b.balanceKrw - a.balanceKrw);
    const totalValue = items.reduce((s, c) => s + c.balanceKrw, 0);
    const pctOfTotal = netWorth ? (totalValue / netWorth) * 100 : 0;
    const expectedNet = items.reduce((s, c) => s + ((c.category === "deposit" || c.category === "installment") ? c.maturityInterestNetKrw : c.annualInterestNetKrw), 0);

    const rowsHtml = items.length ? items.map(c => {
      const share = totalValue ? (c.balanceKrw / totalValue) * 100 : 0;
      const isSavings = c.category === "deposit" || c.category === "installment";
      const extraMeta = c.category === "installment"
        ? ` · ${c.paidCount}/${c.totalInstallments}회`
        : c.category === "deposit"
          ? ` · 만기 ${dateText(c.maturityDate)}`
          : "";
      const subRight = isSavings
        ? `<span class="asset-item-subval profit">만기 +${won(c.maturityInterestNetKrw)}</span>`
        : c.annualInterestNetKrw > 0
          ? `<span class="asset-item-subval profit">연 +${won(c.annualInterestNetKrw)}</span>`
          : c.currency !== "KRW"
            ? `<span class="asset-item-subval muted">${money(c.principal, c.currency)} ${c.currency}</span>`
            : `<span class="asset-item-subval muted">비중 ${num(share, 1)}%</span>`;
      return `<div class="asset-item-row">
        <div class="asset-item-main">
          <div class="asset-item-left">
            <span class="asset-item-name">${html(c.name)}</span>
            <span class="asset-item-sub">${html(c.institution)} · ${CASH_CATEGORY_LABELS[c.category]}${c.rate > 0 ? ` · 연 ${num(c.rate, 2)}%` : ""}${extraMeta}</span>
          </div>
          <div class="asset-item-right">
            <span class="asset-item-val">${won(c.balanceKrw)}</span>
            ${subRight}
          </div>
        </div>
        <div class="asset-item-track"><div class="asset-item-fill" style="width:${Math.max(2, share)}%;background:${colorVar}"></div></div>
      </div>`;
    }).join("") : '<div class="empty">등록된 현금·예적금 계좌가 없습니다.</div>';

    return `<section class="panel asset-detail-panel${animateEnter ? " is-entering" : ""}" id="asset-detail-panel" aria-label="${html(className)} 구성 품목">
      <div class="asset-detail-head">
        <div class="asset-detail-title">
          <i class="asset-dot" style="background:${colorVar}"></i>
          <h2>${html(className)} 구성 품목</h2>
          <span class="count-chip">${items.length}계좌</span>
        </div>
        <button type="button" class="button quiet asset-detail-close" data-close-asset-detail aria-label="상세 품목 닫기" title="닫기">${icon("close")}</button>
      </div>
      <div class="asset-detail-summary">
        <div><span>총 잔액</span><strong>${won(totalValue)} (${num(pctOfTotal, 1)}%)</strong></div>
        <div><span>예상 세후이자</span><strong class="profit">+${won(expectedNet)}</strong></div>
      </div>
      <div class="asset-detail-list">${rowsHtml}</div>
      <div class="asset-detail-foot">
        <span class="small muted">자산군 내 비중 기준 정렬</span>
        <a class="button quiet" href="#banking">예·적금 관리 →</a>
      </div>
    </section>`;
  }

  const items = data.holdings
    .filter(h => instrument(h.instrumentId)?.assetClass === className)
    .sort((a, b) => b.valueKrw - a.valueKrw);
  const totalValue = items.reduce((s, h) => s + h.valueKrw, 0);
  const totalCost = items.reduce((s, h) => s + h.costKrw, 0);
  const totalPnl = items.reduce((s, h) => s + h.unrealizedPnlKrw, 0);
  const returnPct = totalCost ? (totalPnl / totalCost) * 100 : 0;
  const pctOfTotal = netWorth ? (totalValue / netWorth) * 100 : 0;

  const rowsHtml = items.length ? items.map(h => {
    const i = instrument(h.instrumentId);
    const a = account(h.accountId);
    const share = totalValue ? (h.valueKrw / totalValue) * 100 : 0;
    const qtyText = i.assetClass === "채권" ? `${num(h.quantity)}좌` : `${num(h.quantity, h.quantity % 1 ? 2 : 0)}주`;
    const avgText = i.currency === "KRW" ? `${num(h.averagePrice)}원` : `$${num(h.averagePrice, 2)}`;
    const t = tone(h.unrealizedPnlKrw);
    return `<div class="asset-item-row">
      <div class="asset-item-main">
        <div class="asset-item-left">
          <span class="asset-item-name">${html(i.name)} <span class="muted small">${html(i.symbol)}</span></span>
          <span class="asset-item-sub">${html(a.broker)} · ${qtyText} · 평단 ${avgText}</span>
        </div>
        <div class="asset-item-right">
          <span class="asset-item-val">${won(h.valueKrw)}</span>
          <span class="asset-item-subval ${t}">${signed(h.unrealizedPnlKrw)}원 (${signed(h.unrealizedReturnPct, 1)}%)</span>
        </div>
      </div>
      <div class="asset-item-track"><div class="asset-item-fill" style="width:${Math.max(2, share)}%;background:${colorVar}"></div></div>
    </div>`;
  }).join("") : '<div class="empty">이 자산군에 보유 중인 품목이 없습니다.</div>';

  return `<section class="panel asset-detail-panel${animateEnter ? " is-entering" : ""}" id="asset-detail-panel" aria-label="${html(className)} 구성 품목">
    <div class="asset-detail-head">
      <div class="asset-detail-title">
        <i class="asset-dot" style="background:${colorVar}"></i>
        <h2>${html(className)} 구성 품목</h2>
        <span class="count-chip">${items.length}종목</span>
      </div>
      <button type="button" class="button quiet asset-detail-close" data-close-asset-detail aria-label="상세 품목 닫기" title="닫기">${icon("close")}</button>
    </div>
    <div class="asset-detail-summary">
      <div><span>평가 합계</span><strong>${won(totalValue)} (${num(pctOfTotal, 1)}%)</strong></div>
      <div><span>평가 손익</span><strong class="${tone(totalPnl)}">${signed(totalPnl)}원 (${signed(returnPct, 2)}%)</strong></div>
    </div>
    <div class="asset-detail-list">${rowsHtml}</div>
    <div class="asset-detail-foot">
      <span class="small muted">자산군 내 평가금 비중 순</span>
      <a class="button quiet" href="${className === "채권" ? "#bonds" : "#trades"}">${className === "채권" ? "채권 일정 보기 →" : "거래내역 보기 →"}</a>
    </div>
  </section>`;
}

function allocationHintText(isOpen) {
  const mobile = innerWidth <= 760;
  if (isOpen) return mobile ? "다시 터치하면 닫힙니다" : "다시 클릭하면 닫힙니다";
  return mobile ? "항목 터치하여 상세 품목 확인" : "항목 클릭 시 상세 품목 보기";
}

function dashboard() {
  const s = data.summary;
  const b = data.banking || { totalBalanceKrw: 0, liquidCashKrw: 0, savingsKrw: 0, expectedInterestNetKrw: 0, netWorthKrw: s.valueKrw };
  const cashList = data.cashHoldings || [];
  const netWorth = b.netWorthKrw ?? s.valueKrw;

  dashboardClasses = assetClassOrder.map((name, index) => ({
    name,
    index,
    value: name === "현금·예적금"
      ? b.totalBalanceKrw
      : data.holdings.filter(h => instrument(h.instrumentId).assetClass === name).reduce((sum, h) => sum + h.valueKrw, 0)
  }));
  if (selectedAssetClass && !assetClassOrder.includes(selectedAssetClass)) selectedAssetClass = null;

  let offset = 0;
  const arcs = dashboardClasses.map(c => {
    const pct = netWorth ? (c.value / netWorth) * 100 : 0;
    const gap = pct > 1.2 ? 0.8 : 0;
    const draw = Math.max(0, pct - gap);
    const circle = `<circle class="donut-arc" data-slice="${c.index}" cx="98" cy="98" r="74" fill="none" stroke="var(--chart-${c.index + 1})" stroke-width="22" pathLength="100" stroke-dasharray="${draw} ${100 - draw}" stroke-dashoffset="${-offset}" stroke-linecap="butt"/>`;
    offset += pct;
    return circle;
  }).join("");

  const institutionNames = [...new Set([...data.accounts.map(a => a.broker), ...cashList.map(c => c.institution)])];
  const institutions = institutionNames.map((name, index) => {
    const secVal = data.holdings.filter(h => account(h.accountId).broker === name).reduce((sum, h) => sum + h.valueKrw, 0);
    const cashVal = cashList.filter(c => c.institution === name).reduce((sum, c) => sum + c.balanceKrw, 0);
    const names = [...new Set([
      ...data.accounts.filter(a => a.broker === name).map(a => a.name),
      ...cashList.filter(c => c.institution === name).map(c => c.name)
    ])];
    return { name, detail: names.join(" · "), index: index % 6, value: secVal + cashVal };
  }).sort((x, y) => y.value - x.value);

  const accountRows = [
    ...data.accounts.map((a, index) => ({
      name: a.broker,
      detail: a.name,
      index: index % 6,
      value: data.holdings.filter(h => h.accountId === a.id).reduce((sum, h) => sum + h.valueKrw, 0)
    })),
    ...cashList.map((c, index) => ({
      name: c.institution,
      detail: c.name,
      index: (data.accounts.length + index) % 6,
      value: c.balanceKrw
    }))
  ].sort((x, y) => y.value - x.value);

  const allocationRows = allocationMode === "broker" ? institutions : accountRows;

  const usdRate = data.fxRates.find(f => f.currency === "USD")?.rate || 1400;

  const syncTime = shortTime(data.syncedAt);
  const dashSub = data.dataMode === "live"
    ? `${dateText(data.asOf)} 기준 · 최근 동기화 ${syncTime || "—"}${!window.__DEMO_API__ && data.autoSyncMinutes > 0 ? ` · ${data.autoSyncMinutes}분마다 자동 갱신` : ""}`
    : `${dateText(data.asOf)} 기준 · 증권·현금·예적금 자산을 한눈에 살펴봅니다`;
  const dashAction = !window.__DEMO_API__ && data.connectedBrokers > 0
    ? `<div class="head-actions"><button type="button" class="button sync-now-btn${syncingAll ? " is-spinning" : ""}" data-sync-all data-sync-all-label="지금 동기화"${syncingAll ? " disabled" : ""}>${icon("refresh")}<span>${syncingAll ? "동기화 중..." : "지금 동기화"}</span></button>${addButton("trades")}</div>`
    : addButton("trades");

  const hasUsd = data.holdings.some(h => instrument(h.instrumentId)?.currency !== "KRW") || cashList.some(c => c.currency !== "KRW");
  donutDefaultCenterHtml = `<small>총 자산</small><strong>${dashboardClasses.filter(c => c.value > 0).length}가지</strong><span class="donut-sub">총 ${num(netWorth / 10000)}만원</span>`;

  return pageHead("대시보드", dashSub, dashAction) +
    `<section class="summary" aria-label="자산 요약">
      <div class="stat stat-hero">
        <div>
          <div class="stat-top">
            <span class="stat-label">총 자산 (증권 + 현금·예적금)</span>
            <span class="delta-pill ${tone(s.unrealizedPnlKrw)}">투자 ${signed(s.unrealizedReturnPct, 2)}%</span>
          </div>
          <div class="stat-value">${num(netWorth)}<span class="stat-unit">원</span></div>
        </div>
        <div class="stat-foot">
          <span>증권 평가 ${won(s.valueKrw)} (원가 ${won(s.costKrw)})</span>
          <div class="meta-chips">
            <span class="meta-chip">금융사 ${institutionNames.length}</span>
            <span class="meta-chip">계좌 ${data.accounts.length + cashList.length}</span>
            <span class="meta-chip">종목 ${data.holdings.length}</span>
          </div>
        </div>
      </div>
      <div class="stat">
        <div>
          <div class="stat-top">
            <span class="stat-label">투자 평가 수익</span>
            <span class="delta-pill ${tone(s.unrealizedPnlKrw)}">${s.unrealizedPnlKrw >= 0 ? "수익" : "손실"}</span>
          </div>
          <div class="stat-value ${tone(s.unrealizedPnlKrw)}">${signed(s.unrealizedPnlKrw)}<span class="stat-unit">원</span></div>
        </div>
        <div class="stat-foot">
          <span>실현 <strong class="${tone(s.realizedPnlKrw)}">${signed(s.realizedPnlKrw)}원</strong></span>
          <span>누적 배당 <strong>${won(s.dividendNetKrw)}</strong></span>
        </div>
      </div>
      <div class="stat">
        <div>
          <div class="stat-top">
            <span class="stat-label">현금 · 예·적금</span>
            <a class="meta-chip link-chip" href="#banking">관리 →</a>
          </div>
          <div class="stat-value">${num(b.totalBalanceKrw)}<span class="stat-unit">원</span></div>
        </div>
        <div class="stat-foot">
          <span>입출금·예수금 ${won(b.liquidCashKrw)}</span>
          <span>만기 예상 세후이자 +${won(b.expectedInterestNetKrw)}</span>
        </div>
      </div>
    </section>

    <div class="split${selectedAssetClass ? " has-detail" : ""}" id="dashboard-split">
      <section class="panel" id="allocation-panel">
        <div class="section-head">
          <h2>자산 구성</h2>
          <span class="small muted" id="allocation-hint">${allocationHintText(Boolean(selectedAssetClass))}</span>
        </div>
        <div class="allocation" id="allocation-widget">
          <div class="donut">
            <svg viewBox="0 0 196 196" role="img" aria-label="자산 유형별 비중. 항목을 선택해 구성 품목을 확인할 수 있습니다.">${arcs}</svg>
            <div class="donut-center" id="donut-center">${donutDefaultCenterHtml}</div>
          </div>
          <ul class="legend">
            ${dashboardClasses.map(c => {
              const pct = netWorth ? (c.value / netWorth) * 100 : 0;
              const isSelected = selectedAssetClass === c.name;
              return `<li data-slice="${c.index}" class="${isSelected ? "is-selected" : ""}" role="button" tabindex="0" aria-pressed="${isSelected}"><i class="swatch" style="background:var(--chart-${c.index + 1})"></i><span><span class="legend-name">${c.name}</span><small>${num(c.value / 10000)}만원</small></span><strong>${num(pct, 1)}%</strong><span class="legend-chevron" aria-hidden="true">›</span></li>`;
            }).join("")}
          </ul>
        </div>
      </section>

      ${selectedAssetClass ? assetDetailPanelMarkup(selectedAssetClass, false) : ""}

      <section class="panel" id="account-panel">
        <div class="section-head">
          <h2>계좌별 자산</h2>
          <div class="range" aria-label="자산 배분 기준">
            <button type="button" data-allocation="broker" aria-pressed="${allocationMode === "broker"}">금융사</button>
            <button type="button" data-allocation="account" aria-pressed="${allocationMode === "account"}">계좌</button>
          </div>
        </div>
        <div class="bar-list">
          ${allocationRows.map(row => {
            const pct = netWorth ? (row.value / netWorth) * 100 : 0;
            return `<div class="bar-row">
              <div class="bar-label">
                <span><span class="bar-label-main">${html(row.name)}</span><small>${html(row.detail)}</small></span>
                <span class="bar-label-right"><span class="bar-pct">${num(pct, 1)}%</span><strong>${num(row.value / 10000)}만원</strong></span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:var(--chart-${row.index + 1})"></div></div>
            </div>`;
          }).join("")}
        </div>
        <p class="note">${hasUsd
          ? `적용 환율 1 USD = ${num(usdRate, 2)}원 · 모든 평가금액과 외화 예수금은 원화(KRW)로 환산됩니다.`
          : `보유 자산은 모두 원화(KRW)입니다 · 참고 환율 1 USD = ${num(usdRate, 2)}원`}</p>
      </section>
    </div>

    <section class="panel table-panel" id="holdings-panel">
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
        ${(showAllHoldings ? sortedHoldings() : sortedHoldings().slice(0, 5)).map(h => {
          const i = instrument(h.instrumentId);
          const hKey = `${h.accountId}:${h.instrumentId}`;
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
              <div class="m-row-actions"><button type="button" class="button quiet" data-holding-open="${hKey}">상세 드로어</button></div>
            </div>
          </details>`;
        }).join("")}
      </div>
      ${data.holdings.length > 5 ? `<div class="holdings-expand-row">
        <span class="small muted">${showAllHoldings ? `전체 ${data.holdings.length}개 종목 표시 중` : `상위 5개 요약 (전체 ${data.holdings.length}종목 · 행 클릭 시 상세 드로어)`}</span>
        <button type="button" class="button quiet" id="toggle-all-holdings" aria-expanded="${showAllHoldings}">${showAllHoldings ? "상위 5종목만 보기" : `전체 ${data.holdings.length}종목 펼치기`}</button>
      </div>` : ""}
      <div class="table-foot">매수원가는 잔여 보유분의 수수료 포함 이동평균 원가입니다. 수익은 배당을 제외한 미실현 손익입니다.</div>
    </section>`;
}

function applyDonutHighlight(idx) {
  const widget = $("#allocation-widget");
  const center = $("#donut-center");
  if (!widget || !center || !data) return;
  const total = data.banking?.netWorthKrw ?? data.summary.valueKrw ?? 0;
  const arcs = widget.querySelectorAll(".donut-arc");
  const items = widget.querySelectorAll(".legend li");
  const effectiveIdx = idx !== null ? idx : (selectedAssetClass ? dashboardClasses.findIndex(c => c.name === selectedAssetClass) : -1);

  if (effectiveIdx === null || effectiveIdx < 0) {
    arcs.forEach(el => { el.classList.remove("is-active", "is-dimmed"); });
    items.forEach(el => { el.classList.remove("is-active", "is-dimmed"); });
    center.innerHTML = donutDefaultCenterHtml;
    return;
  }
  const item = dashboardClasses[effectiveIdx];
  if (!item) return;
  const pct = total ? (item.value / total) * 100 : 0;
  arcs.forEach(el => {
    const match = Number(el.dataset.slice) === effectiveIdx;
    el.classList.toggle("is-active", match);
    el.classList.toggle("is-dimmed", !match);
  });
  items.forEach(el => {
    const match = Number(el.dataset.slice) === effectiveIdx;
    el.classList.toggle("is-active", match);
    el.classList.toggle("is-dimmed", !match);
  });
  center.innerHTML = `<small>${html(item.name)}</small><strong>${num(pct, 1)}%</strong><span class="donut-sub">${num(item.value / 10000)}만원</span>`;
}

function toggleAssetClassDetail(rawClass) {
  const prev = selectedAssetClass;
  const next = rawClass && prev !== rawClass ? rawClass : null;
  if (prev === next) return;

  const splitEl = $("#dashboard-split");
  const accountEl = $("#account-panel");
  const holdingsEl = $("#holdings-panel");
  const widget = $("#allocation-widget");
  if (!splitEl || !accountEl || !widget) {
    selectedAssetClass = next;
    render();
    return;
  }

  const hint = $("#allocation-hint");
  const syncSelectionState = () => {
    widget.querySelectorAll(".legend li").forEach(li => {
      const item = dashboardClasses[Number(li.dataset.slice)];
      const isSel = Boolean(next && item?.name === next);
      li.classList.toggle("is-selected", isSel);
      li.setAttribute("aria-pressed", String(isSel));
    });
    if (hint) hint.textContent = allocationHintText(Boolean(next));
    applyDonutHighlight(null);
  };

  // Switch between two open asset classes without moving Row 2 (#account-panel)
  if (prev !== null && next !== null) {
    selectedAssetClass = next;
    const oldDetail = $("#asset-detail-panel");
    if (oldDetail) oldDetail.outerHTML = assetDetailPanelMarkup(next, false);
    syncSelectionState();
    return;
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  accountEl.getAnimations?.().forEach(a => a.cancel());
  holdingsEl?.getAnimations?.().forEach(a => a.cancel());
  const firstAccountRect = accountEl.getBoundingClientRect();
  const firstHoldingsRect = holdingsEl?.getBoundingClientRect();
  const oldDetailEl = $("#asset-detail-panel");

  if (next === null && oldDetailEl) {
    if (!reduced) {
      const splitRect = splitEl.getBoundingClientRect();
      const oldRect = oldDetailEl.getBoundingClientRect();
      const ghost = oldDetailEl.cloneNode(true);
      ghost.removeAttribute("id");
      ghost.style.position = "absolute";
      ghost.style.top = `${oldRect.top - splitRect.top}px`;
      ghost.style.left = `${oldRect.left - splitRect.left}px`;
      ghost.style.width = `${oldRect.width}px`;
      ghost.style.height = `${oldRect.height}px`;
      ghost.style.margin = "0";
      ghost.style.pointerEvents = "none";
      ghost.style.zIndex = "2";
      splitEl.appendChild(ghost);
      const anim = ghost.animate(
        [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.985)" }],
        { duration: 160, easing: "ease-out", fill: "forwards" }
      );
      anim.onfinish = () => ghost.remove();
    }
    oldDetailEl.remove();
  }

  selectedAssetClass = next;
  splitEl.classList.toggle("has-detail", Boolean(next));
  if (next !== null) {
    accountEl.insertAdjacentHTML("beforebegin", assetDetailPanelMarkup(next, !reduced));
  }
  syncSelectionState();

  if (reduced) return;
  const lastAccountRect = accountEl.getBoundingClientRect();
  const dx = firstAccountRect.left - lastAccountRect.left;
  const dy = firstAccountRect.top - lastAccountRect.top;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
    accountEl.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)`, width: `${firstAccountRect.width}px` },
        { transform: "translate(0, 0)", width: `${lastAccountRect.width}px` }
      ],
      { duration: 360, easing: "cubic-bezier(0.2, 0, 0, 1)" }
    );
  }
  if (holdingsEl && firstHoldingsRect) {
    const lastHoldingsRect = holdingsEl.getBoundingClientRect();
    const hDy = firstHoldingsRect.top - lastHoldingsRect.top;
    if (Math.abs(hDy) > 1) {
      holdingsEl.animate(
        [{ transform: `translateY(${hDy}px)` }, { transform: "translateY(0)" }],
        { duration: 360, easing: "cubic-bezier(0.2, 0, 0, 1)" }
      );
    }
  }
}

function wireDonutInteraction() {
  const widget = $("#allocation-widget");
  if (!widget || !data) return;
  applyDonutHighlight(null);

  const legend = widget.querySelector(".legend");
  const svg = widget.querySelector(".donut svg");
  legend?.addEventListener("mouseleave", () => applyDonutHighlight(null));
  svg?.addEventListener("mouseleave", () => applyDonutHighlight(null));

  widget.querySelectorAll("[data-slice]").forEach(el => {
    const idx = Number(el.dataset.slice);
    el.addEventListener("mouseenter", () => applyDonutHighlight(idx));
    el.addEventListener("focus", () => applyDonutHighlight(idx));
    el.addEventListener("blur", () => requestAnimationFrame(() => {
      if (!widget.contains(document.activeElement)) applyDonutHighlight(null);
    }));
    el.addEventListener("click", () => {
      const cls = dashboardClasses[idx]?.name;
      if (cls) toggleAssetClassDetail(cls);
    });
    if (el.tagName === "LI") {
      el.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const cls = dashboardClasses[idx]?.name;
          if (cls) toggleAssetClassDetail(cls);
        }
      });
    }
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
  const rows = showAllHoldings ? sortedHoldings() : sortedHoldings().slice(0, 5);
  return table(["종목", "계좌", "수량", "평단가", "현재가", "평가금", "수익금 / 수익률", "누적 배당"], rows.map(h => {
    const i = instrument(h.instrumentId), a = account(h.accountId);
    const t = tone(h.unrealizedPnlKrw);
    const hKey = `${h.accountId}:${h.instrumentId}`;
    return `<tr data-holding-key="${hKey}" data-drilldown="holding" aria-selected="${selectedHoldingKey === hKey}">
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

function openHoldingDrawer(accountId, instrumentId) {
  const h = data.holdings.find(x => x.accountId === Number(accountId) && x.instrumentId === Number(instrumentId));
  if (!h) return;
  const i = instrument(h.instrumentId), a = account(h.accountId);
  const t = tone(h.unrealizedPnlKrw);
  selectedHoldingKey = `${h.accountId}:${h.instrumentId}`;
  for (const tr of $$("#holdings-panel tbody tr[data-holding-key]")) {
    tr.setAttribute("aria-selected", String(tr.dataset.holdingKey === selectedHoldingKey));
  }
  const ownTrades = data.trades
    .filter(tr => tr.accountId === h.accountId && tr.instrumentId === h.instrumentId)
    .sort((x, y) => y.date.localeCompare(x.date) || y.id - x.id);
  const drawer = $("#holding-drawer"), backdrop = $("#drawer-backdrop");
  if (!drawer || !backdrop) return;
  drawer.innerHTML = `
    <div class="asset-detail-head">
      <div class="asset-detail-title">
        <i class="asset-dot" style="background:${assetColorVar(i.assetClass)}"></i>
        <h2>${html(i.name)}</h2>
        <span class="count-chip">${html(i.assetClass)}</span>
      </div>
      <button type="button" class="button quiet asset-detail-close" id="close-holding-drawer" aria-label="종목 상세 닫기">${icon("close")}</button>
    </div>
    <p class="small muted holding-drawer-sub">${html(i.symbol)} · ${html(a.broker)} (${html(a.name)})</p>
    <div class="asset-detail-summary">
      <div><span>평가금액</span><strong>${won(h.valueKrw)}</strong></div>
      <div><span>미실현 손익</span><strong class="${t}">${signed(h.unrealizedPnlKrw)}원 (${signed(h.unrealizedReturnPct, 2)}%)</strong></div>
    </div>
    <div class="asset-detail-list">
      <div class="asset-item-row"><div class="asset-item-main"><span class="asset-item-name">보유 수량 / 평균 단가</span><span class="asset-item-val">${i.assetClass === "채권" ? `${num(h.quantity)}좌` : `${num(h.quantity, 2)}주`} · ${money(h.averagePrice, i.currency)}</span></div></div>
      <div class="asset-item-row"><div class="asset-item-main"><span class="asset-item-name">현재가 / 적용 환율</span><span class="asset-item-val">${money(h.currentPrice, i.currency)}${i.currency === "USD" ? ` (${num(h.fxRate, 2)}원)` : ""}</span></div></div>
      <div class="asset-item-row"><div class="asset-item-main"><span class="asset-item-name">누적 배당 (세후)</span><span class="asset-item-val profit">+${won(h.dividendNetKrw)}</span></div></div>
    </div>
    <div>
      <div class="section-head holding-drawer-sec-head"><h3>최근 체결 이력</h3><span class="count-chip">${ownTrades.length}건</span></div>
      <div class="holding-drawer-trades">
        ${ownTrades.slice(0, 6).map(tr => `<div class="holding-drawer-trade">
          <span>${dateText(tr.date)} · <strong class="${tr.side === "buy" ? "profit" : "loss"}">${tr.side === "buy" ? "매수" : "매도"}</strong></span>
          <strong class="num">${num(tr.quantity, tr.quantity % 1 ? 2 : 0)}주 @ ${money(tr.price, i.currency)}</strong>
        </div>`).join("") || '<p class="small muted">체결 기록이 없습니다.</p>'}
      </div>
    </div>
    <div class="holding-drawer-foot">
      <button type="button" class="button primary" id="drawer-add-trade" data-account-id="${h.accountId}" data-instrument-id="${h.instrumentId}">${icon("plus")}이 종목 거래 추가</button>
    </div>
  `;
  drawer.hidden = false;
  backdrop.hidden = false;
  drawer.setAttribute("aria-hidden", "false");
}

function closeHoldingDrawer() {
  const drawer = $("#holding-drawer"), backdrop = $("#drawer-backdrop");
  if (drawer) { drawer.hidden = true; drawer.setAttribute("aria-hidden", "true"); }
  if (backdrop) backdrop.hidden = true;
  selectedHoldingKey = null;
  for (const tr of $$("#holdings-panel tbody tr[data-holding-key]")) tr.setAttribute("aria-selected", "false");
}

function openMoreSheet() {
  const sheet = $("#more-sheet");
  if (!sheet) return;
  const items = [
    ["banking", "현금 · 예·적금", "입출금·파킹·만기 계산"],
    ["dividends", "배당", "연도·월별 배당 흐름"],
    ["bonds", "채권", "표면금리·이자 지급일"],
    ["import", "CSV 가져오기", "거래 내역 일괄 등록"],
    ["settings", "증권사 API 설정", "동기화 및 계좌 관리"]
  ];
  sheet.innerHTML = `<form method="dialog">
    <div class="dialog-head"><h2 id="more-sheet-title">전체 메뉴</h2><button type="button" class="button quiet" id="close-more-sheet" aria-label="닫기">${icon("close")}</button></div>
    <div class="more-sheet-list">
      ${items.map(([k, title, sub]) => `<a class="more-sheet-item" href="#${k}" data-sheet-route="${k}"><span>${title}</span><small>${sub}</small></a>`).join("")}
    </div>
  </form>`;
  sheet.showModal();
  $("#close-more-sheet")?.addEventListener("click", () => sheet.close());
  for (const a of sheet.querySelectorAll("[data-sheet-route]")) {
    a.addEventListener("click", () => sheet.close());
  }
}

/* Calendar */
function shiftYearMonth(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}
function weekdayKo(ymd) {
  return ["일", "월", "화", "수", "목", "금", "토"][new Date(`${ymd}T00:00:00Z`).getUTCDay()];
}
function relativeDayText(ymd, asOf) {
  if (ymd === asOf) return "기준일";
  const diff = Math.round((Date.parse(`${ymd}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86400000);
  return diff > 0 ? `D-${diff}` : `${Math.abs(diff)}일 전`;
}
function calendarEventsFiltered() {
  const all = buildCalendarEvents(data);
  const filtered = calFilter === "all" ? all : all.filter(e => e.category === calFilter);
  return { all, filtered };
}
function ensureCalendarSelection(filtered) {
  if (!/^\d{4}-\d{2}$/.test(calMonth)) calMonth = data.asOf.slice(0, 7);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(calSelectedDate)) {
    calSelectedDate = data.asOf;
  }
  if (!calSelectedDate.startsWith(calMonth)) {
    const firstInMonth = filtered.find(e => e.date.startsWith(calMonth));
    calSelectedDate = data.asOf.startsWith(calMonth) ? data.asOf : (firstInMonth ? firstInMonth.date : `${calMonth}-01`);
  }
}
function setCalendarMonth(nextYm, preferredDate = "") {
  calMonth = nextYm;
  const { filtered } = calendarEventsFiltered();
  if (preferredDate && preferredDate.startsWith(nextYm)) {
    calSelectedDate = preferredDate;
  } else if (data.asOf.startsWith(nextYm)) {
    calSelectedDate = data.asOf;
  } else {
    const firstInMonth = filtered.find(e => e.date.startsWith(nextYm));
    calSelectedDate = firstInMonth ? firstInMonth.date : `${nextYm}-01`;
  }
}
function shortChipTitle(ev) {
  const stripped = ev.title
    .replace(/\s*\(\d+\/\d+회\)$/, "")
    .replace(/\s*가입\s*\(\d+\/\d+회\)$/, "")
    .replace(/\s*(매수|매도|배당금|가입|만기 상환|만기|이자)$/, "")
    .trim();
  return `${ev.badge} · ${stripped || ev.title}`;
}
function calendarDayDetailMarkup(ymd, eventsByDate) {
  const dayEvents = eventsByDate.get(ymd) || [];
  const rel = relativeDayText(ymd, data.asOf);
  const listHtml = dayEvents.length
    ? `<div class="cal-day-list">${dayEvents.map(ev => {
      const sign = ev.direction === "in" ? "+" : "";
      const amtCls = ev.direction === "in" ? "profit" : "";
      const linkLabel = ev.category === "trade" ? "거래내역" : ev.category === "dividend" ? "배당" : ev.category === "bond" ? "채권" : "예·적금";
      return `<div class="cal-event-card">
        <div class="cal-event-top">
          <div class="cal-event-badges">
            <span class="cal-badge is-${ev.subtype || ev.category}">${html(ev.badge)}</span>
            <span class="badge-pill${ev.status === "done" ? " is-api" : ""}">${ev.status === "done" ? "완료" : "예정"}</span>
          </div>
          <strong class="cal-event-amt ${amtCls}">${sign}${won(ev.amountKrw)}</strong>
        </div>
        <div class="cal-event-title">${html(ev.title)}</div>
        <div class="cal-event-sub">${html(ev.subtitle)}</div>
        <div class="cal-event-foot">
          <a class="button quiet" href="${ev.link}">${linkLabel} 보기 →</a>
        </div>
      </div>`;
    }).join("")}</div>`
    : `<div class="cal-day-empty">
        <p class="muted small">선택한 날짜에 등록된 일정이 없습니다.</p>
        <div class="actions">
          <button type="button" class="button quiet" data-add="trades">${icon("plus")}거래 추가</button>
          <button type="button" class="button quiet" data-add="cash-accounts">${icon("plus")}계좌 · 예적금 추가</button>
        </div>
      </div>`;

  return `<div class="cal-day-head">
      <div>
        <h3>${dateText(ymd)} (${weekdayKo(ymd)})</h3>
        <span class="badge-pill${ymd === data.asOf ? " is-deposit" : ""}">${rel}</span>
      </div>
      <span class="count-chip">${dayEvents.length}건</span>
    </div>
    ${listHtml}`;
}

function calendarPage() {
  const { all, filtered } = calendarEventsFiltered();
  ensureCalendarSelection(filtered);

  const mobile = innerWidth <= 760;
  const [calY, calM] = calMonth.split("-").map(Number);
  const eventsByDate = new Map();
  for (const ev of filtered) {
    if (!eventsByDate.has(ev.date)) eventsByDate.set(ev.date, []);
    eventsByDate.get(ev.date).push(ev);
  }

  const monthEvents = filtered.filter(e => e.date.startsWith(calMonth));

  const yearsFromEvents = all.map(e => Number(e.date.slice(0, 4)));
  const minYear = Math.min(2021, calY, ...yearsFromEvents);
  const maxYear = Math.max(2029, calY, ...yearsFromEvents);
  const yearOptions = Array.from({ length: maxYear - minYear + 1 }, (_, i) => minYear + i);

  const firstDayMs = Date.UTC(calY, calM - 1, 1);
  const firstDow = new Date(firstDayMs).getUTCDay();
  const gridStartMs = firstDayMs - firstDow * 86400000;
  const cells = Array.from({ length: 42 }, (_, idx) => {
    const d = new Date(gridStartMs + idx * 86400000).toISOString().slice(0, 10);
    return { date: d, day: Number(d.slice(8, 10)), inMonth: d.startsWith(calMonth), dow: idx % 7 };
  });

  const filterTabs = [
    ["all", "전체"],
    ["trade", "거래"],
    ["dividend", "배당"],
    ["savings", "예·적금"],
    ["maturity", "만기"],
    ["bond", "채권"]
  ];

  const upcomingMajor = all.filter(
    e => e.date > data.asOf && (e.category === "maturity" || e.category === "bond")
  );

  const upcomingYears = [];
  for (const ev of upcomingMajor) {
    const year = ev.date.slice(0, 4);
    const ym = ev.date.slice(0, 7);
    let yGroup = upcomingYears.find(g => g.year === year);
    if (!yGroup) {
      yGroup = { year, count: 0, totalKrw: 0, months: [] };
      upcomingYears.push(yGroup);
    }
    yGroup.count += 1;
    yGroup.totalKrw += ev.amountKrw;

    let mGroup = yGroup.months.find(m => m.ym === ym);
    if (!mGroup) {
      mGroup = { ym, month: Number(ev.date.slice(5, 7)), count: 0, totalKrw: 0, items: [] };
      yGroup.months.push(mGroup);
    }
    mGroup.count += 1;
    mGroup.totalKrw += ev.amountKrw;
    mGroup.items.push(ev);
  }

  if (upcomingYears.length) {
    if (!calOpenYears) calOpenYears = new Set([upcomingYears[0].year]);
    if (!calOpenMonths) calOpenMonths = new Set([upcomingYears[0].months[0].ym]);
  }

  const todayAction = `<button type="button" class="button" data-cal-today>기준일 (${dateText(data.asOf)})</button>`;

  return subRouteSwitch([["calendar", "자산 캘린더"], ["dividends", "배당"]]) + pageHead("자산 캘린더", "", todayAction) +
    `<div class="cal-toolbar">
      <div class="cal-nav" aria-label="월 이동">
        <button type="button" class="button cal-step-btn" data-cal-step="-1" aria-label="이전 달">‹</button>
        <select id="cal-year" class="inline-select" aria-label="조회 연도">
          ${yearOptions.map(y => `<option value="${y}"${y === calY ? " selected" : ""}>${y}년</option>`).join("")}
        </select>
        <select id="cal-month" class="inline-select" aria-label="조회 월">
          ${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<option value="${String(m).padStart(2, "0")}"${m === calM ? " selected" : ""}>${m}월</option>`).join("")}
        </select>
        <button type="button" class="button cal-step-btn" data-cal-step="1" aria-label="다음 달">›</button>
      </div>
      <div class="range" aria-label="일정 종류 필터">
        ${filterTabs.map(([k, label]) => `<button type="button" data-cal-filter="${k}" aria-pressed="${calFilter === k}">${label}</button>`).join("")}
      </div>
    </div>
    <div class="cal-layout">
      <section class="panel cal-board" aria-label="${calY}년 ${calM}월 달력">
        <div class="cal-weekdays" aria-hidden="true">
          ${["일", "월", "화", "수", "목", "금", "토"].map((d, i) => `<div class="${i === 0 ? "is-sun" : i === 6 ? "is-sat" : ""}">${d}</div>`).join("")}
        </div>
        <div class="cal-cells">
          ${cells.map(cell => {
            const evs = eventsByDate.get(cell.date) || [];
            const isSelected = cell.date === calSelectedDate;
            const isToday = cell.date === data.asOf;
            const cls = [
              "cal-cell",
              cell.inMonth ? "" : "is-outside",
              isToday ? "is-today" : "",
              isSelected ? "is-selected" : "",
              cell.dow === 0 ? "is-sun" : cell.dow === 6 ? "is-sat" : ""
            ].filter(Boolean).join(" ");
            const desktopChips = evs.slice(0, 2).map(ev =>
              `<span class="cal-chip is-${ev.subtype || ev.category}">${html(shortChipTitle(ev))}</span>`
            ).join("") + (evs.length > 2 ? `<span class="cal-more">+${evs.length - 2}건</span>` : "");
            const mobileDots = evs.slice(0, 4).map(ev =>
              `<i class="cal-dot is-${ev.subtype || ev.category}"></i>`
            ).join("") + (evs.length > 4 ? `<span class="cal-dot-more">+${evs.length - 4}</span>` : "");
            return `<button type="button" class="${cls}" data-cal-date="${cell.date}" aria-label="${dateText(cell.date)} 일정 ${evs.length}건" aria-pressed="${isSelected}">
              <span class="cal-cell-top"><span class="cal-day-num">${cell.day}</span>${isToday ? '<span class="cal-today-dot" title="기준일"></span>' : ""}</span>
              <span class="cal-chips">${desktopChips}</span>
              <span class="cal-dots">${mobileDots}</span>
            </button>`;
          }).join("")}
        </div>
      </section>
      <div class="cal-side">
        <section class="panel cal-day-detail" id="cal-day-detail" aria-label="선택한 날짜 일정">
          ${calendarDayDetailMarkup(calSelectedDate, eventsByDate)}
        </section>
        <details class="panel cal-month-agenda"${mobile ? "" : " open"} aria-label="${calM}월 전체 일정">
          <summary class="cal-agenda-summary">
            <h3>${calM}월 전체 일정</h3>
            <span class="count-chip">${monthEvents.length}건</span>
          </summary>
          <div class="cal-agenda-body">
            ${monthEvents.length
              ? `<div class="cal-agenda-list">${monthEvents.map(ev => {
                const isSel = ev.date === calSelectedDate;
                return `<button type="button" class="cal-agenda-item${isSel ? " is-selected" : ""}" data-cal-date="${ev.date}">
                  <span class="cal-agenda-date">${ev.date.slice(5).replace("-", ".")}</span>
                  <span class="cal-badge is-${ev.subtype || ev.category}">${html(ev.badge)}</span>
                  <span class="cal-agenda-title">${html(ev.title)}</span>
                  <strong class="cal-agenda-amt ${ev.direction === "in" ? "profit" : ""}">${ev.direction === "in" ? "+" : ""}${won(ev.amountKrw)}</strong>
                </button>`;
              }).join("")}</div>`
              : '<div class="empty cal-agenda-empty">이 달에는 선택한 구분의 일정이 없습니다.</div>'}
          </div>
        </details>
      </div>
    </div>
    ${upcomingYears.length ? `<section class="tree cal-upcoming-section" aria-label="다가오는 주요 만기 및 채권 일정">
      <div class="section-head">
        <div><h2>다가오는 주요 만기 · 채권 일정</h2><span class="count-chip">${upcomingMajor.length}건</span></div>
        <span class="small muted">${mobile ? "터치하여 해당 날짜로 이동" : "선택하면 해당 날짜로 이동합니다"}</span>
      </div>
      <div class="panel table-panel cal-upcoming-panel">
        ${upcomingYears.map(yg => `<details class="cal-year-group" data-cal-year="${yg.year}"${calOpenYears?.has(yg.year) ? " open" : ""}>
          <summary class="cal-year-summary">
            <strong>${yg.year}년</strong>
            <span class="count-chip">${yg.count}건</span>
            <span class="num profit">+${won(yg.totalKrw)}</span>
          </summary>
          <div class="cal-year-body">
            ${yg.months.map(mg => `<details class="cal-month-group" data-cal-ym="${mg.ym}"${calOpenMonths?.has(mg.ym) ? " open" : ""}>
              <summary class="cal-month-head">
                <span class="cal-month-label"><strong>${mg.month}월</strong><span>${mg.count}건</span></span>
                <span class="cal-month-sum num">+${won(mg.totalKrw)}</span>
              </summary>
              <div class="cal-upcoming-list">
                ${mg.items.map(ev => `<button type="button" class="cal-upcoming-row${ev.date === calSelectedDate ? " is-selected" : ""}" data-cal-jump="${ev.date}">
                  <span class="cal-upcoming-left">
                    <span class="cal-upcoming-main">
                      <span class="cal-badge is-${ev.subtype || ev.category}">${html(ev.badge)}</span>
                      <strong class="cal-upcoming-title">${html(ev.title)}</strong>
                    </span>
                    <span class="cal-upcoming-sub">${Number(ev.date.slice(8))}일 (${weekdayKo(ev.date)}) · ${html(ev.subtitle)}</span>
                  </span>
                  <span class="cal-upcoming-right">
                    <strong class="cal-upcoming-amt profit">+${won(ev.amountKrw)}</strong>
                    <span class="cal-upcoming-dday">${relativeDayText(ev.date, data.asOf)} ›</span>
                  </span>
                </button>`).join("")}
              </div>
            </details>`).join("")}
          </div>
        </details>`).join("")}
      </div>
    </section>` : ""}`;
}

/* Banking / Cash & Savings */
const CASH_CATEGORY_LABELS = { checking: "입출금 · 파킹", deposit: "정기예금", installment: "정기적금", broker_cash: "증권 예수금" };
const TAX_LABELS = { normal: "일반과세 15.4%", preferential: "세금우대 9.5%", taxfree: "비과세" };

function bankingPage() {
  const list = data.cashHoldings || [];
  const b = data.banking || { totalBalanceKrw: 0, liquidCashKrw: 0, savingsKrw: 0, accruedInterestNetKrw: 0, expectedInterestNetKrw: 0, maturityTotalNetKrw: 0 };
  const filtered = bankingFilter === "all" ? list : list.filter(c => c.category === bankingFilter);
  const savingsItems = filtered.filter(c => c.category === "deposit" || c.category === "installment");
  const liquidItems = filtered.filter(c => c.category === "checking" || c.category === "broker_cash");
  const mobile = innerWidth <= 760;

  const upcoming = [];
  for (const c of list) {
    if (c.category === "installment" && c.nextPaymentDate) {
      upcoming.push({ date: c.nextPaymentDate, kind: "납입", name: c.name, amountKrw: c.principal * c.fxRate });
    }
    if ((c.category === "deposit" || c.category === "installment") && c.maturityDate && !c.matured) {
      upcoming.push({ date: c.maturityDate, kind: "만기", name: c.name, amountKrw: c.maturityTotalNetKrw });
    }
  }
  upcoming.sort((x, y) => x.date.localeCompare(y.date));
  const nextEvent = upcoming[0];

  const action = !window.__DEMO_API__ && data.connectedBrokers > 0
    ? `<div class="head-actions"><button type="button" class="button sync-now-btn${syncingAll ? " is-spinning" : ""}" data-sync-all data-sync-all-label="예수금 동기화"${syncingAll ? " disabled" : ""}>${icon("refresh")}<span>${syncingAll ? "동기화 중..." : "예수금 동기화"}</span></button>${addButton("cash-accounts")}</div>`
    : addButton("cash-accounts");

  const filterTabs = [
    ["all", "전체"],
    ["checking", "입출금·파킹"],
    ["deposit", "정기예금"],
    ["installment", "정기적금"],
    ["broker_cash", "증권 예수금"]
  ];

  const savingsCards = savingsItems.map(c => {
    const isInstallment = c.category === "installment";
    const ddayText = c.matured ? "만기 도래" : `D-${c.daysLeft}`;
    const progressText = isInstallment
      ? `${c.paidCount} / ${c.totalInstallments}회 납입 (${num(c.progressPct, 0)}%)`
      : `경과 ${c.elapsedDays} / ${c.totalDays}일 (${num(c.progressPct, 0)}%)`;
    const progressSub = isInstallment
      ? `월 ${money(c.principal, c.currency)}${c.currency === "KRW" ? "원" : ""} · 매월 ${c.paymentDay}일${c.nextPaymentDate ? ` · 다음 ${dateText(c.nextPaymentDate)}` : ""}`
      : `${dateText(c.startDate)} ~ ${dateText(c.maturityDate)}`;
    return `<section class="panel savings-card">
      <div class="savings-head">
        <div class="savings-title-wrap">
          <div class="savings-title">${html(c.name)}</div>
          <p class="savings-sub">${html(c.institution)}${c.memo ? ` · ${html(c.memo)}` : ""}</p>
          <div class="savings-badges">
            <span class="badge-pill ${isInstallment ? "is-installment" : "is-deposit"}">${CASH_CATEGORY_LABELS[c.category]}</span>
            <span class="badge-pill">연 ${num(c.rate, 2)}% · ${c.interestType === "compound" ? "월복리" : "단리"}</span>
            <span class="badge-pill">${TAX_LABELS[c.taxType] || "일반과세"}</span>
            <span class="badge-pill is-dday">${ddayText}</span>
          </div>
        </div>
        <div class="savings-head-actions">
          <button type="button" class="button quiet" data-edit="cash-accounts:${c.id}">수정</button>
          <button type="button" class="button quiet danger" data-delete="cash-accounts:${c.id}">삭제</button>
        </div>
      </div>
      <div class="savings-progress">
        <div class="savings-progress-head">
          <span>${progressText}</span>
          <span class="small muted">${progressSub}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.max(0, c.progressPct || 0))}%;background:${isInstallment ? "var(--success)" : "var(--accent)"}"></div></div>
      </div>
      <div class="savings-metrics">
        <div class="savings-metric"><span>현재 납입원금</span><strong>${won(c.balanceKrw)}</strong>${c.currency !== "KRW" ? `<small>${money(c.paidNative, c.currency)} ${c.currency}</small>` : ""}</div>
        <div class="savings-metric"><span>경과 세후이자</span><strong class="profit">+${won(c.accruedNetKrw)}</strong><small>기준일 ${dateText(data.asOf)}</small></div>
        <div class="savings-metric"><span>만기 예상 세후이자</span><strong class="profit">+${won(c.maturityInterestNetKrw)}</strong><small>세전 ${won(c.maturityInterestGrossKrw)}</small></div>
        <div class="savings-metric"><span>만기 예상 수령액</span><strong>${won(c.maturityTotalNetKrw)}</strong><small>원금 ${won(c.maturityPrincipalKrw)}</small></div>
      </div>
      ${isInstallment && c.schedule.length ? `<details${mobile ? "" : ""}>
        <summary>회차별 납입 일정 <span class="num">${c.totalInstallments}회</span></summary>
        ${table(["회차", "납입 예정일", "납입액", "누적 원금", "상태"], c.schedule.map(s => `<tr>
          <td>${s.round}회</td>
          <td>${dateText(s.date)}</td>
          <td class="num">${won(s.amountKrw)}</td>
          <td class="num">${won(s.cumulativeKrw)}</td>
          <td class="num"><span class="badge-pill${s.paid ? " is-api" : ""}">${s.paid ? "납입 완료" : "예정"}</span></td>
        </tr>`).join(""), `${c.name} 납입 일정`, "", 2)}
      </details>` : ""}
    </section>`;
  }).join("");

  const liquidSection = liquidItems.length ? `<div class="savings-section-title">
      <div><h2>입출금 · 증권사 예수금</h2><span class="count-chip">${liquidItems.length}계좌</span></div>
      <span class="small muted">수시 입출금 및 매수 대기자금</span>
    </div>
    <section class="panel table-panel">
      ${table(["계좌 / 금융기관", "구분", "금리 / 과세", "연 예상 세후이자", "현재 잔액 (KRW)", "관리"], liquidItems.map(c => {
        const balanceNative = c.currency === "KRW" ? "" : `${money(c.principal, c.currency)} ${c.currency} · 환율 ${num(c.fxRate, 2)}`;
        const sourceTag = c.source === "api" ? '<span class="badge-pill is-api">API 자동</span>' : "";
        return `<tr>
          <td class="holding-name"><strong>${html(c.name)}</strong><span class="secondary">${html(c.institution)}${c.memo ? ` · ${html(c.memo)}` : ""} ${sourceTag}</span></td>
          <td><span class="badge-pill ${c.category === "checking" ? "is-checking" : ""}">${CASH_CATEGORY_LABELS[c.category]}</span></td>
          <td class="num">${c.rate > 0 ? `연 ${num(c.rate, 2)}%` : "—"}<span class="secondary">${TAX_LABELS[c.taxType] || "일반과세"}</span></td>
          <td class="num">${c.annualInterestNetKrw > 0 ? `+${won(c.annualInterestNetKrw)}` : "—"}</td>
          <td class="num"><strong>${won(c.balanceKrw)}</strong>${balanceNative ? `<span class="secondary">${balanceNative}</span>` : ""}</td>
          <td class="num"><button type="button" class="button quiet" data-edit="cash-accounts:${c.id}">수정</button><button type="button" class="button quiet danger" data-delete="cash-accounts:${c.id}">삭제</button></td>
        </tr>`;
      }).join(""), "입출금 및 예수금 계좌 목록", "cash-desktop")}
      <div class="cash-mobile">
        ${liquidItems.map(c => `<details class="m-row">
          <summary class="m-row-main">
            <div class="m-row-left">
              <strong class="m-name"><i class="asset-dot" style="background:var(--chart-6)"></i><span>${html(c.name)}</span></strong>
              <span class="m-sub">${html(c.institution)} · ${CASH_CATEGORY_LABELS[c.category]}${c.rate > 0 ? ` · 연 ${num(c.rate, 2)}%` : ""}</span>
            </div>
            <div class="m-row-right">
              <strong class="m-val">${won(c.balanceKrw)}</strong>
              <span class="m-sub">${c.source === "api" ? "API 자동" : (c.currency !== "KRW" ? `${money(c.principal, c.currency)} ${c.currency}` : (c.annualInterestNetKrw > 0 ? `연 +${won(c.annualInterestNetKrw)}` : "현금"))}</span>
            </div>
          </summary>
          <div class="m-row-detail">
            <div><span>과세 구분</span><strong>${TAX_LABELS[c.taxType] || "일반과세"}</strong></div>
            <div><span>연 예상 세후이자</span><strong>${c.annualInterestNetKrw > 0 ? `+${won(c.annualInterestNetKrw)}` : "—"}</strong></div>
            ${c.memo ? `<div><span>메모</span><strong>${html(c.memo)}</strong></div>` : ""}
            <div class="m-row-actions">
              <button type="button" class="button quiet" data-edit="cash-accounts:${c.id}">수정</button>
              <button type="button" class="button quiet danger" data-delete="cash-accounts:${c.id}">삭제</button>
            </div>
          </div>
        </details>`).join("")}
      </div>
    </section>` : "";

  return subRouteSwitch([["banking", "현금 · 예·적금"], ["bonds", "채권"]]) + pageHead("현금 · 예·적금", "은행 입출금, 정기예금, 정기적금과 증권사 예수금을 통합 관리합니다.", action) +
    `<div class="trend-summary bond-summary desktop-only-grid">
      <div class="trend-tile"><small>현금 · 예·적금 합계</small><strong>${won(b.totalBalanceKrw)}</strong><span class="tile-sub">입출금·예수금 ${won(b.liquidCashKrw)} · 예·적금 ${won(b.savingsKrw)}</span></div>
      <div class="trend-tile"><small>예·적금 만기 예상 세후이자</small><strong class="profit">+${won(b.expectedInterestNetKrw)}</strong><span class="tile-sub">경과 세후이자 +${won(b.accruedInterestNetKrw)} · 만기 수령 ${won(b.maturityTotalNetKrw)}</span></div>
      <div class="trend-tile"><small>다가오는 일정</small><strong>${nextEvent ? `${dateText(nextEvent.date)} (${nextEvent.kind})` : "—"}</strong><span class="tile-sub">${nextEvent ? `${html(nextEvent.name)} · ${won(nextEvent.amountKrw)}` : "예정된 납입·만기 일정 없음"}</span></div>
    </div>
    <div class="mobile-kpi-card bond-mobile-summary">
      <div class="mobile-kpi-main">
        <span class="small muted">현금 · 예·적금 합계 (${list.length}계좌)</span>
        <strong>${won(b.totalBalanceKrw)}</strong>
        <span class="mobile-kpi-delta profit">만기 예상 세후이자 +${won(b.expectedInterestNetKrw)}</span>
      </div>
      <div class="mobile-kpi-foot"><span>유동 현금 ${won(b.liquidCashKrw)}</span><span>${nextEvent ? `다음 ${nextEvent.kind} ${dateText(nextEvent.date)}` : "예·적금 " + won(b.savingsKrw)}</span></div>
    </div>
    <div class="banking-toolbar">
      <div class="range" aria-label="계좌 구분 필터">
        ${filterTabs.map(([k, label]) => `<button type="button" data-cash-filter="${k}" aria-pressed="${bankingFilter === k}">${label}</button>`).join("")}
      </div>
    </div>
    ${!filtered.length
      ? `<div class="panel empty">조건에 맞는 계좌·예적금이 없습니다. 오른쪽 위 버튼으로 추가해 보세요.</div>`
      : `${savingsItems.length ? `<div class="savings-section-title"><div><h2>정기예금 · 정기적금</h2><span class="count-chip">${savingsItems.length}상품</span></div><span class="small muted">만기 세후 이자 자동 계산</span></div><div class="savings-grid">${savingsCards}</div>` : ""}${liquidSection}`}
    <p class="note">은행 예·적금은 국내 오픈뱅킹 심사 제약으로 직접 등록·관리하며, 가입일·금리·만기일만 입력하면 회차와 세후 이자를 자동 계산합니다. 증권사 예수금은 API 동기화 시 자동 갱신됩니다.</p>`;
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

  return subRouteSwitch([["calendar", "자산 캘린더"], ["dividends", "배당"]]) + pageHead("배당", "지급일 환율로 환산한 연도·월별 배당 기록입니다.", divAction) +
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

  return subRouteSwitch([["banking", "현금 · 예·적금"], ["bonds", "채권"]]) + pageHead("채권", "보유 채권의 표면금리, 이자 지급일, 만기 원금 일정을 확인하세요.") +
    `${data.bonds.length ? `<div class="trend-summary bond-summary desktop-only-grid">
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
    </div>
    <p class="note">예상 일정은 현재 보유 수량 기준입니다. 이자는 세전이며 외화는 ${dateText(data.asOf)} 환율로 환산합니다.</p>`;
}

/* CSV Import */
function importPage() {
  const sampleItems = [["kiwoom", "키움증권"], ["korea-investment", "한국투자증권"], ["nh", "NH 나무"]];
  return subRouteSwitch([["import", "CSV 가져오기"], ["settings", "증권사 API 설정"]]) + pageHead("CSV 가져오기", "파일을 선택하거나 끌어다 놓아 검토한 뒤 거래 원장에 한 번에 반영합니다.") +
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
  const autoSyncOn = autoMin > 0;
  const displayAutoMin = autoSyncOn ? autoMin : 5;
  const autoTrade = data?.autoTradeSync !== false;
  const tradeDays = Number(data?.tradeSyncDays ?? 30);
  const autoDiv = data?.autoDividendSync !== false;
  const divDays = Number(data?.dividendSyncDays ?? 365);
  const execs = data?.apiExecutions || [];
  const buys = execs.filter(x => x.side === "buy").length;
  const sells = execs.filter(x => x.side === "sell").length;
  const divCount = data?.dividends?.length || 0;
  const divNetKrw = data?.summary?.dividendNetKrw || 0;
  const connectedCount = data?.connectedBrokers || 0;
  const lastTxt = data?.syncedAt ? `최근 동기화 ${timeText(data.syncedAt)}` : "아직 동기화 기록 없음";
  const tradeLastTxt = data?.tradeSyncedAt ? `최근 확인 ${timeText(data.tradeSyncedAt)}` : "아직 조회 기록 없음";
  const divLastTxt = data?.dividendSyncedAt ? `최근 확인 ${timeText(data.dividendSyncedAt)}` : "아직 조회 기록 없음";
  const canSync = !window.__DEMO_API__ && connectedCount > 0;
  const demoDisabled = window.__DEMO_API__ ? " disabled" : "";
  const autoOpts = [[1, "1분마다"], [5, "5분마다 (권장)"], [15, "15분마다"], [30, "30분마다"]];
  const dayOpts = [[7, "최근 7일"], [30, "최근 30일"], [90, "최근 90일"]];
  const divDayOpts = [[90, "최근 90일"], [180, "최근 180일"], [365, "최근 1년"]];
  return subRouteSwitch([["import", "CSV 가져오기"], ["settings", "증권사 API 설정"]]) + pageHead("설정", "증권사 Open API 연결과 자동 동기화·기록 주기를 관리합니다.") +
    `<div class="notice"><span>조회 전용 연결이며 주문 기능은 없습니다. 키와 계좌번호는 Windows 자격 증명 관리자에만 저장합니다. 연결 후 <strong>잔고 데이터 가져오기</strong>를 한 번 실행하면 이후 대시보드에서 자동·원클릭 갱신됩니다.</span></div>
    <h2 class="settings-subheading">자동 동기화 · 기록</h2>
    <section class="panel settings-group" aria-label="자동 동기화 및 자동 기록">
      <div class="settings-row">
        <div class="settings-row-info">
          <div class="settings-row-title">
            <h3>보유잔고 · 현재가 동기화</h3>
            <span class="count-chip">연결 ${connectedCount}곳</span>
          </div>
          <p class="small muted">앱이 열려 있을 때 최신 잔고와 현재가를 자동 갱신 · ${html(lastTxt)}</p>
        </div>
        <div class="settings-row-controls">
          <label class="switch-wrap" title="자동 잔고 동기화 켜기/끄기">
            <input type="checkbox" role="switch" class="toggle-switch" id="auto-sync-enabled" aria-label="자동 잔고 동기화 사용"${autoSyncOn ? " checked" : ""}${demoDisabled}>
            <span class="switch-track" aria-hidden="true"></span>
          </label>
          <label class="visually-hidden" for="auto-sync-select">자동 동기화 주기</label>
          <select id="auto-sync-select"${window.__DEMO_API__ || !autoSyncOn ? " disabled" : ""}>${autoOpts.map(([v, l]) => `<option value="${v}"${v === displayAutoMin ? " selected" : ""}>${l}</option>`).join("")}</select>
          <button type="button" class="button sync-now-btn${syncingAll ? " is-spinning" : ""}" data-sync-all data-sync-all-label="전체 동기화"${!canSync || syncingAll ? " disabled" : ""}>${icon("refresh")}<span>${syncingAll ? "동기화 중..." : "전체 동기화"}</span></button>
        </div>
      </div>
      <div class="settings-row">
        <div class="settings-row-info">
          <div class="settings-row-title">
            <h3>매수 · 매도 체결내역</h3>
            <span class="count-chip">누적 ${execs.length}건 · 매수 ${buys} · 매도 ${sells}</span>
          </div>
          <p class="small muted">체결내역을 중복 없이 거래내역 화면에 자동 기록 · ${html(tradeLastTxt)}</p>
        </div>
        <div class="settings-row-controls">
          <label class="switch-wrap" title="매수/매도 자동 기록 켜기/끄기">
            <input type="checkbox" role="switch" class="toggle-switch" id="trade-sync-enabled" aria-label="매수 / 매도 자동 기록 사용"${autoTrade ? " checked" : ""}${demoDisabled}>
            <span class="switch-track" aria-hidden="true"></span>
          </label>
          <label class="visually-hidden" for="trade-sync-days">체결 조회 기간</label>
          <select id="trade-sync-days"${window.__DEMO_API__ || !autoTrade ? " disabled" : ""}>${dayOpts.map(([v, l]) => `<option value="${v}"${v === tradeDays ? " selected" : ""}>${l}</option>`).join("")}</select>
          <button type="button" class="button sync-now-btn${syncingTrades ? " is-spinning" : ""}" data-sync-trades data-sync-trades-label="체결 가져오기"${!canSync || syncingTrades ? " disabled" : ""}>${icon("refresh")}<span>${syncingTrades ? "기록 중..." : "체결 가져오기"}</span></button>
        </div>
      </div>
      <div class="settings-row">
        <div class="settings-row-info">
          <div class="settings-row-title">
            <h3>배당 · ETF 분배금</h3>
            <span class="count-chip">${divCount}건 · 세후 ${won(divNetKrw)}</span>
          </div>
          <p class="small muted">한국투자(국내)·토스(국내+미국)·NH(국내) 배당금을 자동 기록 · ${html(divLastTxt)}</p>
        </div>
        <div class="settings-row-controls">
          <label class="switch-wrap" title="배당금 자동 기록 켜기/끄기">
            <input type="checkbox" role="switch" class="toggle-switch" id="div-sync-enabled" aria-label="배당금 자동 기록 사용"${autoDiv ? " checked" : ""}${demoDisabled}>
            <span class="switch-track" aria-hidden="true"></span>
          </label>
          <label class="visually-hidden" for="div-sync-days">배당 조회 기간</label>
          <select id="div-sync-days"${window.__DEMO_API__ || !autoDiv ? " disabled" : ""}>${divDayOpts.map(([v, l]) => `<option value="${v}"${v === divDays ? " selected" : ""}>${l}</option>`).join("")}</select>
          <button type="button" class="button sync-now-btn${syncingDividends ? " is-spinning" : ""}" data-sync-dividends data-sync-dividends-label="배당 가져오기"${!canSync || syncingDividends ? " disabled" : ""}>${icon("refresh")}<span>${syncingDividends ? "조회 중..." : "배당 가져오기"}</span></button>
        </div>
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
    ${connected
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
        ${b.needsPublicIp ? `<div class="ip-helper-box" id="ip-helper-box">
          <div class="ip-helper-row">
            <div class="ip-helper-meta">
              <span class="small muted">현재 내 공인 IP</span>
              <strong id="public-ip-value" class="ip-value">${window.__DEMO_API__ ? "로컬 실행 시 확인 가능" : "확인 중..."}</strong>
            </div>
            <div class="ip-helper-actions">
              <button type="button" class="button quiet" id="copy-public-ip" disabled>복사</button>
              <button type="button" class="button quiet" id="refresh-public-ip"${window.__DEMO_API__ ? " disabled" : ""}>새로고침</button>
            </div>
          </div>
          <p class="small muted">증권사 포털의 허용 IP 목록에 위 주소를 등록하세요.</p>
        </div>` : ""}
        ${b.fields.map(field).join("")}
        <div class="field"><label for="connect-environment">환경</label><select id="connect-environment" name="environment" aria-describedby="hint-environment">${envKeys.map(key => `<option value="${key}"${key === environment ? " selected" : ""}>${settings.environments[key]}</option>`).join("")}</select><p class="small muted" id="hint-environment">${html(b.environmentHint)}</p></div>
        <p class="small muted">연결 테스트: ${html(b.testSummary)}. 성공하면 키를 Windows 자격 증명 관리자에 저장하고, 실패하면 저장하지 않습니다.</p>
        <div id="connect-result" aria-live="polite"></div>
        <div class="dialog-actions"><button type="button" class="button" data-close>닫기</button><button class="button primary" id="connect-test">연결 테스트</button></div>
      </form>
    </div>`;
  editor.showModal();
  (mode === "form" ? $("#connect-form input") : $("#guide-title")).focus();
  if (b.needsPublicIp && !window.__DEMO_API__) {
    const valEl = $("#public-ip-value"), copyBtn = $("#copy-public-ip"), refBtn = $("#refresh-public-ip");
    let currentIp = "";
    const fetchIp = async () => {
      if (!valEl) return;
      valEl.textContent = "확인 중...";
      if (copyBtn) copyBtn.disabled = true;
      if (refBtn) refBtn.disabled = true;
      try {
        const res = await api("network/public-ip", { timeout: 8000 });
        currentIp = res.ip || "";
        valEl.textContent = currentIp || "확인 실패";
        if (copyBtn) copyBtn.disabled = !currentIp;
      } catch {
        currentIp = "";
        valEl.textContent = "확인 실패";
      } finally {
        if (refBtn) refBtn.disabled = false;
      }
    };
    copyBtn?.addEventListener("click", async () => {
      if (!currentIp) return;
      try {
        await navigator.clipboard.writeText(currentIp);
        copyBtn.textContent = "복사됨";
        announce(`공인 IP(${currentIp})를 복사했습니다. 증권사 포털에 붙여넣기 하세요.`);
        setTimeout(() => { if (copyBtn) copyBtn.textContent = "복사"; }, 1800);
      } catch {
        announce(`공인 IP: ${currentIp}`);
      }
    });
    refBtn?.addEventListener("click", fetchIp);
    fetchIp();
  }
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
  $("#cal-year")?.addEventListener("change", e => {
    setCalendarMonth(`${e.target.value}-${calMonth.slice(5, 7)}`);
    render();
    $("#cal-year")?.focus();
  });
  $("#cal-month")?.addEventListener("change", e => {
    setCalendarMonth(`${calMonth.slice(0, 4)}-${e.target.value}`);
    render();
    $("#cal-month")?.focus();
  });
  for (const el of $$(".cal-year-group[data-cal-year]")) {
    el.addEventListener("toggle", () => {
      if (!calOpenYears) calOpenYears = new Set();
      if (el.open) calOpenYears.add(el.dataset.calYear);
      else calOpenYears.delete(el.dataset.calYear);
    });
  }
  for (const el of $$(".cal-month-group[data-cal-ym]")) {
    el.addEventListener("toggle", () => {
      if (!calOpenMonths) calOpenMonths = new Set();
      if (el.open) calOpenMonths.add(el.dataset.calYm);
      else calOpenMonths.delete(el.dataset.calYm);
    });
  }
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
  const saveAutoSync = async () => {
    const enabled = Boolean($("#auto-sync-enabled")?.checked);
    const selectEl = $("#auto-sync-select");
    if (selectEl) selectEl.disabled = Boolean(window.__DEMO_API__) || !enabled;
    const minutes = enabled ? Number(selectEl?.value || 5) : 0;
    try {
      await api("settings/auto-sync", { method: "POST", body: JSON.stringify({ minutes }) });
      data.autoSyncMinutes = minutes;
      scheduleAutoSync();
      const modeLabelEl = $("#data-mode-label");
      if (modeLabelEl && data.dataMode === "live") {
        const t = shortTime(data.syncedAt);
        modeLabelEl.textContent = `API 동기화${t ? ` ${t}` : ""}${minutes > 0 ? ` · ${minutes}분 자동` : ""}`;
      }
      announce(minutes > 0 ? `자동 동기화를 ${minutes}분마다로 설정했습니다.` : "자동 동기화를 껐습니다. 필요할 때 '전체 동기화'를 누르세요.");
    } catch (err) {
      announce(`자동 동기화 설정 실패: ${err.message}`);
    }
  };
  $("#auto-sync-enabled")?.addEventListener("change", saveAutoSync);
  $("#auto-sync-select")?.addEventListener("change", saveAutoSync);
  const saveTradeSync = async () => {
    const enabled = Boolean($("#trade-sync-enabled")?.checked);
    const daysEl = $("#trade-sync-days");
    if (daysEl) daysEl.disabled = Boolean(window.__DEMO_API__) || !enabled;
    const days = Number(daysEl?.value || 30);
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
    const enabled = Boolean($("#div-sync-enabled")?.checked);
    const daysEl = $("#div-sync-days");
    if (daysEl) daysEl.disabled = Boolean(window.__DEMO_API__) || !enabled;
    const days = Number(daysEl?.value || 365);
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
  if (!target) {
    const tr = e.target.closest("tr[data-holding-key]");
    if (tr) {
      const [acctId, instId] = tr.dataset.holdingKey.split(":");
      openHoldingDrawer(acctId, instId);
    }
    return;
  }
  if (target.id === "toggle-all-holdings") {
    showAllHoldings = !showAllHoldings;
    render();
    $("#toggle-all-holdings")?.focus();
    return;
  }
  if (target.dataset.holdingOpen) {
    const [acctId, instId] = target.dataset.holdingOpen.split(":");
    openHoldingDrawer(acctId, instId);
    return;
  }
  if (target.dataset.jumpRoute) {
    location.hash = `#${target.dataset.jumpRoute}`;
    return;
  }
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
  if ("closeAssetDetail" in target.dataset) { toggleAssetClassDetail(null); return; }
  if ("calToday" in target.dataset) {
    setCalendarMonth(data.asOf.slice(0, 7), data.asOf);
    render();
    $("[data-cal-today]")?.focus();
    return;
  }
  if (target.dataset.calStep) {
    setCalendarMonth(shiftYearMonth(calMonth, Number(target.dataset.calStep)));
    render();
    $(`[data-cal-step="${target.dataset.calStep}"]`)?.focus();
    return;
  }
  if (target.dataset.calFilter) {
    calFilter = target.dataset.calFilter;
    render();
    $(`[data-cal-filter="${calFilter}"]`)?.focus();
    return;
  }
  if (target.dataset.calJump) {
    const dt = target.dataset.calJump;
    setCalendarMonth(dt.slice(0, 7), dt);
    render();
    const board = $(".cal-board");
    if (board && board.getBoundingClientRect().top < 72) {
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
      board.scrollIntoView({ behavior, block: "start" });
    }
    return;
  }
  if (target.dataset.calDate) {
    const dt = target.dataset.calDate;
    if (!dt.startsWith(calMonth)) {
      setCalendarMonth(dt.slice(0, 7), dt);
      render();
    } else {
      calSelectedDate = dt;
      const { filtered } = calendarEventsFiltered();
      const eventsByDate = new Map();
      for (const ev of filtered) {
        if (!eventsByDate.has(ev.date)) eventsByDate.set(ev.date, []);
        eventsByDate.get(ev.date).push(ev);
      }
      const detailBox = $("#cal-day-detail");
      if (detailBox) detailBox.innerHTML = calendarDayDetailMarkup(dt, eventsByDate);
      for (const btn of $$(".cal-cell")) {
        const match = btn.dataset.calDate === dt;
        btn.classList.toggle("is-selected", match);
        btn.setAttribute("aria-pressed", String(match));
      }
      for (const row of $$(".cal-agenda-item")) {
        row.classList.toggle("is-selected", row.dataset.calDate === dt);
      }
      for (const row of $$(".cal-upcoming-row")) {
        row.classList.toggle("is-selected", row.dataset.calJump === dt);
      }
    }
    return;
  }
  if (target.id === "retry-settings") { settingsError = ""; paintSettings(); loadSettings(); }
  if (target.dataset.cashFilter) { bankingFilter = target.dataset.cashFilter; render(); $(`[data-cash-filter="${bankingFilter}"]`)?.focus(); }
  if (target.dataset.add) {
    if (target.dataset.add === "cash-accounts") openCashEditor();
    else openEditor(target.dataset.add);
  }
  if (target.dataset.edit) {
    const [kind, id] = target.dataset.edit.split(":");
    if (kind === "cash-accounts") openCashEditor(Number(id));
    else openEditor(kind, Number(id));
  }
  if (target.dataset.delete) {
    const [kind, id] = target.dataset.delete.split(":");
    const storeKey = kind === "cash-accounts" ? "cashAccounts" : kind;
    const prevRow = structuredClone((data[storeKey] || []).find(r => r.id === Number(id)));
    const itemLabel = kind === "trades" ? "거래" : kind === "dividends" ? "배당" : "계좌 · 예적금";
    const restoreBody = prevRow ? (() => {
      if (kind === "trades") return { accountId: prevRow.accountId, instrumentId: prevRow.instrumentId, date: prevRow.date, side: prevRow.side, quantity: prevRow.quantity, price: prevRow.price, fee: prevRow.fee, fxRate: prevRow.fxRate };
      if (kind === "dividends") return { accountId: prevRow.accountId, instrumentId: prevRow.instrumentId, date: prevRow.date, gross: prevRow.gross, tax: prevRow.tax, fxRate: prevRow.fxRate };
      return { institution: prevRow.institution, name: prevRow.name, category: prevRow.category, currency: prevRow.currency, principal: prevRow.principal, rate: prevRow.rate, interestType: prevRow.interestType, taxType: prevRow.taxType, startDate: prevRow.startDate, maturityDate: prevRow.maturityDate, paymentDay: prevRow.paymentDay, memo: prevRow.memo };
    })() : null;
    confirmAction(`이 ${itemLabel}를 삭제할까요?`, "삭제하면 관련 집계가 다시 계산됩니다.", "삭제", () => api(`${kind}/${id}`, { method: "DELETE" }), restoreBody ? () => api(kind, { method: "POST", body: JSON.stringify(restoreBody) }) : null);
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

/* Cash / Savings Editor Dialog */
function openCashEditor(id) {
  const row = id ? (data.cashAccounts || []).find(r => r.id === id) : null;
  const cat = row?.category || "deposit";
  const defaultStart = row?.startDate || data.asOf;
  const defaultMaturity = row?.maturityDate || addMonthsClamped(defaultStart, 12);
  const usdRate = data.fxRates.find(f => f.currency === "USD")?.rate || 1430;
  const title = `계좌 · 예적금 ${id ? "수정" : "추가"}`;

  editor.innerHTML = `<form id="cash-form">
    <div class="dialog-head"><h2 id="dialog-title">${title}</h2><button type="button" class="button quiet" data-close aria-label="닫기" title="닫기">${icon("close")}</button></div>
    <datalist id="inst-list">
      ${["토스뱅크", "카카오뱅크", "케이뱅크", "KB국민은행", "신한은행", "우리은행", "하나은행", "NH농협은행", "IBK기업은행", "SC제일은행", "새마을금고", "신협", "한국투자증권", "키움증권", "NH 나무", "토스증권", "미래에셋증권", "삼성증권"].map(n => `<option value="${n}">`).join("")}
    </datalist>
    <div class="form-grid">
      <div class="field">
        <label for="cash-category">구분</label>
        <select id="cash-category" name="category">
          <option value="checking"${cat === "checking" ? " selected" : ""}>입출금 · 파킹통장</option>
          <option value="deposit"${cat === "deposit" ? " selected" : ""}>정기예금</option>
          <option value="installment"${cat === "installment" ? " selected" : ""}>정기적금</option>
          <option value="broker_cash"${cat === "broker_cash" ? " selected" : ""}>증권사 예수금</option>
        </select>
      </div>
      <div class="field">
        <label for="cash-currency">통화</label>
        <select id="cash-currency" name="currency">
          <option value="KRW"${(row?.currency || "KRW") === "KRW" ? " selected" : ""}>KRW (원)</option>
          <option value="USD"${row?.currency === "USD" ? " selected" : ""}>USD ($)</option>
        </select>
      </div>
      <div class="field">
        <label for="cash-institution">금융기관</label>
        <input id="cash-institution" name="institution" list="inst-list" type="text" value="${html(row?.institution || "")}" placeholder="예: 토스뱅크, 신한은행" required>
      </div>
      <div class="field">
        <label for="cash-name">계좌 · 상품명</label>
        <input id="cash-name" name="name" type="text" value="${html(row?.name || "")}" placeholder="예: 쏠편한 정기예금" required>
      </div>
      <div class="field">
        <label for="cash-principal" id="cash-principal-label">예치 원금</label>
        <input id="cash-principal" name="principal" type="number" value="${html(row?.principal ?? "")}" min="0" step="any" placeholder="금액 입력" required>
      </div>
      <div class="field">
        <label for="cash-rate">연 금리 (%)</label>
        <input id="cash-rate" name="rate" type="number" value="${html(row?.rate ?? 3.2)}" min="0" max="100" step="0.01">
      </div>
      <div class="field" id="cash-interest-wrap">
        <label for="cash-interestType">이자 방식</label>
        <select id="cash-interestType" name="interestType">
          <option value="simple"${(row?.interestType || "simple") === "simple" ? " selected" : ""}>단리</option>
          <option value="compound"${row?.interestType === "compound" ? " selected" : ""}>월복리</option>
        </select>
      </div>
      <div class="field">
        <label for="cash-taxType">과세 구분</label>
        <select id="cash-taxType" name="taxType">
          <option value="normal"${(row?.taxType || "normal") === "normal" ? " selected" : ""}>일반과세 (15.4%)</option>
          <option value="preferential"${row?.taxType === "preferential" ? " selected" : ""}>세금우대 (9.5%)</option>
          <option value="taxfree"${row?.taxType === "taxfree" ? " selected" : ""}>비과세 (0%)</option>
        </select>
      </div>
      <div class="field" id="cash-start-wrap">
        <label for="cash-startDate">가입일</label>
        <input id="cash-startDate" name="startDate" type="date" value="${html(defaultStart)}">
      </div>
      <div class="field" id="cash-maturity-wrap">
        <label for="cash-maturityDate">만기일</label>
        <input id="cash-maturityDate" name="maturityDate" type="date" value="${html(defaultMaturity)}">
        <div class="quick-terms">
          ${[6, 12, 24, 36].map(m => `<button type="button" class="button" data-quick-term="${m}">${m >= 12 ? `${m / 12}년` : `${m}개월`}</button>`).join("")}
        </div>
      </div>
      <div class="field" id="cash-payday-wrap">
        <label for="cash-paymentDay">매월 납입일 (1~31)</label>
        <input id="cash-paymentDay" name="paymentDay" type="number" min="1" max="31" value="${html(row?.paymentDay ?? Number(defaultStart.slice(8, 10)))}">
      </div>
      <div class="field full">
        <label for="cash-memo">메모 (선택)</label>
        <input id="cash-memo" name="memo" type="text" value="${html(row?.memo || "")}" maxlength="200" placeholder="만기 자동해지, 우대조건 등">
      </div>
    </div>
    <div id="cash-live-preview" class="live-preview-box"></div>
    ${row?.source === "api" ? '<p class="dialog-note small">API로 자동 동기화된 예수금입니다. 다음 동기화 시 최신 잔고로 덮어씁니다.</p>' : ""}
    <p id="form-error" class="error" role="alert"></p>
    <div class="dialog-actions"><button class="button" type="button" data-close>취소</button><button class="button primary" type="submit" id="save-record">저장</button></div>
  </form>`;

  const form = $("#cash-form");
  const catEl = $("#cash-category");
  const labelEl = $("#cash-principal-label");
  const interestWrap = $("#cash-interest-wrap");
  const startWrap = $("#cash-start-wrap");
  const maturityWrap = $("#cash-maturity-wrap");
  const paydayWrap = $("#cash-payday-wrap");
  const previewBox = $("#cash-live-preview");

  const syncCashFormUI = () => {
    const v = catEl.value;
    const isSavings = v === "deposit" || v === "installment";
    const isInstallment = v === "installment";
    labelEl.textContent = v === "installment" ? "월 납입액" : v === "deposit" ? "예치 원금" : "현재 잔액";
    interestWrap.hidden = !isSavings;
    startWrap.hidden = !isSavings;
    maturityWrap.hidden = !isSavings;
    paydayWrap.hidden = !isInstallment;
    $("#cash-startDate").required = isSavings;
    $("#cash-maturityDate").required = isSavings;

    const vals = Object.fromEntries(new FormData(form));
    const fx = vals.currency === "USD" ? usdRate : 1;
    const res = calculateSavingsPreview(vals, data.asOf, fx);
    const taxRatio = TAX_RATES[vals.taxType] ?? 0.154;
    if (!isSavings) {
      previewBox.innerHTML = `<div class="live-preview-title">예상 환산 요약</div>
        <div class="live-preview-row"><span>원화 환산 잔액</span><strong>${won(res.balanceKrw)}</strong></div>
        <div class="live-preview-row"><span>적용 연 금리</span><strong>연 ${num(Number(vals.rate) || 0, 2)}%</strong></div>
        <div class="live-preview-row"><span>연 예상 세후이자</span><strong class="profit">+${won(res.annualInterestNetKrw)}</strong></div>`;
    } else if (!vals.startDate || !vals.maturityDate || vals.maturityDate <= vals.startDate) {
      previewBox.innerHTML = `<div class="live-preview-title">만기 예상 계산</div>
        <div class="live-preview-row"><span>만기 원금 합계</span><strong>—</strong></div>
        <div class="live-preview-row"><span>세전 이자 / 세금</span><strong>—</strong></div>
        <div class="live-preview-row"><span>만기 예상 세후 수령액</span><strong class="muted">가입일 이후 만기일 선택</strong></div>`;
    } else {
      const taxKrw = res.maturityInterestGrossKrw * taxRatio;
      previewBox.innerHTML = `<div class="live-preview-title">만기 예상 계산 (${isInstallment ? `${res.totalInstallments}회 납입 기준` : "예치 기간 기준"})</div>
        <div class="live-preview-row"><span>만기 원금 합계</span><strong>${won(res.maturityPrincipalKrw)}</strong></div>
        <div class="live-preview-row"><span>세전 이자 / 세금</span><strong>+${won(res.maturityInterestGrossKrw)} / -${won(taxKrw)}</strong></div>
        <div class="live-preview-row"><span>만기 예상 세후 수령액</span><strong class="profit">${won(res.maturityTotalNetKrw)}</strong></div>`;
    }
  };

  form.addEventListener("input", syncCashFormUI);
  form.addEventListener("change", syncCashFormUI);
  form.querySelectorAll("[data-quick-term]").forEach(btn => {
    btn.addEventListener("click", () => {
      const base = $("#cash-startDate").value || data.asOf;
      if (/^\d{4}-\d{2}-\d{2}$/.test(base)) {
        $("#cash-maturityDate").value = addMonthsClamped(base, Number(btn.dataset.quickTerm));
        syncCashFormUI();
      }
    });
  });

  editor.showModal();
  syncCashFormUI();

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const button = $("#save-record");
    if (button.disabled) return;
    const values = Object.fromEntries(new FormData(form));
    for (const control of form.elements) control.disabled = true;
    editor.dataset.busy = "true"; button.textContent = "저장 중"; form.querySelector("#form-error").textContent = "";
    try {
      const beforeIds = new Set((data.cashAccounts || []).map(r => r.id));
      const prevRow = row ? structuredClone(row) : null;
      await api(`cash-accounts${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(values) });
      editor.close(); await load();
      let onUndo = null;
      if (id && prevRow) {
        onUndo = () => api(`cash-accounts/${id}`, { method: "PUT", body: JSON.stringify({ institution: prevRow.institution, name: prevRow.name, category: prevRow.category, currency: prevRow.currency, principal: prevRow.principal, rate: prevRow.rate, interestType: prevRow.interestType, taxType: prevRow.taxType, startDate: prevRow.startDate, maturityDate: prevRow.maturityDate, paymentDay: prevRow.paymentDay, memo: prevRow.memo }) });
      } else if (!id) {
        const created = (data.cashAccounts || []).find(r => !beforeIds.has(r.id));
        if (created) onUndo = () => api(`cash-accounts/${created.id}`, { method: "DELETE" });
      }
      announce("계좌 · 예적금 정보를 저장하고 집계를 갱신했습니다.", { onUndo });
    } catch (err) {
      form.querySelector("#form-error").textContent = err.message;
    } finally {
      for (const control of form.elements) control.disabled = false;
      delete editor.dataset.busy; button.textContent = "저장";
    }
  });
}

/* Record Editor Dialog */
function openEditor(kind, id, preset = null) {
  const row = id ? data[kind].find(r => r.id === id) : null;
  const presetAcctId = row?.accountId ?? (preset?.accountId ? Number(preset.accountId) : null);
  const presetInstId = row?.instrumentId ?? (preset?.instrumentId ? Number(preset.instrumentId) : null);
  const trade = kind === "trades", title = `${trade ? "거래" : "배당"} ${id ? "수정" : "추가"}`;
  const defaultInstrument = presetInstId ? instrument(presetInstId) : (row ? instrument(row.instrumentId) : data.instruments[0]);
  const defaultPrice = defaultInstrument ? (data.holdings.find(h => h.instrumentId === defaultInstrument.id)?.currentPrice || 1) : 1;
  const defaultFx = defaultInstrument?.currency === "KRW" ? 1 : (data.fxRates.find(f => f.currency === defaultInstrument?.currency)?.rate || 1);
  const field = (name, label, type = "number", value = "", extra = "") =>
    `<div class="field"><label for="edit-${name}">${label}</label><input id="edit-${name}" name="${name}" type="${type}" value="${html(row?.[name] ?? value)}" ${extra} required></div>`;
  editor.innerHTML = `<form id="edit-form">
    <div class="dialog-head"><h2 id="dialog-title">${title}</h2><button type="button" class="button quiet" data-close aria-label="닫기" title="닫기">${icon("close")}</button></div>
    <div class="form-grid">
      <div class="field full"><label for="edit-accountId">계좌</label><select id="edit-accountId" name="accountId">${data.accounts.map(a => `<option value="${a.id}"${presetAcctId === a.id ? " selected" : ""}>${html(a.broker)} · ${html(a.name)}</option>`).join("")}</select></div>
      <div class="field full"><label for="edit-instrumentId">종목</label><select id="edit-instrumentId" name="instrumentId">${data.instruments.map(i => `<option value="${i.id}"${(presetInstId ?? defaultInstrument?.id) === i.id ? " selected" : ""}>${html(i.name)} · ${i.symbol} (${i.currency})</option>`).join("")}</select></div>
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
      const beforeIds = new Set((data[kind] || []).map(r => r.id));
      const prevRow = row ? structuredClone(row) : null;
      await api(`${kind}${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body: JSON.stringify(values) });
      editor.close(); await load();
      let onUndo = null;
      if (id && prevRow) {
        onUndo = () => api(`${kind}/${id}`, { method: "PUT", body: JSON.stringify(prevRow) });
      } else if (!id) {
        const created = (data[kind] || []).find(r => !beforeIds.has(r.id));
        if (created) onUndo = () => api(`${kind}/${created.id}`, { method: "DELETE" });
      }
      announce("기록을 저장하고 집계를 갱신했습니다.", { onUndo });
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

function confirmAction(title, description, label, action, onUndo = null) {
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
      await action(); editor.close(); await load(); announce("변경 내용을 반영했습니다.", { onUndo });
    } catch (err) {
      $("#form-error").textContent = err.message;
    } finally {
      b.disabled = false; delete editor.dataset.busy; editor.querySelector("[data-close]").disabled = false;
    }
  };
}

$("#open-more-sheet")?.addEventListener("click", openMoreSheet);
$("#drawer-backdrop")?.addEventListener("click", closeHoldingDrawer);
$("#holding-drawer")?.addEventListener("click", e => {
  if (e.target.closest("#close-holding-drawer")) { closeHoldingDrawer(); return; }
  const addBtn = e.target.closest("#drawer-add-trade");
  if (addBtn) {
    const preset = { accountId: addBtn.dataset.accountId, instrumentId: addBtn.dataset.instrumentId };
    closeHoldingDrawer();
    openEditor("trades", null, preset);
  }
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("#holding-drawer")?.hidden) closeHoldingDrawer();
});

let chartWidth = innerWidth;
window.addEventListener("resize", () => {
  if (chartWidth === innerWidth) return;
  const crossedMobile = (chartWidth <= 760) !== (innerWidth <= 760);
  chartWidth = innerWidth;
  if (data && (["trend", "dividends", "bonds"].includes(route) || (crossedMobile && ["dashboard", "calendar", "banking"].includes(route)))) {
    render();
  }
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
