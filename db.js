import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { positions, valuePositions, totals, parseCsv, valueCashAccounts, cashTotals } from "./calculations.js";

export const AS_OF = "2026-12-07";
export const START = "2020-12-01";
export function openDb(path = `${import.meta.dir}/data/assets.sqlite`) {
  if (path !== ":memory:") mkdirSync(`${import.meta.dir}/data`, { recursive: true });
  const db = new Database(path, { strict: true });
  db.run(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY, broker TEXT NOT NULL, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS instruments(id INTEGER PRIMARY KEY, symbol TEXT UNIQUE NOT NULL, name TEXT NOT NULL, assetClass TEXT NOT NULL, currency TEXT NOT NULL, faceValue REAL, couponRate REAL, maturityDate TEXT, couponMonths INTEGER);
    CREATE TABLE IF NOT EXISTS trades(id INTEGER PRIMARY KEY AUTOINCREMENT, accountId INTEGER NOT NULL REFERENCES accounts(id), instrumentId INTEGER NOT NULL REFERENCES instruments(id), date TEXT NOT NULL, side TEXT NOT NULL CHECK(side IN ('buy','sell')), quantity REAL NOT NULL CHECK(quantity>0), price REAL NOT NULL CHECK(price>0), fee REAL NOT NULL CHECK(fee>=0), fxRate REAL NOT NULL CHECK(fxRate>0));
    CREATE TABLE IF NOT EXISTS dividends(id INTEGER PRIMARY KEY AUTOINCREMENT, accountId INTEGER NOT NULL REFERENCES accounts(id), instrumentId INTEGER NOT NULL REFERENCES instruments(id), date TEXT NOT NULL, gross REAL NOT NULL CHECK(gross>0), tax REAL NOT NULL CHECK(tax>=0 AND tax<=gross), fxRate REAL NOT NULL CHECK(fxRate>0));
    CREATE TABLE IF NOT EXISTS daily_prices(instrumentId INTEGER NOT NULL REFERENCES instruments(id), date TEXT NOT NULL, close REAL NOT NULL CHECK(close>0), PRIMARY KEY(instrumentId,date));
    CREATE TABLE IF NOT EXISTS fx_rates(currency TEXT NOT NULL, date TEXT NOT NULL, rate REAL NOT NULL CHECK(rate>0), PRIMARY KEY(currency,date));
    CREATE INDEX IF NOT EXISTS trades_date ON trades(date,id);
    CREATE INDEX IF NOT EXISTS dividends_date ON dividends(date,id);
    CREATE TABLE IF NOT EXISTS broker_connections(broker TEXT PRIMARY KEY CHECK(broker IN ('kis','kiwoom','nh','toss','ls','meritz','kb')), environment TEXT NOT NULL CHECK(environment IN ('real','mock')), accountMasked TEXT, status TEXT NOT NULL CHECK(status IN ('connected','error')), checkedAt TEXT NOT NULL, message TEXT);
    CREATE TABLE IF NOT EXISTS app_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS api_executions(id INTEGER PRIMARY KEY AUTOINCREMENT, broker TEXT NOT NULL, brokerName TEXT NOT NULL, accountName TEXT NOT NULL, externalId TEXT NOT NULL, date TEXT NOT NULL, side TEXT NOT NULL CHECK(side IN ('buy','sell')), symbol TEXT NOT NULL, name TEXT NOT NULL, quantity REAL NOT NULL CHECK(quantity>0), price REAL NOT NULL CHECK(price>0), fee REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'KRW', fxRate REAL NOT NULL DEFAULT 1, syncedAt TEXT NOT NULL, UNIQUE(broker, externalId));
    CREATE INDEX IF NOT EXISTS api_executions_date ON api_executions(date DESC, id DESC);
    CREATE TABLE IF NOT EXISTS api_dividend_keys(broker TEXT NOT NULL, externalId TEXT NOT NULL, dividendId INTEGER NOT NULL REFERENCES dividends(id) ON DELETE CASCADE, PRIMARY KEY(broker, externalId));
    CREATE TABLE IF NOT EXISTS cash_accounts(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      institution TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('checking','deposit','installment','broker_cash')),
      currency TEXT NOT NULL DEFAULT 'KRW' CHECK(currency IN ('KRW','USD')),
      principal REAL NOT NULL CHECK(principal>=0),
      rate REAL NOT NULL DEFAULT 0 CHECK(rate>=0 AND rate<=100),
      interestType TEXT NOT NULL DEFAULT 'simple' CHECK(interestType IN ('simple','compound')),
      taxType TEXT NOT NULL DEFAULT 'normal' CHECK(taxType IN ('normal','preferential','taxfree')),
      startDate TEXT,
      maturityDate TEXT,
      paymentDay INTEGER CHECK(paymentDay IS NULL OR (paymentDay>=1 AND paymentDay<=31)),
      source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('seed','manual','api')),
      externalKey TEXT UNIQUE,
      memo TEXT NOT NULL DEFAULT ''
    );`);
  const bcSchema = db.query("SELECT sql FROM sqlite_master WHERE type='table' AND name='broker_connections'").get()?.sql || "";
  if (bcSchema && !bcSchema.includes("'kb'")) {
    db.transaction(() => {
      db.run(`CREATE TABLE broker_connections_v3(broker TEXT PRIMARY KEY CHECK(broker IN ('kis','kiwoom','nh','toss','ls','meritz','kb')), environment TEXT NOT NULL CHECK(environment IN ('real','mock')), accountMasked TEXT, status TEXT NOT NULL CHECK(status IN ('connected','error')), checkedAt TEXT NOT NULL, message TEXT);
        INSERT INTO broker_connections_v3 SELECT broker, environment, accountMasked, status, checkedAt, message FROM broker_connections;
        DROP TABLE broker_connections;
        ALTER TABLE broker_connections_v3 RENAME TO broker_connections;`);
    })();
  }
  if (!db.query("SELECT id FROM accounts LIMIT 1").get()) seed(db);
  else if (!db.query("SELECT id FROM cash_accounts LIMIT 1").get() && getMeta(db).dataMode === "fake") seedCashAccounts(db);
  return db;
}

function getMeta(db) {
  const rows = db.query("SELECT key, value FROM app_meta").all();
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
  const parsedMin = Number(map.autoSyncMinutes);
  const parsedDays = Number(map.tradeSyncDays);
  const parsedDivDays = Number(map.dividendSyncDays);
  return {
    dataMode: map.dataMode || "fake",
    asOf: map.asOf || AS_OF,
    syncedAt: map.syncedAt || null,
    autoSyncMinutes: Number.isFinite(parsedMin) && [0, 1, 5, 15, 30].includes(parsedMin) ? parsedMin : 5,
    autoTradeSync: map.autoTradeSync === undefined ? true : map.autoTradeSync === "1",
    tradeSyncDays: Number.isFinite(parsedDays) && [7, 30, 90].includes(parsedDays) ? parsedDays : 30,
    tradeSyncedAt: map.tradeSyncedAt || null,
    autoDividendSync: map.autoDividendSync === undefined ? true : map.autoDividendSync === "1",
    dividendSyncDays: Number.isFinite(parsedDivDays) && [90, 180, 365].includes(parsedDivDays) ? parsedDivDays : 365,
    dividendSyncedAt: map.dividendSyncedAt || null
  };
}

export function setAutoSyncMinutes(db, minutes) {
  const n = Number(minutes);
  if (![0, 1, 5, 15, 30].includes(n)) throw new Error("자동 동기화 주기는 0, 1, 5, 15, 30분 중 선택하세요.");
  setMeta(db, { autoSyncMinutes: String(n) });
  return { autoSyncMinutes: n };
}

export function setTradeSyncConfig(db, { enabled, days }) {
  const updates = {};
  if (enabled !== undefined) updates.autoTradeSync = enabled ? "1" : "0";
  if (days !== undefined) {
    const d = Number(days);
    if (![7, 30, 90].includes(d)) throw new Error("체결내역 조회 기간은 7, 30, 90일 중 선택하세요.");
    updates.tradeSyncDays = String(d);
  }
  if (Object.keys(updates).length) setMeta(db, updates);
  const meta = getMeta(db);
  return { autoTradeSync: meta.autoTradeSync, tradeSyncDays: meta.tradeSyncDays };
}

export function setDividendSyncConfig(db, { enabled, days }) {
  const updates = {};
  if (enabled !== undefined) updates.autoDividendSync = enabled ? "1" : "0";
  if (days !== undefined) {
    const d = Number(days);
    if (![90, 180, 365].includes(d)) throw new Error("배당 조회 기간은 90, 180, 365일 중 선택하세요.");
    updates.dividendSyncDays = String(d);
  }
  if (Object.keys(updates).length) setMeta(db, updates);
  const meta = getMeta(db);
  return { autoDividendSync: meta.autoDividendSync, dividendSyncDays: meta.dividendSyncDays };
}

function setMeta(db, entries) {
  const stmt = db.query("INSERT INTO app_meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  for (const [k, v] of Object.entries(entries)) stmt.run(k, String(v));
}

function guessAssetClass(name, currency) {
  const isEtf = /KODEX|TIGER|KBSTAR|ACE|SOL|ARIRANG|HANARO|RISE|PLUS|ETF|VOO|SCHD|QQQ|SPY|VTI/i.test(name || "");
  if (currency !== "KRW") return isEtf ? "해외ETF" : "해외주식";
  return isEtf ? "국내ETF" : "국내주식";
}

function seedCashAccounts(db) {
  const cashInsert = db.query(`INSERT INTO cash_accounts(institution, name, category, currency, principal, rate, interestType, taxType, startDate, maturityDate, paymentDay, source, externalKey, memo)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', NULL, ?)`);
  const seeds = [
    ["토스뱅크", "토스뱅크 통장 (파킹)", "checking", "KRW", 8500000, 2.0, "simple", "normal", null, null, null, "비상금 및 생활비 파킹"],
    ["KB국민은행", "KB마이핏 입출금통장", "checking", "KRW", 3200000, 0.1, "simple", "normal", null, null, null, "급여 및 자동이체 계좌"],
    ["신한은행", "쏠편한 정기예금", "deposit", "KRW", 30000000, 3.45, "simple", "normal", "2026-03-15", "2027-03-15", null, "1년 만기 목돈 예치"],
    ["카카오뱅크", "자유적금 (월 자동이체)", "installment", "KRW", 1000000, 3.8, "simple", "normal", "2026-04-10", "2027-04-10", 10, "매월 10일 자동이체"],
    ["NH농협은행", "NH청년도약 적금", "installment", "KRW", 700000, 4.5, "simple", "taxfree", "2025-07-01", "2027-07-01", 1, "비과세 우대 적금"],
    ["한국투자증권", "해외주식 외화예수금", "broker_cash", "USD", 1200, 0, "simple", "normal", null, null, null, "미국주식 매수 대기자금"]
  ];
  for (const row of seeds) cashInsert.run(...row);
}

export function seed(db) {
  db.transaction(() => {
    for (const table of ["api_dividend_keys", "trades", "dividends", "daily_prices", "fx_rates", "instruments", "accounts", "api_executions", "cash_accounts"]) db.run(`DELETE FROM ${table}`);
    db.run("DELETE FROM sqlite_sequence WHERE name IN ('trades','dividends','api_executions','cash_accounts')");
    db.run("DELETE FROM app_meta");
    setMeta(db, { dataMode: "fake", asOf: AS_OF, syncedAt: "" });
    const accounts = [[1,"키움증권","종합 위탁"],[2,"한국투자증권","중개형 ISA"],[3,"NH 나무","연금저축"],[4,"한국투자증권","해외주식"]];
    for (const a of accounts) db.query("INSERT INTO accounts VALUES(?,?,?)").run(...a);
    const instruments = [
      [1,"069500","KODEX 200","국내ETF","KRW",null,null,null,null],
      [2,"458730","TIGER 미국배당다우존스","국내ETF","KRW",null,null,null,null],
      [3,"VOO","Vanguard S&P 500","해외ETF","USD",null,null,null,null],
      [4,"SCHD","Schwab US Dividend Equity","해외ETF","USD",null,null,null,null],
      [5,"005930","삼성전자","국내주식","KRW",null,null,null,null],
      [6,"000660","SK하이닉스","국내주식","KRW",null,null,null,null],
      [7,"AAPL","Apple","해외주식","USD",null,null,null,null],
      [8,"MSFT","Microsoft","해외주식","USD",null,null,null,null],
      [9,"KR103502","국고채 03250-2806","채권","KRW",10000,3.25,"2028-06-10",6],
      [10,"US91282C","미국 국채 4.25% 2028","채권","USD",1000,4.25,"2028-11-15",6]
    ];
    for (const i of instruments) db.query("INSERT INTO instruments VALUES(?,?,?,?,?,?,?,?,?)").run(...i);
    const finalPrices = [37650,13780,584.3,28.45,61800,176400,237.49,426.31,10080,1012.5];
    const days = Math.round((Date.parse(AS_OF)-Date.parse(START))/86400000);
    const priceInsert = db.query("INSERT INTO daily_prices VALUES(?,?,?)");
    const fxInsert = db.query("INSERT INTO fx_rates VALUES(?,?,?)");
    for (let day = 0; day <= days; day++) {
      const date = new Date(Date.parse(START)+day*86400000).toISOString().slice(0,10);
      const progress = day/days;
      fxInsert.run("USD",date, Math.round((1180+250*progress+35*Math.sin(day/79)-35*Math.sin(days/79))*100)/100);
      for (let n=0;n<instruments.length;n++) {
        const factor = n>=8 ? 0.99+0.01*progress+0.009*(Math.sin(day/80+n)-Math.sin(days/80+n)) : 0.62+0.38*progress+0.065*(Math.sin(day/51+n)-Math.sin(days/51+n))*progress;
        priceInsert.run(n+1,date,Math.round(finalPrices[n]*factor*100)/100);
      }
    }
    const tradeInsert = db.query("INSERT INTO trades(accountId,instrumentId,date,side,quantity,price,fee,fxRate) VALUES(?,?,?,?,?,?,?,?)");
    const allocations = [[1,1,500],[2,2,1100],[4,3,85],[4,4,360],[1,5,180],[1,6,60],[4,7,45],[4,8,35],[3,9,2400],[4,10,15]];
    for (let n=0;n<allocations.length;n++) {
      const [account,instrument,quantity] = allocations[n];
      for (const [date,portion,discount] of [["2021-01-15",0.4,1],["2024-05-20",0.35,1.03],["2026-08-12",0.25,n===4?1.3:0.99]]) {
        const price = db.query("SELECT close FROM daily_prices WHERE instrumentId=? AND date=?").get(instrument,date).close*discount;
        const fx = instruments[n][4]==="KRW"?1:db.query("SELECT rate FROM fx_rates WHERE date=? AND currency='USD'").get(date).rate;
        const entryPrice=n===4?({"2021-01-15":73500,"2024-05-20":78000,"2026-08-12":66700}[date]):Math.round(price*100)/100;
        tradeInsert.run(account,instrument,date,"buy",quantity*portion,entryPrice,0,fx);
      }
    }
    tradeInsert.run(1,5,"2026-10-14","sell",20,62000,186,1);
    tradeInsert.run(4,7,"2026-10-20","sell",5,229.5,1.15,1410);
    const dividendInsert = db.query("INSERT INTO dividends(accountId,instrumentId,date,gross,tax,fxRate) VALUES(?,?,?,?,?,?)");
    for(let year=2024;year<=2026;year++) for(let month=1;month<=12;month++) {
      const date = `${year}-${String(month).padStart(2,"0")}-20`;
      if(date>AS_OF) continue;
      const usd = db.query("SELECT rate FROM fx_rates WHERE date=? AND currency='USD'").get(date).rate;
      dividendInsert.run(2,2,date,23000+(year-2024)*4200+month*120,Math.round((23000+(year-2024)*4200+month*120)*0.154),1);
      if(month%3===0) {
        dividendInsert.run(4,4,date,85+month*2,Math.round((85+month*2)*15)/100,usd);
        dividendInsert.run(1,5,date,52000,8008,1);
        dividendInsert.run(4,3,date,113+month,Math.round((113+month)*15)/100,usd);
      }
    }
    seedCashAccounts(db);
  })();
}

function all(db, table) { return db.query(`SELECT * FROM ${table}`).all(); }
export function state(db) {
  const meta = getMeta(db);
  const asOf = meta.asOf;
  const accounts=all(db,"accounts"), instruments=all(db,"instruments"), trades=all(db,"trades"), dividends=all(db,"dividends");
  const prices=all(db,"daily_prices"), fxRates=all(db,"fx_rates");
  const lastPrices = new Map(prices.filter(p=>p.date===asOf).map(p=>[p.instrumentId,p.close]));
  const lastFx = new Map(fxRates.filter(f=>f.date===asOf).map(f=>[f.currency,f.rate]));
  const valued=valuePositions(trades,instruments,lastPrices,lastFx,dividends);
  const summary=totals(valued,dividends);
  const priceByDate = new Map(), fxByDate = new Map();
  for(const p of prices) { if(!priceByDate.has(p.date)) priceByDate.set(p.date,new Map()); priceByDate.get(p.date).set(p.instrumentId,p.close); }
  for(const f of fxRates) { if(!fxByDate.has(f.date)) fxByDate.set(f.date,new Map()); fxByDate.get(f.date).set(f.currency,f.rate); }
  const trend=[];
  const ordered=[...trades].sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id);
  let used=[], cursor=0, held=[];
  for(const date of [...priceByDate.keys()].sort()) {
    let changed=false;
    while(cursor<ordered.length&&ordered[cursor].date<=date) {used.push(ordered[cursor++]);changed=true;}
    if(changed) held=positions(used);
    if(!held.length) continue;
    const dayPrices = priceByDate.get(date);
    const dayFx = fxByDate.get(date);
    const costKrw=held.reduce((s,h)=>s+h.costKrw,0);
    const valueKrw=held.reduce((s,h)=>{
      const inst = instruments.find(i=>i.id===h.instrumentId);
      const px = dayPrices.get(h.instrumentId) ?? lastPrices.get(h.instrumentId) ?? 0;
      const fx = inst.currency==="KRW" ? 1 : (dayFx?.get(inst.currency) ?? lastFx.get(inst.currency) ?? 1);
      return s + h.quantity * px * fx;
    },0);
    trend.push({date,costKrw,valueKrw,returnPct:costKrw?(valueKrw/costKrw-1)*100:0});
  }
  const holdings=valued.filter(h=>h.quantity>0);
  const bonds=holdings.filter(h=>instruments.find(i=>i.id===h.instrumentId).assetClass==="채권").map(h=>{
    const i=instruments.find(i=>i.id===h.instrumentId), schedule=[];
    let date=new Date(`${i.maturityDate}T00:00:00Z`);
    while(date.toISOString().slice(0,10)>asOf) {
      const d=date.toISOString().slice(0,10);
      schedule.unshift({date:d,interestKrw:h.quantity*i.faceValue*i.couponRate/100*i.couponMonths/12*h.fxRate,principalKrw:d===i.maturityDate?h.quantity*i.faceValue*h.fxRate:0});
      date.setUTCMonth(date.getUTCMonth()-i.couponMonths);
    }
    return {...h,faceValue:i.faceValue,couponRate:i.couponRate,maturityDate:i.maturityDate,nextCouponDate:schedule[0]?.date,schedule};
  });
  const latestFxRows = fxRates.filter(f=>f.date===asOf);
  const connectedBrokers = db.query("SELECT count(*) n FROM broker_connections").get()?.n || 0;
  const apiExecutions = db.query("SELECT * FROM api_executions ORDER BY date DESC, id DESC LIMIT 500").all();
  const cashAccounts = all(db, "cash_accounts");
  const cashHoldings = valueCashAccounts(cashAccounts, asOf, lastFx);
  const banking = cashTotals(cashHoldings, summary.valueKrw);
  return {asOf,dataMode:meta.dataMode,syncedAt:meta.syncedAt,autoSyncMinutes:meta.autoSyncMinutes,autoTradeSync:meta.autoTradeSync,tradeSyncDays:meta.tradeSyncDays,tradeSyncedAt:meta.tradeSyncedAt,autoDividendSync:meta.autoDividendSync,dividendSyncDays:meta.dividendSyncDays,dividendSyncedAt:meta.dividendSyncedAt,connectedBrokers,accounts,instruments,trades,dividends,holdings,summary,trend,bonds,apiExecutions,cashAccounts,cashHoldings,banking,fxRates:latestFxRows.length?latestFxRows:[{currency:"USD",date:asOf,rate:1430}]};
}

const FIELD_LABELS = { accountId: "계좌", instrumentId: "종목", quantity: "수량", price: "단가", fee: "수수료", fxRate: "환율", gross: "세전 금액", tax: "세금" };
const CSV_REQUIRED = ["broker", "account", "symbol", "date", "side", "quantity", "price", "fee", "fxRate"];

function isValidIsoDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s && s >= "2000-01-01" && s <= "2099-12-31";
}

export function validateCashAccount(raw) {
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

  const rateRaw = raw.rate === "" || raw.rate === null || raw.rate === undefined ? 0 : Number(raw.rate);
  if (!Number.isFinite(rateRaw) || rateRaw < 0 || rateRaw > 100) throw new Error("연 금리는 0 ~ 100 사이 숫자로 입력하세요.");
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
  return { institution, name, category, currency, principal, rate: rateRaw, interestType, taxType, startDate, maturityDate, paymentDay, memo };
}

export function validate(db, kind, raw) {
  if (kind === "cash-accounts") return validateCashAccount(raw);
  const fields=kind==="trades"?["accountId","instrumentId","date","side","quantity","price","fee","fxRate"]:["accountId","instrumentId","date","gross","tax","fxRate"];
  const r=Object.fromEntries(fields.map(k=>[k,raw[k]]));
  for(const k of fields.filter(k=>!["date","side"].includes(k))) {
    if(r[k]===""||r[k]===null||r[k]===undefined||!Number.isFinite(Number(r[k]))) throw new Error(`${FIELD_LABELS[k]||k}: 숫자를 입력하세요.`);
    r[k]=Number(r[k]);
  }
  if(!Number.isInteger(r.accountId)||!db.query("SELECT id FROM accounts WHERE id=?").get(r.accountId)) throw new Error("계좌를 선택하세요.");
  const instrument=db.query("SELECT * FROM instruments WHERE id=?").get(r.instrumentId);
  if(!instrument) throw new Error("종목을 선택하세요.");
  const maxDate = getMeta(db).asOf;
  if(typeof r.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||r.date<START||r.date>maxDate) throw new Error(`날짜는 ${START} ~ ${maxDate}의 유효한 날짜여야 합니다.`);
  if(r.fxRate<=0||r.fxRate>1000000||(instrument.currency==="KRW"&&r.fxRate!==1)) throw new Error("원화 환율은 1, 외화 환율은 0보다 큰 값이어야 합니다.");
  if(kind==="trades") {
    if(!["buy","sell"].includes(r.side)||r.quantity<=0||r.price<=0||r.fee<0||r.fee>r.quantity*r.price||r.quantity*r.price*r.fxRate>1e14) throw new Error("구분·수량·단가·수수료를 확인하세요. 수수료는 거래금액 이하여야 합니다.");
  } else if(r.gross<=0||r.tax<0||r.tax>r.gross||r.gross*r.fxRate>1e14) throw new Error("세전 금액은 0보다 커야 하고 세금은 세전 금액 이하여야 합니다.");
  return r;
}

export function mutate(db, kind, method, id, raw) {
  const table = kind === "cash-accounts" ? "cash_accounts" : kind;
  return db.transaction(()=>{
    const existing = id!==null ? db.query(`SELECT * FROM ${table} WHERE id=?`).get(id) : null;
    if(id!==null&&!existing) throw new Error("항목을 찾을 수 없습니다. 다시 불러오세요.");
    if(method==="DELETE") db.query(`DELETE FROM ${table} WHERE id=?`).run(id);
    else {
      const row=validate(db,kind,raw);
      if (kind === "cash-accounts") {
        const keepApi = method === "PUT" && existing?.source === "api" && row.category === "broker_cash";
        row.source = keepApi ? "api" : "manual";
        row.externalKey = keepApi ? existing.externalKey : null;
      }
      const keys=Object.keys(row);
      if(method==="POST") db.query(`INSERT INTO ${table}(${keys.join(",")}) VALUES(${keys.map(()=>"?").join(",")})`).run(...Object.values(row));
      else db.query(`UPDATE ${table} SET ${keys.map(k=>`${k}=?`).join(",")} WHERE id=?`).run(...Object.values(row),id);
    }
    if(kind==="trades") positions(all(db,"trades"));
    return {ok:true};
  })();
}

export function previewCsv(db, csv) {
  if(typeof csv!=="string"||csv.length>1000000) throw new Error("1MB 이하 CSV 파일을 선택하세요.");
  const parsed=parseCsv(csv);
  if(parsed.length>1000) throw new Error("한 번에 1,000행까지 가져올 수 있습니다.");
  const missing=CSV_REQUIRED.filter(col=>!(col in parsed[0]));
  if(missing.length) throw new Error(`필수 CSV 열이 없습니다: ${missing.join(", ")}`);
  const rows=[], errors=[], existing=all(db,"trades");
  const keys=["accountId","instrumentId","date","side","quantity","price","fee","fxRate"];
  const signature=t=>JSON.stringify(keys.map(k=>t[k]));
  const seen=new Set(existing.map(signature)); let duplicates=0;
  for(let index=0;index<parsed.length;index++) {
    const r=parsed[index];
    try {
      const account=db.query("SELECT id FROM accounts WHERE broker=? AND name=?").get(r.broker,r.account);
      if(!account) throw new Error(`등록되지 않은 증권사·계좌입니다 (${r.broker||"비어 있음"} / ${r.account||"비어 있음"}).`);
      const instrument=db.query("SELECT id FROM instruments WHERE symbol=?").get(r.symbol);
      if(!instrument) {
        const zeroHint=/^\d{1,5}$/.test(r.symbol||"")?" Excel 저장 시 앞자리 0이 사라졌는지 확인하세요.":"";
        throw new Error(`등록되지 않은 종목코드입니다 (${r.symbol||"비어 있음"}).${zeroHint}`);
      }
      const row=validate(db,"trades",{...r,accountId:account.id,instrumentId:instrument.id});
      const key=signature(row);
      if(seen.has(key)) duplicates++; else {rows.push(row);seen.add(key);}
    } catch(e) {errors.push(`${index+2}행: ${e.message}`);}
  }
  if(!errors.length) {
    try {positions([...existing,...rows.map((r,n)=>({...r,id:1e9+n}))]);}
    catch(e){errors.push(e.message);}
  }
  return {rows,errors,duplicates};
}

export function importCsv(db,csv) {
  return db.transaction(()=>{
    const preview=previewCsv(db,csv);
    if(preview.errors.length) throw new Error(preview.errors.join("\n"));
    if(!preview.rows.length) throw new Error("가져올 새 거래가 없습니다.");
    for(const row of [...preview.rows].sort((a,b)=>a.date.localeCompare(b.date))) {
      const keys=Object.keys(row);
      db.query(`INSERT INTO trades(${keys.join(",")}) VALUES(${keys.map(()=>"?").join(",")})`).run(...Object.values(row));
    }
    positions(all(db,"trades"));
    return {ok:true,imported:preview.rows.length,duplicates:preview.duplicates};
  })();
}

export function syncBrokerHoldings(db, { brokerName, accountName, items, cashItems = [], asOf, syncedAt, usdRate }) {
  return db.transaction(() => {
    const meta = getMeta(db);
    const prevAsOf = meta.asOf;
    const effectiveAsOf = asOf && asOf >= START ? asOf : AS_OF;
    if (meta.dataMode === "fake") {
      for (const table of ["trades", "dividends", "daily_prices", "fx_rates", "instruments", "accounts"]) db.run(`DELETE FROM ${table}`);
      db.run("DELETE FROM cash_accounts WHERE source = 'seed'");
      db.run("DELETE FROM sqlite_sequence WHERE name IN ('trades','dividends')");
    }

    // Carry forward existing live instruments' latest prices to effectiveAsOf if date moved
    if (meta.dataMode === "live" && prevAsOf !== effectiveAsOf) {
      for (const inst of all(db, "instruments")) {
        const prevPx = db.query("SELECT close FROM daily_prices WHERE instrumentId=? ORDER BY date DESC LIMIT 1").get(inst.id);
        if (prevPx) db.query("INSERT OR IGNORE INTO daily_prices(instrumentId, date, close) VALUES(?, ?, ?)").run(inst.id, effectiveAsOf, prevPx.close);
      }
      const prevFx = db.query("SELECT rate FROM fx_rates WHERE currency='USD' ORDER BY date DESC LIMIT 1").get();
      db.query("INSERT OR IGNORE INTO fx_rates(currency, date, rate) VALUES('USD', ?, ?)").run(effectiveAsOf, prevFx?.rate || 1430);
    }

    let account = db.query("SELECT * FROM accounts WHERE broker=? AND name=?").get(brokerName, accountName);
    if (!account) {
      db.query("INSERT INTO accounts(broker, name) VALUES(?, ?)").run(brokerName, accountName);
      account = db.query("SELECT * FROM accounts WHERE broker=? AND name=?").get(brokerName, accountName);
    }

    // Replace only this synced account's holdings baseline trades
    db.query("DELETE FROM trades WHERE accountId=?").run(account.id);

    // Update or ensure USD fx rate for effectiveAsOf
    const liveUsd = Number(usdRate) > 0 ? Number(usdRate) : null;
    if (liveUsd) {
      db.query("INSERT INTO fx_rates(currency, date, rate) VALUES('USD', ?, ?) ON CONFLICT(currency, date) DO UPDATE SET rate=excluded.rate").run(effectiveAsOf, liveUsd);
    } else {
      const prevFx = db.query("SELECT rate FROM fx_rates WHERE currency='USD' ORDER BY date DESC LIMIT 1").get();
      db.query("INSERT OR IGNORE INTO fx_rates(currency, date, rate) VALUES('USD', ?, ?)").run(effectiveAsOf, prevFx?.rate || 1430);
    }

    let syncedCount = 0;
    let totalValueKrw = 0;
    for (const raw of items) {
      const symbol = String(raw.symbol || "").trim();
      const name = String(raw.name || symbol).trim();
      const currency = raw.currency === "USD" ? "USD" : "KRW";
      const quantity = Number(raw.quantity);
      const currentPrice = Number(raw.currentPrice) > 0 ? Number(raw.currentPrice) : Number(raw.avgPrice);
      const avgPrice = Number(raw.avgPrice) > 0 ? Number(raw.avgPrice) : currentPrice;
      const fxRate = currency === "KRW" ? 1 : (Number(raw.fxRate) > 0 ? Number(raw.fxRate) : 1430);
      if (!symbol || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(currentPrice) || currentPrice <= 0) continue;

      let inst = db.query("SELECT * FROM instruments WHERE symbol=?").get(symbol);
      if (!inst) {
        const assetClass = raw.assetClass || guessAssetClass(name, currency);
        db.query("INSERT INTO instruments(symbol, name, assetClass, currency) VALUES(?, ?, ?, ?)").run(symbol, name, assetClass, currency);
        inst = db.query("SELECT * FROM instruments WHERE symbol=?").get(symbol);
      }
      if (currency !== "KRW") {
        db.query("INSERT INTO fx_rates(currency, date, rate) VALUES(?, ?, ?) ON CONFLICT(currency, date) DO UPDATE SET rate=excluded.rate").run(currency, effectiveAsOf, fxRate);
      }
      db.query("INSERT INTO daily_prices(instrumentId, date, close) VALUES(?, ?, ?) ON CONFLICT(instrumentId, date) DO UPDATE SET close=excluded.close").run(inst.id, effectiveAsOf, currentPrice);
      db.query("INSERT INTO trades(accountId, instrumentId, date, side, quantity, price, fee, fxRate) VALUES(?, ?, ?, 'buy', ?, ?, 0, ?)").run(account.id, inst.id, effectiveAsOf, quantity, avgPrice, fxRate);
      syncedCount += 1;
      totalValueKrw += quantity * currentPrice * fxRate;
    }

    let cashSyncedKrw = 0;
    const upsertCashStmt = db.query(`INSERT INTO cash_accounts(institution, name, category, currency, principal, rate, interestType, taxType, source, externalKey, memo)
      VALUES(?, ?, 'broker_cash', ?, ?, 0, 'simple', 'normal', 'api', ?, 'API 자동 동기화')
      ON CONFLICT(externalKey) DO UPDATE SET institution=excluded.institution, name=excluded.name, currency=excluded.currency, principal=excluded.principal, source='api'`);
    const delCashStmt = db.query("DELETE FROM cash_accounts WHERE externalKey=?");
    const usdFx = db.query("SELECT rate FROM fx_rates WHERE currency='USD' ORDER BY date DESC LIMIT 1").get()?.rate || 1430;
    for (const c of cashItems) {
      const externalKey = String(c.externalKey || "").trim();
      const balance = Number(c.balance);
      const currency = c.currency === "USD" ? "USD" : "KRW";
      if (!externalKey || !Number.isFinite(balance) || balance < 0) continue;
      if (balance === 0) {
        delCashStmt.run(externalKey);
        continue;
      }
      const cashName = String(c.name || `${accountName} 예수금`).trim();
      upsertCashStmt.run(brokerName, cashName, currency, balance, externalKey);
      cashSyncedKrw += balance * (currency === "USD" ? usdFx : 1);
    }

    setMeta(db, { dataMode: "live", asOf: effectiveAsOf, syncedAt: syncedAt || new Date().toISOString() });
    positions(all(db, "trades"));
    return { brokerName, accountName, syncedCount, totalValueKrw, cashSyncedKrw, asOf: effectiveAsOf, syncedAt };
  })();
}

export function getTradeSyncConfig(db) {
  const meta = getMeta(db);
  return { autoTradeSync: meta.autoTradeSync, tradeSyncDays: meta.tradeSyncDays, tradeSyncedAt: meta.tradeSyncedAt };
}

export function upsertBrokerExecutions(db, { broker, brokerName, accountName, rows, syncedAt }) {
  return db.transaction(() => {
    const stmt = db.query(`INSERT INTO api_executions(broker, brokerName, accountName, externalId, date, side, symbol, name, quantity, price, fee, currency, fxRate, syncedAt)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(broker, externalId) DO NOTHING`);
    let inserted = 0, buyCount = 0, sellCount = 0;
    const stamp = syncedAt || new Date().toISOString();
    for (const r of rows) {
      const symbol = String(r.symbol || "").trim();
      const name = String(r.name || symbol).trim();
      const side = r.side === "sell" ? "sell" : r.side === "buy" ? "buy" : null;
      const date = String(r.date || "").trim();
      const quantity = Number(r.quantity);
      const price = Number(r.price);
      const fee = Number(r.fee) >= 0 ? Number(r.fee) : 0;
      const currency = r.currency === "USD" ? "USD" : "KRW";
      const fxRate = currency === "KRW" ? 1 : (Number(r.fxRate) > 0 ? Number(r.fxRate) : 1430);
      const externalId = String(r.externalId || `${date}:${side}:${symbol}:${quantity}:${price}`).trim();
      if (!side || !symbol || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(price) || price <= 0) continue;
      const info = stmt.run(broker, brokerName, accountName, externalId, date, side, symbol, name, quantity, price, fee, currency, fxRate, stamp);
      if (info.changes > 0) {
        inserted += 1;
        if (side === "buy") buyCount += 1;
        else sellCount += 1;
      }
    }
    setMeta(db, { tradeSyncedAt: stamp });
    const totalCount = db.query("SELECT count(*) n FROM api_executions WHERE broker=?").get(broker)?.n || 0;
    return { broker, brokerName, inserted, buyCount, sellCount, totalCount, fetched: rows.length, syncedAt: stamp };
  })();
}

export function getDividendSyncConfig(db) {
  const meta = getMeta(db);
  return { autoDividendSync: meta.autoDividendSync, dividendSyncDays: meta.dividendSyncDays, dividendSyncedAt: meta.dividendSyncedAt };
}

export function upsertBrokerDividends(db, { broker, brokerName, accountName, rows, syncedAt }) {
  return db.transaction(() => {
    const stamp = syncedAt || new Date().toISOString();
    let account = db.query("SELECT * FROM accounts WHERE broker=? AND name=?").get(brokerName, accountName);
    if (!account) {
      db.query("INSERT INTO accounts(broker, name) VALUES(?, ?)").run(brokerName, accountName);
      account = db.query("SELECT * FROM accounts WHERE broker=? AND name=?").get(brokerName, accountName);
    }
    let inserted = 0, insertedNetKrw = 0;
    for (const r of rows) {
      const symbol = String(r.symbol || "").trim();
      const name = String(r.name || symbol).trim();
      const date = String(r.date || "").trim();
      const gross = Number(r.gross);
      const rawTax = Number(r.tax);
      const tax = Number.isFinite(rawTax) && rawTax >= 0 ? Math.min(rawTax, gross) : 0;
      const currency = r.currency === "USD" ? "USD" : "KRW";
      const fxRate = currency === "KRW" ? 1 : (Number(r.fxRate) > 0 ? Number(r.fxRate) : 1315);
      const externalId = String(r.externalId || `${date}:${symbol}:${gross}:${tax}`).trim();
      if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(gross) || gross <= 0) continue;

      const exists = db.query("SELECT dividendId FROM api_dividend_keys WHERE broker=? AND externalId=?").get(broker, externalId);
      if (exists) continue;

      let inst = db.query("SELECT * FROM instruments WHERE symbol=?").get(symbol);
      if (!inst) {
        db.query("INSERT INTO instruments(symbol, name, assetClass, currency) VALUES(?, ?, ?, ?)").run(symbol, name, guessAssetClass(name, currency), currency);
        inst = db.query("SELECT * FROM instruments WHERE symbol=?").get(symbol);
      }
      const res = db.query("INSERT INTO dividends(accountId, instrumentId, date, gross, tax, fxRate) VALUES(?, ?, ?, ?, ?, ?)").run(account.id, inst.id, date, gross, tax, fxRate);
      db.query("INSERT INTO api_dividend_keys(broker, externalId, dividendId) VALUES(?, ?, ?)").run(broker, externalId, res.lastInsertRowid);
      inserted += 1;
      insertedNetKrw += (gross - tax) * fxRate;
    }
    setMeta(db, { dividendSyncedAt: stamp });
    const totalCount = db.query("SELECT count(*) n FROM dividends").get()?.n || 0;
    return { broker, brokerName, inserted, insertedNetKrw, fetched: rows.length, totalCount, syncedAt: stamp };
  })();
}

if(import.meta.main) {
  const db=openDb();
  if(process.argv.includes("--reset")) {seed(db);console.log("가짜 데이터 초기화 완료");}
  db.close();
}
