import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { positions, valuePositions, totals, parseCsv, calculateSavingsPreview, valueCashAccounts, cashTotals, buildCalendarEvents } from "../calculations.js";
import { openDb, state, validate, mutate, importCsv, previewCsv, seed, syncBrokerHoldings, upsertBrokerExecutions, AS_OF } from "../db.js";

const trade=(id,side,quantity,price,fee=0,fxRate=1)=>({id,accountId:1,instrumentId:1,date:`2026-01-${String(id).padStart(2,"0")}`,side,quantity,price,fee,fxRate});
describe("이동평균·손익",()=>{
  test("복수 매수 평균에 수수료 포함",()=>{
    const [p]=positions([trade(1,"buy",10,100,10),trade(2,"buy",10,200,10)]);
    expect(p.quantity).toBe(20);expect(p.cost).toBe(3020);expect(p.cost/p.quantity).toBe(151);
  });
  test("부분 매도는 이동평균 원가를 제거하고 매도 수수료 차감",()=>{
    const [p]=positions([trade(1,"buy",10,100,10),trade(2,"buy",10,200,10),trade(3,"sell",5,180,5)]);
    expect(p.quantity).toBe(15);expect(p.cost).toBe(2265);expect(p.realizedPnlKrw).toBe(140);
  });
  test("매수 환율의 원가와 현재 환율의 평가금 구분",()=>{
    const h=valuePositions([trade(1,"buy",10,100,0,1200),trade(2,"sell",2,110,0,1300)],[{id:1,currency:"USD"}],new Map([[1,120]]),new Map([["USD",1400]]));
    expect(h[0].costKrw).toBe(960000);expect(h[0].valueKrw).toBe(1344000);
    expect(h[0].unrealizedPnlKrw).toBe(384000);expect(h[0].realizedPnlKrw).toBe(46000);expect(h[0].unrealizedReturnPct).toBeCloseTo(40);
  });
  test("전체 매도 후 재매수는 새 원가, 실현 손익 유지",()=>{
    const [p]=positions([trade(1,"buy",10,100),trade(2,"sell",10,150),trade(3,"buy",2,200)]);
    expect(p.quantity).toBe(2);expect(p.cost).toBe(400);expect(p.realizedPnlKrw).toBe(500);
  });
  test("시점별 음수 보유 금지, 미래 매수로 이전 매도 상쇄 불가",()=>{
    expect(()=>positions([trade(1,"sell",1,100),trade(2,"buy",10,100)])).toThrow("보유 수량");
  });
  test("세전·세후 배당은 각 지급일 환율 적용",()=>{
    const s=totals([], [{gross:100,tax:15,fxRate:1300},{gross:200,tax:30,fxRate:1400}]);
    expect(s.dividendGrossKrw).toBe(410000);expect(s.dividendNetKrw).toBe(348500);
  });
  test("CSV BOM, CRLF, 인용 쉼표와 이중 따옴표",()=>{
    expect(parseCsv('\uFEFFa,b\r\n"x,y","say ""yes"""\r\n')).toEqual([{a:"x,y",b:'say "yes"'}]);
    expect(()=>parseCsv('a,b\n"x,y')).toThrow();
    expect(()=>parseCsv('a,b\nx,y,z')).toThrow();
  });
});
describe("SQLite 원장과 가져오기",()=>{
  let db;
  beforeAll(()=>{db=openDb(":memory:");});
  afterAll(()=>db.close());
  test("seed 집계와 마지막 추이 값 일치, 모든 자산 유형 포함",()=>{
    const s=state(db);
    expect(s.holdings).toHaveLength(10);expect(s.trend.length).toBeGreaterThan(2100);
    expect(s.trend.at(-1).date).toBe(AS_OF);
    expect(s.trend.at(-1).valueKrw).toBeCloseTo(s.summary.valueKrw,5);
    expect(s.trend.at(-1).costKrw).toBeCloseTo(s.summary.costKrw,5);
    expect(new Set(s.instruments.map(i=>i.assetClass)).size).toBe(5);
    expect(s.bonds).toHaveLength(2);
    for(const b of s.bonds){expect(b.schedule.at(-1).date).toBe(b.maturityDate);expect(b.schedule.at(-1).principalKrw).toBeGreaterThan(0);}
  });
  test("거래 추가·수정·삭제 후 수량 즉시 반영",()=>{
    const raw={accountId:1,instrumentId:1,date:AS_OF,side:"buy",quantity:3,price:37000,fee:0,fxRate:1};
    const quantity=state(db).holdings.find(h=>h.accountId===1&&h.instrumentId===1).quantity;
    mutate(db,"trades","POST",null,raw);
    const id=db.query("SELECT max(id) id FROM trades").get().id;
    expect(state(db).holdings.find(h=>h.accountId===1&&h.instrumentId===1).quantity).toBe(quantity+3);
    mutate(db,"trades","PUT",id,{...raw,quantity:5});
    expect(state(db).holdings.find(h=>h.accountId===1&&h.instrumentId===1).quantity).toBe(quantity+5);
    mutate(db,"trades","DELETE",id,null);
    expect(state(db).holdings.find(h=>h.accountId===1&&h.instrumentId===1).quantity).toBe(quantity);
  });
  test("잘못된 과거 수정은 원자적으로 rollback",()=>{
    const first=db.query("SELECT * FROM trades WHERE instrumentId=5 ORDER BY date LIMIT 1").get();
    const count=db.query("SELECT count(*) n FROM trades").get().n;
    expect(()=>mutate(db,"trades","PUT",first.id,{...first,side:"sell"})).toThrow();
    expect(db.query("SELECT side FROM trades WHERE id=?").get(first.id).side).toBe("buy");
    expect(db.query("SELECT count(*) n FROM trades").get().n).toBe(count);
  });
  test("수수료, 잘못된 달력 날짜와 원화 환율 검증",()=>{
    const raw={accountId:1,instrumentId:1,date:AS_OF,side:"buy",quantity:1,price:100,fee:0,fxRate:1};
    expect(()=>validate(db,"trades",{...raw,date:"2026-02-30"})).toThrow();
    expect(()=>validate(db,"trades",{...raw,fxRate:1300})).toThrow();
    expect(()=>validate(db,"trades",{...raw,fee:101})).toThrow();
    expect(()=>validate(db,"trades",{...raw,quantity:""})).toThrow();
  });
  test("배당 CRUD와 세후 합계",()=>{
    const before=state(db).summary.dividendNetKrw;
    const raw={accountId:4,instrumentId:3,date:AS_OF,gross:10,tax:1.5,fxRate:1400};
    mutate(db,"dividends","POST",null,raw);
    const id=db.query("SELECT max(id) id FROM dividends").get().id;
    expect(state(db).summary.dividendNetKrw).toBeCloseTo(before+11900,5);
    mutate(db,"dividends","PUT",id,{...raw,gross:20,tax:3});
    expect(state(db).summary.dividendNetKrw).toBeCloseTo(before+23800,5);
    mutate(db,"dividends","DELETE",id,null);
    expect(state(db).summary.dividendNetKrw).toBeCloseTo(before,5);
  });
  test("CSV 가져오기, 중복 제외와 오류 파일 전체 거절",async()=>{
    const csv=await Bun.file(`${import.meta.dir}/../samples/kiwoom.csv`).text();
    expect(previewCsv(db,csv).rows).toHaveLength(2);
    expect(importCsv(db,csv).imported).toBe(2);
    expect(previewCsv(db,csv).duplicates).toBe(2);
    expect(()=>importCsv(db,csv)).toThrow("새 거래");
    const before=db.query("SELECT count(*) n FROM trades").get().n;
    const bad=csv.replace("10,61000","11,61000")+"\n없는증권,없는계좌,INVALID,2026-12-01,buy,1,1,0,1";
    expect(()=>importCsv(db,bad)).toThrow();
    expect(db.query("SELECT count(*) n FROM trades").get().n).toBe(before);
    const badPreview=previewCsv(db,"broker,account,symbol,date,side,quantity,price,fee,fxRate\n없는증권,없는계좌,005930,2026-12-01,buy,1,100,0,1\n키움증권,종합 위탁,5930,2026-12-01,buy,1,100,0,1");
    expect(badPreview.errors[0]).toContain("등록되지 않은 증권사·계좌");
    expect(badPreview.errors[1]).toContain("앞자리 0");
    expect(()=>previewCsv(db,"broker,account\n키움증권,종합 위탁")).toThrow("필수 CSV 열");
  });
  test("가짜 데이터 초기화는 재현 가능",()=>{
    seed(db);const before=state(db).summary;seed(db);expect(state(db).summary).toEqual(before);
    expect(db.query("SELECT count(*) n FROM trades").get().n).toBe(32);
    expect(state(db).cashHoldings).toHaveLength(6);
  });
});

describe("현금 · 예·적금 계산 및 SQLite 원장", () => {
  test("정기예금 12개월 단리/월복리 및 과세 구분별 세후이자", () => {
    const base = { category: "deposit", currency: "KRW", principal: 30000000, rate: 3.45, interestType: "simple", taxType: "normal", startDate: "2026-03-15", maturityDate: "2027-03-15" };
    const normal = calculateSavingsPreview(base, "2026-12-07");
    expect(normal.maturityInterestGrossKrw).toBeCloseTo(1035000, 5);
    expect(normal.maturityInterestNetKrw).toBeCloseTo(875610, 5);
    expect(normal.maturityTotalNetKrw).toBeCloseTo(30875610, 5);
    expect(normal.elapsedDays).toBe(267);
    expect(normal.totalDays).toBe(365);
    expect(normal.accruedNetKrw).toBeCloseTo(875610 * (267 / 365), 2);

    const pref = calculateSavingsPreview({ ...base, taxType: "preferential" }, "2026-12-07");
    expect(pref.maturityInterestNetKrw).toBeCloseTo(936675, 5);

    const taxfree = calculateSavingsPreview({ ...base, taxType: "taxfree" }, "2026-12-07");
    expect(taxfree.maturityInterestNetKrw).toBeCloseTo(1035000, 5);

    const comp = calculateSavingsPreview({ ...base, interestType: "compound" }, "2026-12-07");
    expect(comp.maturityInterestGrossKrw).toBeCloseTo(30000000 * (Math.pow(1 + 0.0345 / 12, 12) - 1), 2);
  });

  test("정기적금 12개월 정액적립식 납입 회차·만기 세후이자 계산", () => {
    const item = { category: "installment", currency: "KRW", principal: 1000000, rate: 3.8, interestType: "simple", taxType: "normal", startDate: "2026-04-10", maturityDate: "2027-04-10", paymentDay: 10 };
    const res = calculateSavingsPreview(item, "2026-12-07");
    expect(res.totalInstallments).toBe(12);
    expect(res.paidCount).toBe(8);
    expect(res.balanceKrw).toBe(8000000);
    expect(res.nextPaymentDate).toBe("2026-12-10");
    expect(res.maturityPrincipalKrw).toBe(12000000);
    expect(res.maturityInterestGrossKrw).toBeCloseTo(247000, 5);
    expect(res.maturityInterestNetKrw).toBeCloseTo(208962, 5);
    expect(res.maturityTotalNetKrw).toBeCloseTo(12208962, 5);
  });

  test("외화 예수금 환산 및 총자산(netWorthKrw) 합산", () => {
    const valued = valueCashAccounts([
      { id: 1, institution: "토스뱅크", name: "파킹", category: "checking", currency: "KRW", principal: 5000000, rate: 2, interestType: "simple", taxType: "normal" },
      { id: 2, institution: "한국투자증권", name: "USD 예수금", category: "broker_cash", currency: "USD", principal: 1000, rate: 0, interestType: "simple", taxType: "normal" }
    ], "2026-12-07", new Map([["USD", 1400]]));
    const b = cashTotals(valued, 10000000);
    expect(b.checkingKrw).toBe(5000000);
    expect(b.brokerCashKrw).toBe(1400000);
    expect(b.totalBalanceKrw).toBe(6400000);
    expect(b.netWorthKrw).toBe(16400000);
  });

  test("SQLite cash-accounts CRUD, 만기일 검증 및 초기화 재현성", () => {
    const db = openDb(":memory:");
    const before = state(db).banking.totalBalanceKrw;
    expect(() => mutate(db, "cash-accounts", "POST", null, {
      institution: "우리은행", name: "잘못된 예금", category: "deposit", currency: "KRW",
      principal: 1000000, rate: 3.5, interestType: "simple", taxType: "normal",
      startDate: "2026-12-01", maturityDate: "2026-11-01"
    })).toThrow("만기일");

    mutate(db, "cash-accounts", "POST", null, {
      institution: "케이뱅크", name: "코드K 정기예금", category: "deposit", currency: "KRW",
      principal: 10000000, rate: 3.5, interestType: "simple", taxType: "normal",
      startDate: "2026-06-01", maturityDate: "2027-06-01"
    });
    const addedId = db.query("SELECT max(id) id FROM cash_accounts").get().id;
    expect(state(db).banking.totalBalanceKrw).toBeCloseTo(before + 10000000, 5);

    mutate(db, "cash-accounts", "PUT", addedId, {
      institution: "케이뱅크", name: "코드K 정기예금", category: "deposit", currency: "KRW",
      principal: 15000000, rate: 3.5, interestType: "simple", taxType: "normal",
      startDate: "2026-06-01", maturityDate: "2027-06-01"
    });
    expect(state(db).banking.totalBalanceKrw).toBeCloseTo(before + 15000000, 5);

    mutate(db, "cash-accounts", "DELETE", addedId, null);
    expect(state(db).banking.totalBalanceKrw).toBeCloseTo(before, 5);

    seed(db);
    expect(state(db).cashHoldings).toHaveLength(6);
    db.close();
  });

  test("자산 캘린더: 거래·배당·예적금 가입/납입/만기·채권 이자/만기 이벤트 통합 생성", () => {
    const db = openDb(":memory:");
    const s = state(db);
    const events = buildCalendarEvents(s);
    const categories = new Set(events.map(e => e.category));
    expect(categories).toEqual(new Set(["trade", "dividend", "savings", "maturity", "bond"]));

    // 예·적금 만기 3건 (2027-03-15, 2027-04-10, 2027-07-01)
    const maturities = events.filter(e => e.category === "maturity");
    expect(maturities.map(e => e.date)).toEqual(["2027-03-15", "2027-04-10", "2027-07-01"]);

    // 2026-12-10: 카카오뱅크 적금 9회차 납입(1,000,000원) + 국고채 이자(390,000원)
    const dec10 = events.filter(e => e.date === "2026-12-10");
    expect(dec10).toHaveLength(2);
    const bondCpn = dec10.find(e => e.subtype === "bond_coupon");
    const savPay = dec10.find(e => e.subtype === "installment_pay");
    expect(bondCpn?.amountKrw).toBeCloseTo(390000, 5);
    expect(savPay?.amountKrw).toBeCloseTo(1000000, 5);

    // 채권 만기 상환 이벤트 포함 (2028-06-10, 2028-11-15)
    const bondMats = events.filter(e => e.subtype === "bond_maturity");
    expect(bondMats.map(e => e.date)).toEqual(["2028-06-10", "2028-11-15"]);

    // live 모드에서는 API 스냅샷 계좌의 trades 대신 apiExecutions만 거래 이벤트로 표시
    syncBrokerHoldings(db, {
      brokerName: "토스증권",
      accountName: "API 실전 (****8901)",
      items: [{ symbol: "005930", name: "삼성전자", quantity: 10, avgPrice: 65000, currentPrice: 70000, currency: "KRW", fxRate: 1 }],
      asOf: "2026-12-08",
      syncedAt: "2026-12-08T01:00:00Z"
    });
    upsertBrokerExecutions(db, {
      broker: "toss",
      brokerName: "토스증권",
      accountName: "API 실전 (****8901)",
      rows: [{ externalId: "t1", date: "2026-12-08", side: "buy", symbol: "005930", name: "삼성전자", quantity: 2, price: 70000, fee: 0, currency: "KRW", fxRate: 1 }],
      syncedAt: "2026-12-08T01:00:00Z"
    });
    const liveEvents = buildCalendarEvents(state(db));
    const liveTrades = liveEvents.filter(e => e.category === "trade");
    expect(liveTrades).toHaveLength(1);
    expect(liveTrades[0].id).toMatch(/^exec:/);
    db.close();
  });
});
