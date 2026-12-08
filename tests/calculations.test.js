import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { positions, valuePositions, totals, parseCsv } from "../calculations.js";
import { openDb, state, validate, mutate, importCsv, previewCsv, seed, AS_OF } from "../db.js";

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
  });
});
