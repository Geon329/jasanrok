import { test, expect, describe, beforeEach } from "bun:test";
import { openDb } from "../db.js";
import { createHandler } from "../server.js";
import { createSettings, tokenRequest, kisBalanceRequest, parseToken, maskAccount } from "../brokers.js";

const KEY = "PSkeyAAAA1111", SECRET = "secretBBBB2222", CANO = "12345678", TOKEN = "tokenCCCC3333";
const NOW = Date.parse("2026-12-07T08:00:00Z");
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function fakeSecrets() {
  const store = new Map();
  return { store, get: async ({ service, name }) => store.get(`${service}/${name}`) ?? null, set: async ({ service, name, value }) => { store.set(`${service}/${name}`, value); }, delete: async ({ service, name }) => store.delete(`${service}/${name}`) };
}
function setup(responder) {
  const db = openDb(":memory:"), secrets = fakeSecrets(), calls = [];
  const fetch = async (url, init) => { calls.push({ url, init }); return responder(url, init); };
  const handler = createHandler(db, createSettings({ db, fetch, secrets, now: () => NOW }));
  const send = async (path, method = "GET", body) => {
    const response = await handler(new Request(`http://127.0.0.1:4317${path}`, { method, headers: method === "GET" ? {} : { "content-type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) }));
    return { status: response.status, text: await response.clone().text(), body: await response.json() };
  };
  return { db, secrets, calls, send };
}
const kisOk = url => url.includes("/oauth2/tokenP")
  ? json({ access_token: TOKEN, token_type: "Bearer", expires_in: 86400, access_token_token_expired: "2026-12-08 17:00:00" })
  : json({ rt_cd: "0", msg_cd: "20310000", msg1: "모의투자 조회가 완료되었습니다.", output1: [{ pdno: "005930", hldg_qty: "10" }, { pdno: "000660", hldg_qty: "0" }], output2: [{ dnca_tot_amt: "1500000", tot_evlu_amt: "2300000" }] });
const kisInput = { environment: "mock", appKey: KEY, appSecret: SECRET, cano: CANO, productCode: "01" };
const leaks = text => [KEY, SECRET, CANO, TOKEN].filter(v => text.includes(v));

describe("증권사별 토큰 요청", () => {
  const creds = { appKey: KEY, appSecret: SECRET };
  test("KIS: 실전/모의 도메인의 /oauth2/tokenP, JSON appkey·appsecret", () => {
    const real = tokenRequest("kis", "real", creds), mock = tokenRequest("kis", "mock", creds);
    expect(real.url).toBe("https://openapi.koreainvestment.com:9443/oauth2/tokenP");
    expect(mock.url).toBe("https://openapivts.koreainvestment.com:29443/oauth2/tokenP");
    expect(real.init.method).toBe("POST");
    expect(JSON.parse(real.init.body)).toEqual({ grant_type: "client_credentials", appkey: KEY, appsecret: SECRET });
  });
  test("키움: api/mockapi 도메인의 /oauth2/token, JSON appkey·secretkey", () => {
    expect(tokenRequest("kiwoom", "real", creds).url).toBe("https://api.kiwoom.com/oauth2/token");
    const mock = tokenRequest("kiwoom", "mock", creds);
    expect(mock.url).toBe("https://mockapi.kiwoom.com/oauth2/token");
    expect(mock.init.headers["Content-Type"]).toBe("application/json;charset=UTF-8");
    expect(JSON.parse(mock.init.body)).toEqual({ grant_type: "client_credentials", appkey: KEY, secretkey: SECRET });
  });
  test("NH: 모의를 골라도 운영 서버에서 쿼리스트링으로 발급", () => {
    for (const env of ["real", "mock"]) {
      const { url, init } = tokenRequest("nh", env, creds), parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe("https://api.nhplug.com:8443/oauth2/token");
      expect(Object.fromEntries(parsed.searchParams)).toEqual({ appkey: KEY, appsecretkey: SECRET, grant_type: "client_credentials", scope: "oob" });
      expect(init.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
      expect(init.body).toBeUndefined();
    }
  });
  test("토스증권: openapi.tossinvest.com /oauth2/token, form-urlencoded client_id·client_secret", () => {
    const req = tokenRequest("toss", "real", creds);
    expect(req.url).toBe("https://openapi.tossinvest.com/oauth2/token");
    expect(req.init.method).toBe("POST");
    expect(req.init.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(req.init.body))).toEqual({ grant_type: "client_credentials", client_id: KEY, client_secret: SECRET });
  });
  test("LS·메리츠·KB 토큰 요청 규격 검증", () => {
    const ls = tokenRequest("ls", "real", creds);
    expect(ls.url).toBe("https://openapi.ls-sec.co.kr:8080/oauth2/token");
    expect(Object.fromEntries(new URLSearchParams(ls.init.body))).toEqual({ grant_type: "client_credentials", appkey: KEY, appsecretkey: SECRET, scope: "oob" });
    const meritz = tokenRequest("meritz", "real", creds);
    expect(meritz.url).toBe("https://openapi.imeritz.com:9443/oauth2/token");
    expect(Object.fromEntries(new URLSearchParams(meritz.init.body))).toEqual({ grant_type: "client_credentials", client_id: KEY, client_secret: SECRET, scope: "login" });
    const kb = tokenRequest("kb", "real", creds);
    expect(kb.url).toBe("https://developer.kbsec.com:32484/oauth2/token");
    expect(JSON.parse(kb.init.body)).toEqual({ grant_type: "client_credentials", appkey: KEY, appsecret: SECRET });
  });
  test("KIS 잔고조회는 GET, 실전 TTTC8434R / 모의 VTTC8434R", () => {
    const creds2 = { ...creds, cano: CANO, productCode: "01" };
    const real = kisBalanceRequest("real", creds2, TOKEN), mock = kisBalanceRequest("mock", creds2, TOKEN);
    expect(real.init.method).toBe("GET");
    expect(real.init.headers.tr_id).toBe("TTTC8434R");
    expect(mock.init.headers.tr_id).toBe("VTTC8434R");
    expect(mock.init.headers.authorization).toBe(`Bearer ${TOKEN}`);
    const q = new URL(mock.url).searchParams;
    expect(new URL(mock.url).pathname).toBe("/uapi/domestic-stock/v1/trading/inquire-balance");
    expect([q.get("CANO"), q.get("ACNT_PRDT_CD")]).toEqual([CANO, "01"]);
  });
  test("토큰 만료 시각: KIS·키움은 KST 일시, NH는 expires_in", () => {
    expect(parseToken("kis", { access_token: "a", access_token_token_expired: "2026-12-08 17:00:00" }, NOW).expiresAt).toBe(Date.parse("2026-12-08T08:00:00Z"));
    expect(parseToken("kiwoom", { return_code: 0, token: "b", expires_dt: "20261208170000" }, NOW).expiresAt).toBe(Date.parse("2026-12-08T08:00:00Z"));
    expect(parseToken("kiwoom", { return_code: 8005, return_msg: "x" }, NOW)).toBeNull();
    expect(parseToken("nh", { access_token: "c", expires_in: 86400 }, NOW).expiresAt).toBe(NOW + 86400000);
  });
});

describe("설정 API", () => {
  let ctx;
  beforeEach(() => { ctx = setup(kisOk); });

  test("처음에는 일곱 증권사 모두 연결 안 됨, 응답에 비밀값 없음", async () => {
    const { status, body } = await ctx.send("/api/settings");
    expect(status).toBe(200);
    expect(body.brokers.map(b => [b.id, b.connection.status])).toEqual([["kis", "none"], ["kiwoom", "none"], ["nh", "none"], ["toss", "none"], ["ls", "none"], ["meritz", "none"], ["kb", "none"]]);
  });

  test("KIS 연결 테스트 성공: 마스킹 계좌, 읽은 잔고, 비밀값은 저장소에만", async () => {
    const result = await ctx.send("/api/settings/kis/test", "POST", kisInput);
    expect(result.status).toBe(200);
    expect(result.body.connection).toMatchObject({ status: "connected", environment: "mock", accountMasked: "****5678-01" });
    expect(result.body.steps.map(s => s.label)).toEqual(["접근토큰 발급", "주식잔고조회"]);
    expect(result.body.steps[1].detail).toContain("보유 1종목");
    expect(result.body.steps[1].detail).toContain("예수금총금액 1,500,000원");
    expect(leaks(result.text)).toEqual([]);
    const list = await ctx.send("/api/settings");
    expect(leaks(list.text)).toEqual([]);
    expect(list.body.brokers[0].connection.accountMasked).toBe("****5678-01");
    const rows = JSON.stringify(ctx.db.query("SELECT * FROM broker_connections").all());
    expect(leaks(rows)).toEqual([]);
    expect(JSON.parse(ctx.secrets.store.get("jasanrok/broker:kis"))).toEqual({ appKey: KEY, appSecret: SECRET, cano: CANO, productCode: "01" });
    expect(ctx.calls.map(c => new URL(c.url).pathname)).toEqual(["/oauth2/tokenP", "/uapi/domestic-stock/v1/trading/inquire-balance"]);
  });

  test("토큰은 메모리에서 재사용: 다시 확인하면 KIS는 잔고조회만 호출", async () => {
    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    const check = await ctx.send("/api/settings/kis/check", "POST");
    expect(check.status).toBe(200);
    expect(check.body.steps[0]).toMatchObject({ label: "접근토큰", reused: true });
    expect(ctx.calls.filter(c => c.url.includes("/oauth2/")).length).toBe(1);
    expect(ctx.calls.length).toBe(3);
  });

  test("키움 오류: 정확한 코드·메시지를 보여 주고 아무것도 저장하지 않음", async () => {
    ctx = setup(() => json({ return_code: 8005, return_msg: `[8005:Token이 유효하지 않습니다] 등록되지 않은 IP입니다 appkey=${KEY}` }, 200));
    const result = await ctx.send("/api/settings/kiwoom/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });
    expect(result.status).toBe(400);
    expect(result.body.error).toContain("접근토큰 발급 실패 · HTTP 200 · return_code 8005");
    expect(result.body.error).toContain("등록되지 않은 IP입니다");
    expect(leaks(result.text)).toEqual([]);
    expect(ctx.secrets.store.size).toBe(0);
    expect((await ctx.send("/api/settings")).body.brokers[1].connection.status).toBe("none");
  });

  test("네트워크 오류 메시지에 쿼리스트링 비밀값이 섞이지 않음 (NH)", async () => {
    ctx = setup(url => { throw new Error(`Unable to connect ${url}`); });
    const result = await ctx.send("/api/settings/nh/test", "POST", { environment: "mock", appKey: KEY, appSecret: SECRET });
    expect(result.status).toBe(400);
    expect(result.body.error).toContain("api.nhplug.com:8443 연결 오류");
    expect(leaks(result.text)).toEqual([]);
  });

  test("다시 확인 실패는 오류 상태와 메시지를 저장하고 키는 유지", async () => {
    let fail = false;
    ctx = setup((url, init) => fail ? json({ error_code: "EGW00123", error_description: "기간이 만료된 token 입니다." }, 500) : kisOk(url, init));
    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    fail = true;
    const check = await ctx.send("/api/settings/kis/check", "POST");
    expect(check.status).toBe(400);
    expect(check.body.error).toBe("주식잔고조회 실패 · HTTP 500 · error_code EGW00123 · 기간이 만료된 token 입니다.");
    const connection = (await ctx.send("/api/settings")).body.brokers[0].connection;
    expect(connection).toMatchObject({ status: "error", message: check.body.error });
    expect(ctx.secrets.store.has("jasanrok/broker:kis")).toBe(true);
  });

  test("입력 검증: 계좌번호 자리수와 환경", async () => {
    expect((await ctx.send("/api/settings/kis/test", "POST", { ...kisInput, cano: "1234" })).body.error).toContain("계좌번호 앞 8자리");
    expect((await ctx.send("/api/settings/kis/test", "POST", { ...kisInput, environment: "paper" })).body.error).toContain("환경");
    expect(ctx.calls.length).toBe(0);
  });

  test("연결 해제는 저장소 비밀값과 상태를 지움", async () => {
    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    const result = await ctx.send("/api/settings/kis", "DELETE");
    expect(result.body.connection.status).toBe("none");
    expect(ctx.secrets.store.size).toBe(0);
    expect(ctx.db.query("SELECT count(*) n FROM broker_connections").get().n).toBe(0);
    expect((await ctx.send("/api/settings/kis/check", "POST")).body.error).toContain("저장된 연결이 없습니다");
  });

  test("매매 경로는 없음: 라우트 404, 호출 주소는 토큰·잔고조회뿐, 코드에 주문 경로 없음", async () => {
    for (const path of ["/api/settings/kis/order", "/api/orders", "/api/settings/kiwoom/order-cash", "/api/trade"]) expect((await ctx.send(path, "POST", {})).status).toBe(404);
    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    await ctx.send("/api/settings/kis/check", "POST");
    const allowed = ["/oauth2/tokenP", "/oauth2/token", "/uapi/domestic-stock/v1/trading/inquire-balance"];
    for (const { url, init } of ctx.calls) {
      expect(allowed).toContain(new URL(url).pathname);
      if (url.includes("inquire-balance")) expect(init.method).toBe("GET");
    }
    const source = await Bun.file(`${import.meta.dir}/../brokers.js`).text();
    expect(source).not.toMatch(/order/i);
    expect(source).not.toMatch(/kt1000|TTTC08|hashkey/i);
  });

  test("다른 출처의 요청은 거부", async () => {
    const db = openDb(":memory:");
    const handler = createHandler(db, createSettings({ db, fetch: kisOk, secrets: fakeSecrets() }));
    const response = await handler(new Request("http://127.0.0.1:4317/api/settings/kis/test", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: JSON.stringify(kisInput) }));
    expect(response.status).toBe(403);
  });

  test("계좌 마스킹은 뒤 4자리와 상품코드만", () => {
    expect(maskAccount("12345678", "22")).toBe("****5678-22");
    expect(maskAccount(undefined, undefined)).toBeNull();
  });

  test("3사 잔고 동기화(sync): 가짜 데이터 전환 → 다중 증권사 합산 → 초기화 복원", async () => {
    ctx = setup((url, init) => {
      if (url.includes("koreainvestment.com") && url.includes("/oauth2/tokenP")) {
        return json({ access_token: TOKEN, token_type: "Bearer", expires_in: 86400, access_token_token_expired: "2026-12-08 17:00:00" });
      }
      if (url.includes("koreainvestment.com") && url.includes("inquire-balance")) {
        return json({ rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok", output1: [{ pdno: "005930", prdt_name: "삼성전자", hldg_qty: "100", pchs_avg_pric: "60000", prpr: "65000" }], output2: [{ dnca_tot_amt: "500000", tot_evlu_amt: "6500000" }] });
      }
      if (url.includes("kiwoom.com") && url.includes("/oauth2/token")) {
        return json({ return_code: 0, token: "kw_tok", expires_dt: "20261208170000" });
      }
      if (url.includes("kiwoom.com") && url.includes("/api/dostk/acnt")) {
        expect(init.headers["api-id"]).toBe("kt00018");
        return json({ return_code: 0, acnt_evlt_remn_indv_tot: [{ stk_cd: "A035420", stk_nm: "NAVER", rmnd_qty: "10", pur_pric: "200000", cur_prc: "220000" }] });
      }
      if (url.includes("nhplug.com") && url.includes("/oauth2/token")) {
        return json({ access_token: "nh_tok", expires_in: 86400 });
      }
      if (url.includes("moapi.nhplug.com") && url.includes("/n2/acctinfo")) {
        return json({ rsp_cd: "00000", Output_0: [{ acct_no: "8800123401", acct_type: "03" }] });
      }
      if (url.includes("moapi.nhplug.com") && url.includes("/krstock/inquiry/v1/balance")) {
        return json({ rsp_cd: "00000", Output_1: [{ isu_no: "069500", isu_nm: "KODEX 200", hld_qty: "50", avr_buy_prc: "35000", cur_prc: "38000" }] });
      }
      return json({ error: `unexpected ${url}` }, 404);
    });

    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    const kisSync = await ctx.send("/api/settings/kis/sync", "POST", {});
    expect(kisSync.status).toBe(200);
    expect(kisSync.body.sync.syncedCount).toBe(1);
    let st = (await ctx.send("/api/state")).body;
    expect(st.dataMode).toBe("live");
    expect(st.holdings).toHaveLength(1);
    expect(st.summary.valueKrw).toBe(6500000);

    await ctx.send("/api/settings/kiwoom/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });
    const kwSync = await ctx.send("/api/settings/kiwoom/sync", "POST", {});
    expect(kwSync.status).toBe(200);
    st = (await ctx.send("/api/state")).body;
    expect(st.holdings).toHaveLength(2);
    expect(st.summary.valueKrw).toBe(8700000);

    await ctx.send("/api/settings/nh/test", "POST", { environment: "mock", appKey: KEY, appSecret: SECRET });
    const nhSync = await ctx.send("/api/settings/nh/sync", "POST", {});
    expect(nhSync.status).toBe(200);
    st = (await ctx.send("/api/state")).body;
    expect(st.holdings).toHaveLength(3);
    expect(st.summary.valueKrw).toBe(10600000);

    const reset = await ctx.send("/api/reset", "POST", { confirm: "RESET_FAKE_DATA" });
    expect(reset.status).toBe(200);
    st = (await ctx.send("/api/state")).body;
    expect(st.dataMode).toBe("fake");
    expect(st.holdings).toHaveLength(10);
  });

  test("토스증권 연결 테스트·실전 전용 검증·국내+미국 혼합 잔고 + 실시간 환율 동기화", async () => {
    ctx = setup((url, init) => {
      if (url === "https://openapi.tossinvest.com/oauth2/token") {
        return json({ access_token: "toss_tok_1234", token_type: "Bearer", expires_in: 86400 });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/accounts") {
        expect(init.headers.Authorization).toBe("Bearer toss_tok_1234");
        return json({ result: [{ accountNo: "12345678901", accountSeq: 7, accountType: "BROKERAGE" }] });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/holdings") {
        expect(init.headers["X-Tossinvest-Account"]).toBe("7");
        return json({
          result: {
            items: [
              { symbol: "005930", name: "삼성전자", marketCountry: "KR", currency: "KRW", quantity: "10", lastPrice: "70000", averagePurchasePrice: "65000" },
              { symbol: "AAPL", name: "Apple Inc.", marketCountry: "US", currency: "USD", quantity: "2", lastPrice: "200", averagePurchasePrice: "180" }
            ]
          }
        });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/exchange-rate") {
        return json({ result: { baseCurrency: "USD", quoteCurrency: "KRW", rate: "1400", midRate: "1398" } });
      }
      return json({ error: `unexpected ${url}` }, 404);
    });

    const mockReject = await ctx.send("/api/settings/toss/test", "POST", { environment: "mock", appKey: KEY, appSecret: SECRET });
    expect(mockReject.status).toBe(400);
    expect(mockReject.body.error).toContain("실전 환경만 지원");

    const conn = await ctx.send("/api/settings/toss/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });
    expect(conn.status).toBe(200);
    expect(conn.body.connection).toMatchObject({ status: "connected", environment: "real", accountMasked: "****8901" });
    expect(conn.body.steps.map(s => s.label)).toEqual(["접근토큰 발급", "계좌 조회"]);
    expect(leaks(conn.text)).toEqual([]);

    const sync = await ctx.send("/api/settings/toss/sync", "POST", {});
    expect(sync.status).toBe(200);
    expect(sync.body.sync.syncedCount).toBe(2);
    const st = (await ctx.send("/api/state")).body;
    expect(st.dataMode).toBe("live");
    expect(st.holdings).toHaveLength(2);
    // 삼성전자 10 * 70,000 = 700,000 + AAPL 2 * 200 * 1,400 = 560,000 => 1,260,000원
    expect(st.summary.valueKrw).toBe(1260000);
    expect(st.instruments.find(i => i.symbol === "AAPL")?.assetClass).toBe("해외주식");
  });

  test("전체 동기화(sync-all)와 자동 동기화 주기(auto-sync) 설정", async () => {
    let price = 65000;
    ctx = setup(url => {
      if (url.includes("koreainvestment.com") && url.includes("/oauth2/tokenP")) {
        return json({ access_token: TOKEN, token_type: "Bearer", expires_in: 86400, access_token_token_expired: "2026-12-08 17:00:00" });
      }
      if (url.includes("koreainvestment.com") && url.includes("inquire-balance")) {
        return json({ rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok", output1: [{ pdno: "005930", prdt_name: "삼성전자", hldg_qty: "10", pchs_avg_pric: "60000", prpr: String(price) }], output2: [{ dnca_tot_amt: "0", tot_evlu_amt: String(price * 10) }] });
      }
      return json({ error: `unexpected ${url}` }, 404);
    });

    // 연결된 증권사 없을 때 sync-all은 400
    expect((await ctx.send("/api/settings/sync-all", "POST", {})).status).toBe(400);

    // auto-sync 주기 저장 및 잘못된 값 거부
    expect((await ctx.send("/api/settings/auto-sync", "POST", { minutes: 15 })).body).toEqual({ autoSyncMinutes: 15 });
    expect((await ctx.send("/api/state")).body.autoSyncMinutes).toBe(15);
    expect((await ctx.send("/api/settings/auto-sync", "POST", { minutes: 99 })).status).toBe(400);

    // 연결 후 sync-all 2회 호출 시 토큰은 1회만 발급하고 변경된 시세를 즉시 반영
    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    const first = await ctx.send("/api/settings/sync-all", "POST", {});
    expect(first.status).toBe(200);
    expect(first.body.okCount).toBe(1);
    expect((await ctx.send("/api/state")).body.summary.valueKrw).toBe(650000);

    price = 72000;
    const second = await ctx.send("/api/settings/sync-all", "POST", {});
    expect(second.status).toBe(200);
    expect((await ctx.send("/api/state")).body.summary.valueKrw).toBe(720000);
    expect(ctx.calls.filter(c => c.url.includes("/oauth2/")).length).toBe(1);
  });

  test("매수 / 매도 자동 기록: 설정 저장, 한투·토스 체결 수집, 중복 방지 및 초기화", async () => {
    ctx = setup(url => {
      if (url.includes("koreainvestment.com") && url.includes("/oauth2/tokenP")) {
        return json({ access_token: TOKEN, token_type: "Bearer", expires_in: 86400, access_token_token_expired: "2026-12-08 17:00:00" });
      }
      if (url.includes("koreainvestment.com") && url.includes("inquire-balance")) {
        return json({ rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok", output1: [{ pdno: "005930", prdt_name: "삼성전자", hldg_qty: "5", pchs_avg_pric: "70000", prpr: "71000" }], output2: [{ dnca_tot_amt: "0", tot_evlu_amt: "355000" }] });
      }
      if (url.includes("koreainvestment.com") && url.includes("inquire-daily-ccld")) {
        return json({
          rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok",
          output1: [
            { ord_dt: "20261205", odno: "000101", sll_buy_dvsn_cd: "02", pdno: "005930", prdt_name: "삼성전자", tot_ccld_qty: "10", avg_prvs: "70000" },
            { ord_dt: "20261206", odno: "000102", sll_buy_dvsn_cd: "01", pdno: "005930", prdt_name: "삼성전자", tot_ccld_qty: "5", avg_prvs: "72000" }
          ]
        });
      }
      if (url === "https://openapi.tossinvest.com/oauth2/token") {
        return json({ access_token: "toss_tok_99", token_type: "Bearer", expires_in: 86400 });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/accounts") {
        return json({ result: [{ accountNo: "99998888777", accountSeq: 2, accountType: "BROKERAGE" }] });
      }
      if (url.startsWith("https://openapi.tossinvest.com/api/v1/transactions")) {
        return json({
          result: {
            transactions: [
              { transactionType: "BUY", marketCountry: "US", currency: "USD", symbol: "AAPL", quantity: "2", filledPrice: "200", commission: "0.5", tax: "0", exchangeRate: "1400", transactionTime: "2026-12-07T06:30:00+09:00", isCancellation: false },
              { transactionType: "SELL", marketCountry: "US", currency: "USD", symbol: "AAPL", quantity: "1", filledPrice: "210", commission: "0.2", tax: "0", exchangeRate: "1400", transactionTime: "2026-12-07T07:00:00+09:00", isCancellation: true }
            ]
          }
        });
      }
      return json({ error: `unexpected ${url}` }, 404);
    });

    const cfg = await ctx.send("/api/settings/trade-sync", "POST", { enabled: true, days: 90 });
    expect(cfg.status).toBe(200);
    expect(cfg.body).toEqual({ autoTradeSync: true, tradeSyncDays: 90 });
    expect((await ctx.send("/api/settings/trade-sync", "POST", { days: 180 })).status).toBe(400);

    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    await ctx.send("/api/settings/toss/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });

    // 1차 수집: 한투 매수1+매도1 + 토스 매수1(취소 1건 제외) = 총 3건
    const first = await ctx.send("/api/settings/sync-trades", "POST", {});
    expect(first.status).toBe(200);
    expect(first.body.totalInserted).toBe(3);
    expect(first.body.totalBuy).toBe(2);
    expect(first.body.totalSell).toBe(1);

    // 2차 재수집: 중복 0건 추가
    const second = await ctx.send("/api/settings/sync-trades", "POST", {});
    expect(second.status).toBe(200);
    expect(second.body.totalInserted).toBe(0);

    const st = (await ctx.send("/api/state")).body;
    expect(st.apiExecutions).toHaveLength(3);
    expect(st.apiExecutions.some(e => e.symbol === "AAPL" && e.side === "buy")).toBe(true);
    expect(st.apiExecutions.some(e => e.symbol === "005930" && e.side === "sell")).toBe(true);
  });

  test("배당금 자동 기록: 한투(CTRGA011R)·토스(KR+US)·NH(rightsHeld) 수집 및 중복 방지", async () => {
    ctx = setup((url, init) => {
      if (url.includes("koreainvestment.com") && url.includes("/oauth2/tokenP")) {
        return json({ access_token: TOKEN, token_type: "Bearer", expires_in: 86400, access_token_token_expired: "2026-12-08 17:00:00" });
      }
      if (url.includes("koreainvestment.com") && url.includes("inquire-balance")) {
        return json({ rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok", output1: [{ pdno: "005930", prdt_name: "삼성전자", hldg_qty: "10", pchs_avg_pric: "60000", prpr: "70000" }], output2: [{ dnca_tot_amt: "0", tot_evlu_amt: "700000" }] });
      }
      if (url.includes("koreainvestment.com") && url.includes("period-rights")) {
        expect(init.headers.tr_id).toBe("CTRGA011R");
        return json({
          rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok",
          output: [
            { rght_type_cd: "01", bass_dt: "20261110", cash_dfrm_dt: "20261120", shtn_pdno: "A005930", prdt_name: "삼성전자", last_alct_amt: "10000", tax_amt: "1540" },
            { rght_type_cd: "02", bass_dt: "20261110", cash_dfrm_dt: "", shtn_pdno: "000660", prdt_name: "SK하이닉스", last_alct_amt: "0", tax_amt: "0" }
          ]
        });
      }
      if (url === "https://openapi.tossinvest.com/oauth2/token") {
        return json({ access_token: "toss_tok_div", token_type: "Bearer", expires_in: 86400 });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/accounts") {
        return json({ result: [{ accountNo: "11112222333", accountSeq: 5, accountType: "BROKERAGE" }] });
      }
      if (url.startsWith("https://openapi.tossinvest.com/api/v1/transactions")) {
        return json({
          result: {
            transactions: [
              { transactionType: "DIVIDEND", marketCountry: "US", currency: "USD", symbol: "SCHD", amount: "20", tax: "3", exchangeRate: "1300", settlementDate: "2026-11-25", transactionTime: "2026-11-25T06:30:00+09:00", isCancellation: false },
              { transactionType: "DIVIDEND", marketCountry: "US", currency: "USD", symbol: "SCHD", amount: "5", tax: "0", exchangeRate: "1300", settlementDate: "2026-11-26", transactionTime: "2026-11-26T06:30:00+09:00", isCancellation: true }
            ]
          }
        });
      }
      if (url.includes("nhplug.com") && url.includes("/oauth2/token")) {
        return json({ access_token: "nh_tok_div", expires_in: 86400 });
      }
      if (url.includes("nhplug.com") && url.includes("/n2/acctinfo")) {
        return json({ rsp_cd: "00000", Output_0: [{ acct_no: "8800555501", acct_type: "01" }] });
      }
      if (url.includes("nhplug.com") && url.includes("/krstock/inquiry/v1/rightsHeld")) {
        return json({ rsp_cd: "00000", Output_1: [{ rit_tp_cd: "07", iem_cd: "458730", iem_nm: "TIGER 미국배당다우존스", aloc_amt_pym_dt: "20261202", rit_aloc_amt: "5000" }] });
      }
      return json({ error: `unexpected ${url}` }, 404);
    });

    // 배당 설정 저장 및 잘못된 기간 거부
    expect((await ctx.send("/api/settings/dividend-sync", "POST", { enabled: true, days: 180 })).body).toEqual({ autoDividendSync: true, dividendSyncDays: 180 });
    expect((await ctx.send("/api/settings/dividend-sync", "POST", { days: 10 })).status).toBe(400);

    // 한투 실전 연결 & 잔고 동기화로 live 전환 (가짜 배당 제거)
    await ctx.send("/api/settings/kis/test", "POST", { ...kisInput, environment: "real" });
    await ctx.send("/api/settings/kis/sync", "POST", {});
    await ctx.send("/api/settings/toss/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });
    await ctx.send("/api/settings/nh/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });

    const first = await ctx.send("/api/settings/sync-dividends", "POST", {});
    expect(first.status).toBe(200);
    expect(first.body.totalInserted).toBe(3);
    // 한투 세후 8,460 + 토스 (20-3)*1300=22,100 + NH 5,000 = 35,560원
    expect(first.body.totalNetKrw).toBe(35560);

    // 재호출 시 중복 0건
    const second = await ctx.send("/api/settings/sync-dividends", "POST", {});
    expect(second.status).toBe(200);
    expect(second.body.totalInserted).toBe(0);

    const st = (await ctx.send("/api/state")).body;
    expect(st.dividends).toHaveLength(3);
    expect(st.summary.dividendNetKrw).toBe(35560);
  });

  test("4사 잔고 동기화 시 예수금 자동 수집, 수동 예·적금 보존, 0원 정리 및 초기화 복원", async () => {
    let kiwoomCash = "300000";
    ctx = setup((url, init) => {
      if (url.includes("koreainvestment.com") && url.includes("/oauth2/tokenP")) {
        return json({ access_token: TOKEN, token_type: "Bearer", expires_in: 86400, access_token_token_expired: "2026-12-08 17:00:00" });
      }
      if (url.includes("koreainvestment.com") && url.includes("inquire-balance")) {
        return json({ rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok", output1: [{ pdno: "005930", prdt_name: "삼성전자", hldg_qty: "10", pchs_avg_pric: "60000", prpr: "65000" }], output2: [{ dnca_tot_amt: "500000", tot_evlu_amt: "650000" }] });
      }
      if (url.includes("kiwoom.com") && url.includes("/oauth2/token")) {
        return json({ return_code: 0, token: "kw_tok", expires_dt: "20261208170000" });
      }
      if (url.includes("kiwoom.com") && url.includes("/api/dostk/acnt")) {
        return json({ return_code: 0, d2_entra: kiwoomCash, acnt_evlt_remn_indv_tot: [{ stk_cd: "A035420", stk_nm: "NAVER", rmnd_qty: "5", pur_pric: "200000", cur_prc: "220000" }] });
      }
      if (url.includes("nhplug.com") && url.includes("/oauth2/token")) {
        return json({ access_token: "nh_tok", expires_in: 86400 });
      }
      if (url.includes("nhplug.com") && url.includes("/n2/acctinfo")) {
        return json({ rsp_cd: "00000", Output_0: [{ acct_no: "8800123401", acct_type: "01" }] });
      }
      if (url.includes("nhplug.com") && url.includes("/krstock/inquiry/v1/balance")) {
        return json({ rsp_cd: "00000", Output_0: [{ dnca_tot_amt: "250000" }], Output_1: [{ isu_no: "069500", isu_nm: "KODEX 200", hld_qty: "10", avr_buy_prc: "35000", cur_prc: "38000" }] });
      }
      if (url === "https://openapi.tossinvest.com/oauth2/token") {
        return json({ access_token: "toss_tok_cash", token_type: "Bearer", expires_in: 86400 });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/accounts") {
        return json({ result: [{ accountNo: "12345678901", accountSeq: 7, accountType: "BROKERAGE" }] });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/holdings") {
        return json({ result: { items: [{ symbol: "005930", name: "삼성전자", marketCountry: "KR", currency: "KRW", quantity: "1", lastPrice: "70000", averagePurchasePrice: "65000" }] } });
      }
      if (url === "https://openapi.tossinvest.com/api/v1/exchange-rate") {
        return json({ result: { baseCurrency: "USD", quoteCurrency: "KRW", rate: "1400" } });
      }
      if (url.startsWith("https://openapi.tossinvest.com/api/v1/buying-power")) {
        const cur = new URL(url).searchParams.get("currency");
        return json({ result: { currency: cur, cashBuyingPower: cur === "USD" ? "100" : "200000" } });
      }
      return json({ error: `unexpected ${url}` }, 404);
    });

    // 수동 은행 적금 먼저 추가 (live 전환 후에도 유지되어야 함)
    const manualRes = await ctx.send("/api/cash-accounts", "POST", {
      institution: "국민은행", name: "수동 정기예금", category: "deposit", currency: "KRW",
      principal: 5000000, rate: 3.5, interestType: "simple", taxType: "normal",
      startDate: "2026-01-01", maturityDate: "2027-01-01"
    });
    expect(manualRes.status).toBe(200);

    await ctx.send("/api/settings/kis/test", "POST", kisInput);
    await ctx.send("/api/settings/kiwoom/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });
    await ctx.send("/api/settings/nh/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });
    await ctx.send("/api/settings/toss/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET });

    const syncAll = await ctx.send("/api/settings/sync-all", "POST", {});
    expect(syncAll.status).toBe(200);

    let st = (await ctx.send("/api/state")).body;
    expect(st.dataMode).toBe("live");
    // 가짜 seed 은행계좌는 지워지고 수동 1건 + API 5건(KIS KRW, 키움 KRW, NH KRW, 토스 KRW+USD) = 6건
    expect(st.cashHoldings).toHaveLength(6);
    expect(st.cashHoldings.some(c => c.name === "수동 정기예금" && c.source === "manual")).toBe(true);
    // API 예수금: 500,000 + 300,000 + 250,000 + 200,000 + (100 * 1400) = 1,390,000원
    expect(st.banking.brokerCashKrw).toBe(1390000);
    expect(st.banking.depositKrw).toBe(5000000);
    expect(st.banking.totalBalanceKrw).toBe(6390000);

    // 키움 예수금이 0원이 되면 해당 API 예수금 행 자동 정리
    kiwoomCash = "0";
    await ctx.send("/api/settings/kiwoom/sync", "POST", {});
    st = (await ctx.send("/api/state")).body;
    expect(st.cashHoldings).toHaveLength(5);
    expect(st.banking.brokerCashKrw).toBe(1090000);

    // 가짜 데이터 초기화 시 시드 6건으로 복원
    await ctx.send("/api/reset", "POST", { confirm: "RESET_FAKE_DATA" });
    st = (await ctx.send("/api/state")).body;
    expect(st.dataMode).toBe("fake");
    expect(st.cashHoldings).toHaveLength(6);
  });

  test("토큰 만료(EGW00123) 자동 재발급·재시도, 오류 상태 자동 복구, 재시작 후 토큰 캐시 재사용", async () => {
    let tokenSeq = 0;
    let activeToken = "";
    const db = openDb(":memory:");
    const secrets = fakeSecrets();
    const calls = [];
    const responder = (url, init) => {
      if (url.includes("/oauth2/tokenP")) {
        tokenSeq += 1;
        activeToken = `tok_${tokenSeq}`;
        return json({ access_token: activeToken, token_type: "Bearer", expires_in: 86400, access_token_token_expired: "2026-12-08 17:00:00" });
      }
      if (url.includes("inquire-balance")) {
        if (init.headers.authorization !== `Bearer ${activeToken}`) {
          return json({ rt_cd: "1", msg_cd: "EGW00123", msg1: "기간이 만료된 token 입니다." }, 500);
        }
        return json({ rt_cd: "0", msg_cd: "KIOK0510", msg1: "ok", output1: [{ pdno: "005930", prdt_name: "삼성전자", hldg_qty: "5", pchs_avg_pric: "60000", prpr: "70000" }], output2: [{ dnca_tot_amt: "0", tot_evlu_amt: "350000" }] });
      }
      return json({ error: `unexpected ${url}` }, 404);
    };
    const makeSender = () => {
      const fetch = async (url, init) => { calls.push({ url, init }); return responder(url, init); };
      const handler = createHandler(db, createSettings({ db, fetch, secrets, now: () => NOW }));
      return async (path, method = "GET", body) => {
        const response = await handler(new Request(`http://127.0.0.1:4317${path}`, { method, headers: method === "GET" ? {} : { "content-type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) }));
        return { status: response.status, body: await response.json() };
      };
    };

    const send1 = makeSender();
    expect((await send1("/api/settings/kis/test", "POST", kisInput)).status).toBe(200);
    expect(tokenSeq).toBe(1);

    // 서버 재시작 시뮬레이션(새 createSettings 인스턴스, 메모리 비어있음) → 캐시 토큰 재사용(재발급 0회!)
    const send2 = makeSender();
    expect((await send2("/api/settings/kis/sync", "POST", {})).status).toBe(200);
    expect(tokenSeq).toBe(1);

    // 외부 만료(EGW00123) + 일시 오류 상태(status='error') 강제 후 sync-all → 자동 재발급(tok_2) + 1회 재시도 + connected 복구!
    activeToken = "expired_externally";
    db.query("UPDATE broker_connections SET status='error', message='일시 오류' WHERE broker='kis'").run();
    const recovered = await send2("/api/settings/sync-all", "POST", {});
    expect(recovered.status).toBe(200);
    expect(recovered.body.okCount).toBe(1);
    expect(tokenSeq).toBe(2);
    const connAfter = (await send2("/api/settings")).body.brokers[0].connection;
    expect(connAfter.status).toBe("connected");
    expect(connAfter.message).toBeNull();
  });

  test("LS·메리츠(국내+미국)·KB 연결 테스트, 잔고·예수금 합산 동기화 및 공인 IP 조회", async () => {
    ctx = setup((url, init) => {
      if (url.startsWith("https://api.ipify.org")) return json({ ip: "203.0.113.42" });
      if (url === "https://openapi.ls-sec.co.kr:8080/oauth2/token") return json({ access_token: "ls_tok", expires_in: 86400 });
      if (url === "https://openapi.ls-sec.co.kr:8080/stock/accno") {
        expect(init.headers.tr_cd).toBe("t0424");
        return json({ rsp_cd: "00000", t0424OutBlock: { sunamt1: "150000" }, t0424OutBlock1: [{ expcode: "005930", hname: "삼성전자", janqty: "5", pamt: "60000", price: "70000" }] });
      }
      if (url === "https://openapi.imeritz.com:9443/oauth2/token") return json({ access_token: "mz_tok", expires_in: 43200 });
      if (url === "https://openapi.imeritz.com:9443/accounts/v1/me/deposit") {
        expect(init.headers.mac_address).toMatch(/^[0-9A-F]{12}$/);
        return json({ rsp_cd: "0000", data: { d2_aft_tfam: "250000" } });
      }
      if (url === "https://openapi.imeritz.com:9443/accounts/v1/me/holdings") {
        return json({ rsp_cd: "0000", data: [{ iscd: "069500", isnm: "KODEX 200", rmnd_qty: "10", byng_unpr: "35000", psnt_prc: "38000" }] });
      }
      if (url === "https://openapi.imeritz.com:9443/accounts/v1/me/overseas/holdings") {
        return json({ rsp_cd: "0000", data: [{ ovrs_stck_symb_iscd: "AAPL", isnm: "Apple", rmnd_dqty: "2", avrg_unpr: "180", psnt_prc: "200", crcd: "USD", exrt: "1300" }] });
      }
      if (url === "https://developer.kbsec.com:32484/oauth2/token") return json({ access_token: "kb_tok", expires_in: 86400 });
      if (url === "https://developer.kbsec.com:32484/api/v1/ssqm1801") {
        return json({ dataHeader: { rsp_cd: "00000", tr_cont: "N" }, dataBody: { dncl: "100000", list: [{ is_cd: "035420", is_nm: "NAVER", hld_qty: "2", pchs_amt: "400000", evlu_amt: "440000" }] } });
      }
      return json({ error: `unexpected ${url}` }, 404);
    });

    const ipRes = await ctx.send("/api/network/public-ip");
    expect(ipRes.status).toBe(200);
    expect(ipRes.body).toEqual({ ip: "203.0.113.42" });

    expect((await ctx.send("/api/settings/ls/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET })).status).toBe(200);
    expect((await ctx.send("/api/settings/meritz/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET })).status).toBe(200);
    expect((await ctx.send("/api/settings/kb/test", "POST", { environment: "real", appKey: KEY, appSecret: SECRET, cano: "1234567890", productCode: "01" })).status).toBe(200);

    const all = await ctx.send("/api/settings/sync-all", "POST", {});
    expect(all.status).toBe(200);
    expect(all.body.okCount).toBe(3);

    const st = (await ctx.send("/api/state")).body;
    expect(st.dataMode).toBe("live");
    // LS 350,000 + 메리츠(380,000 + 2*200*1300=520,000) + KB 440,000 = 1,690,000원
    expect(st.summary.valueKrw).toBe(1690000);
    // 예수금: LS 150,000 + 메리츠 250,000 + KB 100,000 = 500,000원
    expect(st.banking.brokerCashKrw).toBe(500000);
  });
});
