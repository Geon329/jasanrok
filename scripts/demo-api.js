import { positions, valuePositions, totals, parseCsv, valueCashAccounts, cashTotals } from "./calculations.js";

const STORAGE_KEY = "jasanrok-demo-ledger-v1";
const FIELD_LABELS = { accountId: "계좌", instrumentId: "종목", quantity: "수량", price: "단가", fee: "수수료", fxRate: "환율", gross: "세전 금액", tax: "세금" };
const CSV_REQUIRED = ["broker", "account", "symbol", "date", "side", "quantity", "price", "fee", "fxRate"];

let seedData = null;
let ledger = null;

function loadLedger() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && Array.isArray(saved.trades) && Array.isArray(saved.dividends)) {
      if (!Array.isArray(saved.cashAccounts)) {
        saved.cashAccounts = structuredClone(seedData.cashAccounts || []);
        saved.nextCashId = Math.max(0, ...saved.cashAccounts.map(c => c.id)) + 1;
      }
      return saved;
    }
  } catch {}
  const initialCash = structuredClone(seedData.cashAccounts || []);
  return {
    trades: structuredClone(seedData.trades),
    dividends: structuredClone(seedData.dividends),
    cashAccounts: initialCash,
    nextTradeId: Math.max(0, ...seedData.trades.map(t => t.id)) + 1,
    nextDividendId: Math.max(0, ...seedData.dividends.map(d => d.id)) + 1,
    nextCashId: Math.max(0, ...initialCash.map(c => c.id)) + 1
  };
}

function saveLedger() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger)); } catch {}
}

function computeState() {
  const { asOf, accounts, instruments, dates, fxUsd, prices } = seedData;
  const { trades, dividends } = ledger;
  const lastIdx = dates.length - 1;
  const lastPrices = new Map(instruments.map(i => [i.id, prices[String(i.id)][lastIdx]]));
  const lastFx = new Map([["USD", fxUsd[lastIdx]]]);
  const valued = valuePositions(trades, instruments, lastPrices, lastFx, dividends);
  const summary = totals(valued, dividends);

  const ordered = [...trades].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const instMap = new Map(instruments.map(i => [i.id, i]));
  const trend = [];
  let used = [], cursor = 0, held = [];
  for (let dIdx = 0; dIdx < dates.length; dIdx++) {
    const date = dates[dIdx];
    let changed = false;
    while (cursor < ordered.length && ordered[cursor].date <= date) { used.push(ordered[cursor++]); changed = true; }
    if (changed) held = positions(used);
    if (!held.length) continue;
    const costKrw = held.reduce((s, h) => s + h.costKrw, 0);
    const usd = fxUsd[dIdx];
    const valueKrw = held.reduce((s, h) => s + h.quantity * prices[String(h.instrumentId)][dIdx] * (instMap.get(h.instrumentId).currency === "KRW" ? 1 : usd), 0);
    trend.push({ date, costKrw, valueKrw, returnPct: costKrw ? (valueKrw / costKrw - 1) * 100 : 0 });
  }

  const holdings = valued.filter(h => h.quantity > 0);
  const bonds = holdings.filter(h => instMap.get(h.instrumentId).assetClass === "채권").map(h => {
    const i = instMap.get(h.instrumentId), schedule = [];
    let date = new Date(`${i.maturityDate}T00:00:00Z`);
    while (date.toISOString().slice(0, 10) > asOf) {
      const d = date.toISOString().slice(0, 10);
      schedule.unshift({
        date: d,
        interestKrw: h.quantity * i.faceValue * i.couponRate / 100 * i.couponMonths / 12 * h.fxRate,
        principalKrw: d === i.maturityDate ? h.quantity * i.faceValue * h.fxRate : 0
      });
      date.setUTCMonth(date.getUTCMonth() - i.couponMonths);
    }
    return { ...h, faceValue: i.faceValue, couponRate: i.couponRate, maturityDate: i.maturityDate, nextCouponDate: schedule[0]?.date, schedule };
  });

  const cashAccounts = ledger.cashAccounts || [];
  const cashHoldings = valueCashAccounts(cashAccounts, asOf, lastFx);
  const banking = cashTotals(cashHoldings, summary.valueKrw);

  return {
    asOf, dataMode: "fake", syncedAt: null, autoSyncMinutes: 0, autoTradeSync: false, tradeSyncDays: 30, tradeSyncedAt: null, autoDividendSync: false, dividendSyncDays: 365, dividendSyncedAt: null, connectedBrokers: 0, accounts, instruments, trades, dividends, holdings, summary, trend, bonds, apiExecutions: [], cashAccounts, cashHoldings, banking,
    fxRates: [{ currency: "USD", date: asOf, rate: fxUsd[lastIdx] }]
  };
}

function isValidIsoDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s && s >= "2000-01-01" && s <= "2099-12-31";
}

function validateCashRecord(raw) {
  if (!raw || typeof raw !== "object") throw new Error("입력값을 확인하세요.");
  const institution = String(raw.institution ?? "").trim();
  const name = String(raw.name ?? "").trim();
  if (!institution || institution.length > 60) throw new Error("금융기관 이름을 입력하세요 (최대 60자).");
  if (!name || name.length > 80) throw new Error("계좌 또는 상품명을 입력하세요 (최대 80자).");
  const category = String(raw.category ?? "");
  if (!["checking", "deposit", "installment", "broker_cash"].includes(category)) throw new Error("계좌 구분을 선택하세요.");
  const currency = String(raw.currency || "KRW");
  if (!["KRW", "USD"].includes(currency)) throw new Error("통화는 KRW 또는 USD를 선택하세요.");
  if (raw.principal === "" || raw.principal === null || raw.principal === undefined || !Number.isFinite(Number(raw.principal))) {
    throw new Error("금액: 숫자를 입력하세요.");
  }
  const principal = Number(raw.principal);
  if (["deposit", "installment"].includes(category)) {
    if (principal <= 0 || principal > 1e14) throw new Error("예·적금 원금(또는 월 납입액)은 0보다 커야 합니다.");
  } else if (principal < 0 || principal > 1e14) {
    throw new Error("잔액은 0 이상이어야 합니다.");
  }
  const rate = raw.rate === "" || raw.rate === null || raw.rate === undefined ? 0 : Number(raw.rate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error("연 금리는 0 ~ 100 사이 숫자로 입력하세요.");
  const interestType = raw.interestType || "simple";
  if (!["simple", "compound"].includes(interestType)) throw new Error("이자 방식을 선택하세요.");
  const taxType = raw.taxType || "normal";
  if (!["normal", "preferential", "taxfree"].includes(taxType)) throw new Error("과세 구분을 선택하세요.");
  let startDate = null, maturityDate = null, paymentDay = null;
  if (category === "deposit" || category === "installment") {
    startDate = String(raw.startDate ?? "").trim();
    maturityDate = String(raw.maturityDate ?? "").trim();
    if (!isValidIsoDate(startDate)) throw new Error("가입일은 유효한 날짜(YYYY-MM-DD)여야 합니다.");
    if (!isValidIsoDate(maturityDate) || maturityDate <= startDate) throw new Error("만기일은 가입일 이후의 유효한 날짜여야 합니다.");
    if (category === "installment") {
      const pRaw = raw.paymentDay === "" || raw.paymentDay === null || raw.paymentDay === undefined ? Number(startDate.slice(8, 10)) : Number(raw.paymentDay);
      if (!Number.isInteger(pRaw) || pRaw < 1 || pRaw > 31) throw new Error("매월 납입일은 1 ~ 31 사이 정수여야 합니다.");
      paymentDay = pRaw;
    }
  }
  const memo = String(raw.memo ?? "").trim().slice(0, 200);
  return { institution, name, category, currency, principal, rate, interestType, taxType, startDate, maturityDate, paymentDay, memo };
}

function validateRecord(kind, raw) {
  if (kind === "cash-accounts") return validateCashRecord(raw);
  const { start, asOf, accounts, instruments } = seedData;
  const fields = kind === "trades" ? ["accountId", "instrumentId", "date", "side", "quantity", "price", "fee", "fxRate"] : ["accountId", "instrumentId", "date", "gross", "tax", "fxRate"];
  const r = Object.fromEntries(fields.map(k => [k, raw[k]]));
  for (const k of fields.filter(k => !["date", "side"].includes(k))) {
    if (r[k] === "" || r[k] === null || r[k] === undefined || !Number.isFinite(Number(r[k]))) throw new Error(`${FIELD_LABELS[k] || k}: 숫자를 입력하세요.`);
    r[k] = Number(r[k]);
  }
  if (!Number.isInteger(r.accountId) || !accounts.some(a => a.id === r.accountId)) throw new Error("계좌를 선택하세요.");
  const inst = instruments.find(i => i.id === r.instrumentId);
  if (!inst) throw new Error("종목을 선택하세요.");
  if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !Number.isFinite(Date.parse(r.date)) || new Date(r.date).toISOString().slice(0, 10) !== r.date || r.date < start || r.date > asOf) {
    throw new Error(`날짜는 ${start} ~ ${asOf}의 유효한 날짜여야 합니다.`);
  }
  if (r.fxRate <= 0 || r.fxRate > 1000000 || (inst.currency === "KRW" && r.fxRate !== 1)) throw new Error("원화 환율은 1, 외화 환율은 0보다 큰 값이어야 합니다.");
  if (kind === "trades") {
    if (!["buy", "sell"].includes(r.side) || r.quantity <= 0 || r.price <= 0 || r.fee < 0 || r.fee > r.quantity * r.price || r.quantity * r.price * r.fxRate > 1e14) {
      throw new Error("구분·수량·단가·수수료를 확인하세요. 수수료는 거래금액 이하여야 합니다.");
    }
  } else if (r.gross <= 0 || r.tax < 0 || r.tax > r.gross || r.gross * r.fxRate > 1e14) {
    throw new Error("세전 금액은 0보다 커야 하고 세금은 세전 금액 이하여야 합니다.");
  }
  return r;
}

function previewCsv(csv) {
  if (typeof csv !== "string" || csv.length > 1000000) throw new Error("1MB 이하 CSV 파일을 선택하세요.");
  const parsed = parseCsv(csv);
  if (parsed.length > 1000) throw new Error("한 번에 1,000행까지 가져올 수 있습니다.");
  const missing = CSV_REQUIRED.filter(col => !(col in parsed[0]));
  if (missing.length) throw new Error(`필수 CSV 열이 없습니다: ${missing.join(", ")}`);
  const rows = [], errors = [], existing = ledger.trades;
  const keys = ["accountId", "instrumentId", "date", "side", "quantity", "price", "fee", "fxRate"];
  const signature = t => JSON.stringify(keys.map(k => t[k]));
  const seen = new Set(existing.map(signature));
  let duplicates = 0;
  for (let index = 0; index < parsed.length; index++) {
    const r = parsed[index];
    try {
      const account = seedData.accounts.find(a => a.broker === r.broker && a.name === r.account);
      if (!account) throw new Error(`등록되지 않은 증권사·계좌입니다 (${r.broker || "비어 있음"} / ${r.account || "비어 있음"}).`);
      const inst = seedData.instruments.find(i => i.symbol === r.symbol);
      if (!inst) {
        const zeroHint = /^\d{1,5}$/.test(r.symbol || "") ? " Excel 저장 시 앞자리 0이 사라졌는지 확인하세요." : "";
        throw new Error(`등록되지 않은 종목코드입니다 (${r.symbol || "비어 있음"}).${zeroHint}`);
      }
      const row = validateRecord("trades", { ...r, accountId: account.id, instrumentId: inst.id });
      const key = signature(row);
      if (seen.has(key)) duplicates++; else { rows.push(row); seen.add(key); }
    } catch (e) { errors.push(`${index + 2}행: ${e.message}`); }
  }
  if (!errors.length) {
    try { positions([...existing, ...rows.map((r, n) => ({ ...r, id: 1e9 + n }))]); }
    catch (e) { errors.push(e.message); }
  }
  return { rows, errors, duplicates };
}

async function demoApi(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : null;

  if (path === "state" && method === "GET") return computeState();
  if (path === "settings" && method === "GET") {
    return {
      brokers: seedData.brokers.map(b => ({ ...b, connection: { status: "none" } })),
      environments: seedData.environments
    };
  }
  if (path === "network/public-ip") {
    throw new Error("GitHub Pages 정적 데모에서는 로컬 PC 공인 IP를 조회하지 않습니다.");
  }
  if (path.startsWith("settings/")) {
    throw new Error("GitHub Pages 정적 데모에서는 실제 증권사 API 호출이 비활성화되어 있습니다. 로컬 PC에서 `bun run start`로 실행해 테스트하세요.");
  }
  if (path === "reset" && method === "POST") {
    if (body?.confirm !== "RESET_FAKE_DATA") throw new Error("초기화 확인이 필요합니다.");
    localStorage.removeItem(STORAGE_KEY);
    ledger = loadLedger();
    return { ok: true };
  }
  if (path === "import/preview" && method === "POST") return previewCsv(body?.csv);
  if (path === "import" && method === "POST") {
    const preview = previewCsv(body?.csv);
    if (preview.errors.length) throw new Error(preview.errors.join("\n"));
    if (!preview.rows.length) throw new Error("가져올 새 거래가 없습니다.");
    const nextTrades = [...ledger.trades];
    let nextId = ledger.nextTradeId;
    for (const row of [...preview.rows].sort((a, b) => a.date.localeCompare(b.date))) {
      nextTrades.push({ id: nextId++, ...row });
    }
    positions(nextTrades);
    ledger.trades = nextTrades;
    ledger.nextTradeId = nextId;
    saveLedger();
    return { ok: true, imported: preview.rows.length, duplicates: preview.duplicates };
  }

  const match = path.match(/^(trades|dividends|cash-accounts)(?:\/(\d+))?$/);
  if (match) {
    const kind = match[1];
    const storeKey = kind === "cash-accounts" ? "cashAccounts" : kind;
    const idKey = kind === "trades" ? "nextTradeId" : kind === "dividends" ? "nextDividendId" : "nextCashId";
    const id = match[2] ? Number(match[2]) : null;
    const list = [...(ledger[storeKey] || [])];
    if (method === "DELETE") {
      const idx = list.findIndex(item => item.id === id);
      if (idx < 0) throw new Error("항목을 찾을 수 없습니다. 다시 불러오세요.");
      list.splice(idx, 1);
      if (kind === "trades") positions(list);
      ledger[storeKey] = list;
      saveLedger();
      return { ok: true };
    }
    const row = validateRecord(kind, body);
    if (kind === "cash-accounts") {
      row.source = "manual";
      row.externalKey = null;
    }
    if (method === "POST") {
      list.push({ id: ledger[idKey], ...row });
      if (kind === "trades") positions(list);
      ledger[storeKey] = list;
      ledger[idKey] += 1;
      saveLedger();
      return { ok: true };
    }
    if (method === "PUT") {
      const idx = list.findIndex(item => item.id === id);
      if (idx < 0) throw new Error("항목을 찾을 수 없습니다. 다시 불러오세요.");
      list[idx] = { id, ...row };
      if (kind === "trades") positions(list);
      ledger[storeKey] = list;
      saveLedger();
      return { ok: true };
    }
  }
  throw new Error("지원하지 않는 요청입니다.");
}

window.__DEMO_READY__ = (async () => {
  const res = await fetch("./demo-seed.json");
  if (!res.ok) throw new Error("데모 데이터를 불러오지 못했습니다.");
  seedData = await res.json();
  ledger = loadLedger();
  window.__DEMO_API__ = demoApi;
})();
