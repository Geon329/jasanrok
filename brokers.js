// 증권사 Open API 연결: 토큰 발급과 조회 전용 잔고 동기화. 매매 기능은 넣지 않는다.
// 앱키·시크릿·계좌번호·토큰 캐시는 OS 자격 증명 저장소(Bun.secrets)에만 보관한다.
import { networkInterfaces } from "node:os";
import { syncBrokerHoldings, getTradeSyncConfig, upsertBrokerExecutions, getDividendSyncConfig, upsertBrokerDividends } from "./db.js";
const SERVICE = "jasanrok";
const TIMEOUT_MS = 10000;
const REUSE_MARGIN_MS = 60000;

function localMacAddress() {
  try {
    const ifaces = networkInterfaces();
    for (const list of Object.values(ifaces)) {
      for (const info of (list || [])) {
        if (!info.internal && info.mac && info.mac !== "00:00:00:00:00:00") {
          return info.mac.replace(/[^0-9a-fA-F]/g, "").toUpperCase().slice(0, 12);
        }
      }
    }
  } catch {}
  return "000000000000";
}

const BASE = {
  // KIS 도메인: 공식 샘플 kis_devlp.yaml (https://github.com/koreainvestment/open-trading-api)
  kis: { real: "https://openapi.koreainvestment.com:9443", mock: "https://openapivts.koreainvestment.com:29443" },
  kiwoom: { real: "https://api.kiwoom.com", mock: "https://mockapi.kiwoom.com" },
  // NH 접근토큰은 운영 서버에서만 발급하고 모의 호출에도 같은 토큰을 쓴다.
  nh: { real: "https://api.nhplug.com:8443", mock: "https://api.nhplug.com:8443" },
  // 토스증권 Open API: 실전 단일 서버 (https://developers.tossinvest.com)
  toss: { real: "https://openapi.tossinvest.com" },
  // LS증권 Open API: 실전/모의 동일 도메인 (앱키로 구분)
  ls: { real: "https://openapi.ls-sec.co.kr:8080", mock: "https://openapi.ls-sec.co.kr:8080" },
  // 메리츠증권 Open API: 실전 단일 서버 (https://openapi.imeritz.com)
  meritz: { real: "https://openapi.imeritz.com:9443" },
  // KB증권 Open API: 실전 단일 서버 (https://developer.kbsec.com:32484)
  kb: { real: "https://developer.kbsec.com:32484" }
};
const NH_DATA_BASE = { real: "https://api.nhplug.com:8443", mock: "https://moapi.nhplug.com:8443" };

const keyField = label => ({ name: "appKey", label, type: "text" });
const secretField = label => ({ name: "appSecret", label, type: "password" });

export const BROKERS = [
  {
    id: "kis", name: "한국투자증권", service: "KIS Developers (REST)",
    needs: "앱키 · 앱시크릿 · 계좌번호",
    testSummary: "토큰 발급 + 잔고조회 1회",
    fields: [keyField("앱키 (App Key)"), secretField("앱시크릿 (App Secret)"),
      { name: "cano", label: "계좌번호 앞 8자리", type: "text", pattern: "\\d{8}", inputmode: "numeric" },
      { name: "productCode", label: "계좌상품코드 (뒤 2자리)", type: "text", pattern: "\\d{2}", inputmode: "numeric", value: "01", hint: "종합계좌는 01입니다. 연금저축(22) 계좌로 잔고조회가 되는지는 공식 자료로 확인하지 못했습니다(미확인)." }],
    environmentHint: "모의는 별도 모의계좌와 모의 전용 앱키가 필요합니다.",
    steps: [
      "한국투자증권 계좌를 HTS ID에 연결합니다. API 신청과 앱정보 발급은 HTS ID에 연결된 계좌만 가능합니다.",
      "한국투자증권 홈페이지 또는 MTS 앱에서 Open API(KIS Developers) 서비스를 먼저 신청합니다. 신청 후 알림톡 등으로 포털 로그인용 임시 ID·비밀번호가 발급됩니다.",
      "KIS Developers 포털에 로그인해 신청한 종합계좌 단위로 앱키와 앱시크릿을 발급받습니다. 같은 종합계좌 하위 상품계좌는 동일 앱키를 공유하며, 호출 제한도 이 계좌(앱키) 단위입니다.",
      "모의투자로 시험하려면 모의계좌와 모의 전용 앱키를 따로 발급받습니다. 실전과 모의는 접속 주소가 다르고, 일부 API는 모의에서 쓸 수 없습니다.",
      "해외주식 잔고를 받으려면 해외주식 서비스(해외증권 거래신청)를 먼저 신청합니다. 데이터 가져오기 단계에서 필요합니다.",
      "연결하기 양식에 앱키, 앱시크릿, 계좌번호 앞 8자리와 뒤 2자리를 넣고 연결 테스트를 누릅니다."
    ],
    notes: [
      "접근토큰은 24시간 유효합니다. 6시간 안에 다시 요청하면 기존 토큰을 돌려주고, 발급할 때 알림톡이 갈 수 있습니다(공식 샘플 주석). 이 앱은 토큰을 메모리에 두고 만료 전까지 다시 씁니다.",
      "토큰 발급(/oauth2/tokenP)은 1분당 1회 제한(EGW00133)에 걸릴 수 있으므로 짧은 시간에 반복 재발급하지 마세요. 모의 REST 호출은 초당 1건으로 제한됩니다.",
      "최근 1년간 이용 실적이 없으면 해지 사유가 됩니다.",
      "앱키·시크릿은 제3자에게 빌려주거나 알려 주면 안 됩니다(이용약관 제5조).",
      "이용료 부과 여부와 ISA 계좌 지원은 미확인입니다."
    ],
    links: [
      ["KIS Developers 포털", "https://apiportal.koreainvestment.com/intro"],
      ["API 문서", "https://apiportal.koreainvestment.com/apiservice"],
      ["API 호출 유량 안내", "https://apiportal.koreainvestment.com/community/10000000-0000-0011-0000-000000000001/post/d0d1a83f-6f8d-4437-9700-6d26702fd989"],
      ["공식 샘플 코드 (GitHub)", "https://github.com/koreainvestment/open-trading-api"]
    ]
  },
  {
    id: "kiwoom", name: "키움증권", service: "키움 REST API",
    needsPublicIp: true,
    needs: "앱키 · 시크릿키 · 공인 IP 등록",
    testSummary: "접근토큰 발급(au10001)만",
    fields: [keyField("앱키"), secretField("시크릿키")],
    environmentHint: "모의는 키움 홈페이지에서 별도 신청하고 모의 전용 앱키를 씁니다(mockapi.kiwoom.com).",
    steps: [
      "키움증권 계좌를 준비합니다.",
      "키움 REST API 포털에서 API 사용신청을 합니다. 고객 이용약관과 개인(신용)정보 동의를 거칩니다.",
      "실전(운영) 환경에서 이 앱을 실행할 PC의 공인 IP를 등록합니다. 실전은 등록한 IP에서만 인증되며 최대 10개까지 등록할 수 있습니다. (모의투자는 키움 홈페이지에서 별도 신청 후 모의 전용 앱키를 씁니다.)",
      "사용할 계좌를 등록합니다. SMS 인증을 거치며 실전·모의 각각 20개까지 등록할 수 있습니다.",
      "앱키와 시크릿키 파일을 내려받습니다. 다운로드는 1회만 가능하므로 파일을 안전한 곳에 보관하세요.",
      "연결하기 양식에 앱키, 시크릿키, 환경을 넣고 연결 테스트를 누릅니다."
    ],
    notes: [
      "실전 환경에서는 공인 IP가 바뀌는 가정용 회선일 경우 IP가 바뀔 때마다 포털에서 다시 등록해야 합니다. 미등록 IP에서는 실전 연결 테스트가 실패합니다.",
      "접근토큰은 24시간 유효합니다. 이 앱은 토큰을 메모리에 두고 만료 전까지 다시 씁니다.",
      "잔고·거래내역 API 다수는 초당 1회로 제한됩니다. 해외주식은 미국주식만 지원합니다.",
      "국내 모의는 KRX만, 미국 모의는 NYSE·NASDAQ·AMEX 종목만 지원합니다.",
      "이 화면은 REST API용입니다. 구형 OpenAPI+(OCX)는 지원하지 않습니다.",
      "자동 해지 조건, 이용료, 약관 원문(개인 이용 한정 여부)은 미확인입니다."
    ],
    links: [
      ["서비스 이용안내", "https://openapi.kiwoom.com/intro/serviceInfo"],
      ["모의투자 이용안내", "https://openapi.kiwoom.com/intro/mockInvestInfo"],
      ["API 가이드", "https://openapi.kiwoom.com/guide/apiguide"]
    ]
  },
  {
    id: "nh", name: "NH투자증권 나무", service: "Namuh PLUG (REST)",
    needs: "앱키 · 앱시크릿",
    testSummary: "접근토큰 발급만 (운영 서버)",
    fields: [keyField("앱키"), secretField("앱시크릿")],
    environmentHint: "토큰은 환경과 관계없이 운영 서버에서 발급합니다. 모의 전용 계좌(acct_type 03)는 데이터 가져오기 단계에서 씁니다.",
    steps: [
      "나무증권(Namuh) 계좌와 나무증권 MTS를 준비합니다. 포털 로그인은 MTS QR 또는 인증서로 합니다. (NH투자증권 N2/구 QV 계좌는 별도 n2plug.com 대상이며 이 화면은 나무 계좌 전용입니다.)",
      "Namuh PLUG 포털에서 API 사용신청을 하고 약관과 사용자 준수사항에 동의합니다.",
      "앱키와 앱시크릿을 발급받습니다. 앱키는 고객번호당 1개이며, 계좌가 여러 개여도 하나로 씁니다.",
      "모의투자는 모의 전용 계좌(acct_type 03)로 moapi.nhplug.com에서 호출합니다. 국내채권은 모의를 제공하지 않습니다.",
      "연결하기 양식에 앱키와 앱시크릿을 넣고 연결 테스트를 누릅니다."
    ],
    notes: [
      "접근토큰은 24시간 유효합니다. 재발급하면 보안 알림이 가므로, 이 앱은 토큰을 메모리에 두고 만료 전에는 다시 요청하지 않습니다. 서버를 다시 시작하면 새로 발급하므로 알림이 갈 수 있습니다.",
      "3개월 동안 거래가 없으면 다음 달 첫 영업일에 자동 해지되며, 모의 서버로만 로그인해도 해지될 수 있습니다.",
      "본인 투자 목적에 한해 쓸 수 있고, 제3자 제공과 상업적 이용은 금지됩니다.",
      "REST 호출은 초당 최대 5건입니다.",
      "이용료, 연금저축·IRP·ISA 계좌 조회 가능 여부는 미확인입니다."
    ],
    links: [
      ["서비스 소개", "https://www.nhplug.com/about-openapi"],
      ["서비스 이용안내·FAQ", "https://www.nhplug.com/howto-use"],
      ["API 신청", "https://www.nhplug.com/apply"],
      ["공식 문서 인덱스", "https://www.nhplug.com/llms.txt"]
    ]
  },
  {
    id: "toss", name: "토스증권", service: "Toss Securities Open API (REST)",
    environments: ["real"],
    needsPublicIp: true,
    needs: "클라이언트 ID · 클라이언트 시크릿 · 허용 IP 등록",
    testSummary: "접근토큰 발급 + 계좌 조회 1회",
    fields: [keyField("클라이언트 ID (Client ID)"), secretField("클라이언트 시크릿 (Client Secret)")],
    environmentHint: "토스증권 Open API는 실전 서버(openapi.tossinvest.com) 단일 환경만 제공합니다.",
    steps: [
      "토스증권 종합매매 계좌를 준비합니다. (자녀 계좌 등 일부 계좌는 제외될 수 있습니다.)",
      "PC 웹 토스증권(WTS)에 로그인한 뒤 설정 > Open API 메뉴에서 이용 신청 및 약관 동의를 진행합니다.",
      "클라이언트 ID(client_id)와 클라이언트 시크릿(client_secret)을 발급받습니다. 시크릿은 외부에 노출되지 않도록 안전하게 보관하세요.",
      "Open API 설정 화면에서 이 앱을 실행할 PC의 공인 IP를 허용 IP 목록에 등록합니다. 미등록 IP는 403 오류로 차단됩니다.",
      "연결하기 양식에 클라이언트 ID와 클라이언트 시크릿을 입력하고 연결 테스트를 누릅니다."
    ],
    notes: [
      "접근토큰은 24시간 유효하며 클라이언트당 1개만 유지됩니다. 새 토큰을 발급하면 이전 토큰은 즉시 무효화되므로, 이 앱은 토큰을 메모리에 캐싱해 만료 전까지 재사용합니다.",
      "국내(KRX·NXT) 주식·ETF와 미국(USD) 주식·ETF 보유잔고를 한 번에 동기화하며, 미국주식 원화 환산에는 토스증권 환율 API(/api/v1/exchange-rate)를 사용합니다.",
      "가정용 회선처럼 공인 IP가 바뀌는 환경에서는 IP가 변경될 때마다 WTS Open API 허용 IP 목록을 갱신해야 합니다.",
      "API로 제공받은 데이터는 투자자 본인 목적에 한해 이용해야 하며 제3자 배포·상업적 이용은 금지됩니다."
    ],
    links: [
      ["토스증권 Open API 문서", "https://developers.tossinvest.com/docs"],
      ["자주 묻는 질문 (FAQ)", "https://developers.tossinvest.com/docs/faq"],
      ["토스증권 WTS", "https://www.tossinvest.com"]
    ]
  },
  {
    id: "ls", name: "LS증권", service: "LS OpenAPI (REST)",
    needs: "앱키 · 앱시크릿",
    testSummary: "접근토큰 발급 + 주식잔고2(t0424) 조회 1회",
    fields: [keyField("앱키 (App Key)"), secretField("앱시크릿 (App Secret)")],
    environmentHint: "실전·모의 도메인(openapi.ls-sec.co.kr:8080)은 같으며, 발급받은 앱키 성격에 따라 계좌가 구분됩니다.",
    steps: [
      "LS증권(구 이베스트투자증권) 주식 계좌를 준비합니다.",
      "LS증권 Open API 포털(openapi.ls-sec.co.kr)에 로그인해 Open API 서비스를 신청합니다.",
      "계좌를 선택해 App Key와 App Secret Key를 발급받습니다.",
      "모의투자를 쓰려면 모의투자 신청 후 모의 전용 앱키를 발급받으세요.",
      "연결하기 양식에 앱키와 앱시크릿을 입력하고 연결 테스트를 누릅니다."
    ],
    notes: [
      "국내 주식·ETF 보유잔고와 추정 D+2 예수금을 t0424(주식잔고2) API로 조회합니다.",
      "접근토큰은 OS 자격 증명 저장소에 캐싱되어 만료 시 자동 재발급됩니다.",
      "매수·매도 체결내역 및 배당 자동 수집은 추후 확장 예정이며, 현재는 보유잔고·예수금 자동 동기화를 지원합니다."
    ],
    links: [
      ["LS증권 Open API 포털", "https://openapi.ls-sec.co.kr"],
      ["LS OpenAPI 가이드", "https://openapi.ls-sec.co.kr/apiservice"]
    ]
  },
  {
    id: "meritz", name: "메리츠증권", service: "Meritz Open API (REST)",
    environments: ["real"],
    needs: "앱키 · 앱시크릿 (계좌 자동 연동)",
    testSummary: "접근토큰 발급 + 예수금 조회 1회",
    fields: [keyField("앱키 (App Key)"), secretField("앱시크릿 (App Secret)")],
    environmentHint: "메리츠증권 Open API는 실전 서버(openapi.imeritz.com:9443) 단일 환경만 제공합니다.",
    steps: [
      "메리츠증권 Super365 또는 종합매매 계좌를 준비합니다. (금융상품 전용계좌 제외)",
      "메리츠증권 Open API 포털(openapi.imeritz.com)에 로그인해 Open API 이용 신청을 합니다.",
      "계좌에 연동된 App Key와 App Secret을 발급받습니다. (계좌번호가 앱키에 자동 바인딩됩니다.)",
      "연결하기 양식에 앱키와 앱시크릿을 입력하고 연결 테스트를 누릅니다."
    ],
    notes: [
      "국내 주식·ETF, 해외(미국) 주식·ETF 보유잔고 및 원화 예수금을 자동으로 함께 동기화합니다.",
      "접근토큰 유효기간은 12시간이며 만료(EGW00121·EGW00123) 시 자동 재발급됩니다.",
      "필수 단말 MAC 주소 헤더(mac_address)는 이 PC의 네트워크 인터페이스에서 자동으로 채워집니다.",
      "Open API 이용 요금은 무료이며 본인 투자 목적 외 제3자 배포는 금지됩니다."
    ],
    links: [
      ["메리츠증권 Open API 포털", "https://openapi.imeritz.com"],
      ["공식 API 신청 안내", "https://openapi.imeritz.com/api-apply"],
      ["공식 Python 예제 (GitHub)", "https://github.com/meritz-securities/open-api"]
    ]
  },
  {
    id: "kb", name: "KB증권", service: "KB증권 Open API (REST)",
    environments: ["real"],
    needsPublicIp: true,
    needs: "앱키 · 앱시크릿 · 계좌번호(10+2)",
    testSummary: "접근토큰 발급 + 보유주식 조회(SSQM1801) 1회",
    fields: [
      keyField("앱키 (App Key)"),
      secretField("앱시크릿 (App Secret)"),
      { name: "cano", label: "계좌번호 앞 10자리", type: "text", pattern: "\\d{10}", inputmode: "numeric" },
      { name: "productCode", label: "상품코드 (뒤 2자리)", type: "text", pattern: "\\d{2}", inputmode: "numeric", value: "01", hint: "종합위탁 계좌는 보통 01입니다." }
    ],
    environmentHint: "KB증권 개인용 Open API(developer.kbsec.com:32484) 실전 환경 기준으로 연결합니다.",
    steps: [
      "KB증권 종합위탁 계좌를 준비합니다.",
      "KB증권 Open API 포털에서 개인용 Open API 서비스를 신청하고 약관에 동의합니다.",
      "발급받은 App Key와 App Secret을 확인하고, 보안 설정(해외 IP 차단 등)을 확인합니다.",
      "연결하기 양식에 앱키, 앱시크릿, 계좌번호 앞 10자리와 상품코드 2자리를 입력해 연결 테스트를 누릅니다."
    ],
    notes: [
      "국내 주식·ETF 보유잔고와 예수금을 SSQM1801(보유주식 조회) API로 조회합니다.",
      "접근토큰은 OS 자격 증명 저장소에 캐싱되며 만료 시 자동 재발급됩니다.",
      "해외 IP 접속 차단 등 KB증권 포털 보안 정책에 따라 VPN 사용 시 연결이 제한될 수 있습니다."
    ],
    links: [
      ["KB증권 Open API 포털", "https://openapi.kbsec.com"]
    ]
  }
];
const byId = Object.fromEntries(BROKERS.map(b => [b.id, b]));
export const ENVIRONMENTS = { real: "실전", mock: "모의" };

export function tokenRequest(broker, environment, creds) {
  const base = BASE[broker][environment];
  if (broker === "kis") return { url: `${base}/oauth2/tokenP`, init: { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ grant_type: "client_credentials", appkey: creds.appKey, appsecret: creds.appSecret }) } };
  if (broker === "kiwoom") return { url: `${base}/oauth2/token`, init: { method: "POST", headers: { "Content-Type": "application/json;charset=UTF-8" }, body: JSON.stringify({ grant_type: "client_credentials", appkey: creds.appKey, secretkey: creds.appSecret }) } };
  if (broker === "toss") {
    const form = new URLSearchParams({ grant_type: "client_credentials", client_id: creds.appKey, client_secret: creds.appSecret });
    return { url: `${base}/oauth2/token`, init: { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() } };
  }
  if (broker === "ls") {
    const form = new URLSearchParams({ grant_type: "client_credentials", appkey: creds.appKey, appsecretkey: creds.appSecret, scope: "oob" });
    return { url: `${base}/oauth2/token`, init: { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() } };
  }
  if (broker === "meritz") {
    const form = new URLSearchParams({ grant_type: "client_credentials", client_id: creds.appKey, client_secret: creds.appSecret, scope: "login" });
    return { url: `${base}/oauth2/token`, init: { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() } };
  }
  if (broker === "kb") {
    return { url: `${base}/oauth2/token`, init: { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ grant_type: "client_credentials", appkey: creds.appKey, appsecret: creds.appSecret }) } };
  }
  const query = new URLSearchParams({ appkey: creds.appKey, appsecretkey: creds.appSecret, grant_type: "client_credentials", scope: "oob" });
  return { url: `${base}/oauth2/token?${query}`, init: { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } } };
}

// KIS 주식잔고조회: GET, 실전 TTTC8434R / 모의 VTTC8434R (공식 샘플 inquire_balance.py)
export function kisBalanceRequest(environment, creds, token, fk100 = "", nk100 = "", trCont = "") {
  const query = new URLSearchParams({ CANO: creds.cano, ACNT_PRDT_CD: creds.productCode, AFHR_FLPR_YN: "N", OFL_YN: "", INQR_DVSN: "02", UNPR_DVSN: "01", FUND_STTL_ICLD_YN: "N", FNCG_AMT_AUTO_RDPT_YN: "N", PRCS_DVSN: "00", CTX_AREA_FK100: fk100, CTX_AREA_NK100: nk100 });
  const headers = { "Content-Type": "application/json; charset=utf-8", authorization: `Bearer ${token}`, appkey: creds.appKey, appsecret: creds.appSecret, tr_id: environment === "real" ? "TTTC8434R" : "VTTC8434R", custtype: "P" };
  if (trCont) headers.tr_cont = trCont;
  return { url: `${BASE.kis[environment]}/uapi/domestic-stock/v1/trading/inquire-balance?${query}`, init: { method: "GET", headers } };
}

// 키움 REST 계좌평가잔고내역요청: POST /api/dostk/acnt (api-id: kt00018)
export function kiwoomBalanceRequest(environment, token) {
  return {
    url: `${BASE.kiwoom[environment]}/api/dostk/acnt`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=UTF-8", authorization: `Bearer ${token}`, "api-id": "kt00018" },
      body: JSON.stringify({ qry_tp: "1", dmst_stex_tp: "KRX" })
    }
  };
}

// NH Namuh PLUG 계좌목록 & 국내주식 잔고조회: POST /n2/acctinfo, POST /krstock/inquiry/v1/balance
export function nhAccountListRequest(environment, token) {
  return {
    url: `${NH_DATA_BASE[environment]}/n2/acctinfo`,
    init: { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ Input_0: {} }) }
  };
}
export function nhBalanceRequest(environment, token, actNo) {
  return {
    url: `${NH_DATA_BASE[environment]}/krstock/inquiry/v1/balance`,
    init: { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ Input_0: { act_no: actNo } }) }
  };
}

// 토스증권 Open API 계좌·보유종목·환율 조회: GET /api/v1/accounts, /api/v1/holdings, /api/v1/exchange-rate
export function tossAccountsRequest(token) {
  return {
    url: `${BASE.toss.real}/api/v1/accounts`,
    init: { method: "GET", headers: { Authorization: `Bearer ${token}` } }
  };
}
export function tossHoldingsRequest(token, accountSeq) {
  return {
    url: `${BASE.toss.real}/api/v1/holdings`,
    init: { method: "GET", headers: { Authorization: `Bearer ${token}`, "X-Tossinvest-Account": String(accountSeq) } }
  };
}
export function tossExchangeRateRequest(token) {
  return {
    url: `${BASE.toss.real}/api/v1/exchange-rate`,
    init: { method: "GET", headers: { Authorization: `Bearer ${token}` } }
  };
}
export function tossBuyingPowerRequest(token, accountSeq, currency = "KRW") {
  const query = new URLSearchParams({ currency });
  return {
    url: `${BASE.toss.real}/api/v1/buying-power?${query}`,
    init: { method: "GET", headers: { Authorization: `Bearer ${token}`, "X-Tossinvest-Account": String(accountSeq) } }
  };
}

// LS증권 OpenAPI 주식잔고2(t0424): POST /stock/accno
export function lsBalanceRequest(environment, token, ctsExpcode = "", trCont = "N") {
  return {
    url: `${BASE.ls[environment]}/stock/accno`,
    init: {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        authorization: `Bearer ${token}`,
        tr_cd: "t0424",
        tr_cont: trCont,
        tr_cont_key: ""
      },
      body: JSON.stringify({
        t0424InBlock: { prcgb: "1", chegb: "2", dangb: "0", charge: "1", cts_expcode: ctsExpcode }
      })
    }
  };
}

// 메리츠증권 Open API 예수금·국내/해외 보유종목 조회 (조회 전용, 앱키 계좌 바인딩)
export function meritzDepositRequest(token, mac) {
  return {
    url: `${BASE.meritz.real}/accounts/v1/me/deposit`,
    init: { method: "GET", headers: { authorization: `Bearer ${token}`, mac_address: mac } }
  };
}
export function meritzHoldingsRequest(token, mac) {
  return {
    url: `${BASE.meritz.real}/accounts/v1/me/holdings`,
    init: { method: "GET", headers: { authorization: `Bearer ${token}`, mac_address: mac } }
  };
}
export function meritzOverseasHoldingsRequest(token, mac) {
  return {
    url: `${BASE.meritz.real}/accounts/v1/me/overseas/holdings`,
    init: { method: "GET", headers: { authorization: `Bearer ${token}`, mac_address: mac } }
  };
}

// KB증권 Open API 보유주식 조회(SSQM1801): POST /api/v1/ssqm1801
export function kbBalanceRequest(creds, token, trCont = "", nxtKey = "") {
  const dataBody = { acnt_no: creds.cano, prdt_cd: creds.productCode, inq_clsf: "0", mkt_tm_ccd: "1" };
  if (nxtKey) dataBody.nxt_key = nxtKey;
  return {
    url: `${BASE.kb.real}/api/v1/ssqm1801`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ dataHeader: { tr_cd: "SSQM1801", tr_cont: trCont }, dataBody })
    }
  };
}

// 4사 기간별 매수/매도 체결내역 조회 (조회 전용)
export function kisExecutionsRequest(environment, creds, token, startYmd, endYmd, fk100 = "", nk100 = "", trCont = "") {
  const query = new URLSearchParams({
    CANO: creds.cano,
    ACNT_PRDT_CD: creds.productCode,
    INQR_STRT_DT: startYmd,
    INQR_END_DT: endYmd,
    SLL_BUY_DVSN_CD: "00",
    INQR_DVSN: "00",
    PDNO: "",
    CCLD_DVSN: "01",
    ORD_GNO_BRNO: "",
    ODNO: "",
    INQR_DVSN_3: "00",
    INQR_DVSN_1: "",
    CTX_AREA_FK100: fk100,
    CTX_AREA_NK100: nk100,
    EXCG_ID_DVSN_CD: "ALL"
  });
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    authorization: `Bearer ${token}`,
    appkey: creds.appKey,
    appsecret: creds.appSecret,
    tr_id: environment === "real" ? "TTTC0081R" : "VTTC0081R",
    custtype: "P"
  };
  if (trCont) headers.tr_cont = trCont;
  return { url: `${BASE.kis[environment]}/uapi/domestic-stock/v1/trading/inquire-daily-ccld?${query}`, init: { method: "GET", headers } };
}
export function kiwoomExecutionsRequest(environment, token, startYmd, endYmd) {
  return {
    url: `${BASE.kiwoom[environment]}/api/dostk/acnt`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=UTF-8", authorization: `Bearer ${token}`, "api-id": "kt00015" },
      body: JSON.stringify({ strt_dt: startYmd, end_dt: endYmd, tp: "3", gds_tp: "1", dmst_stex_tp: "KRX" })
    }
  };
}
export function nhExecutionsRequest(environment, token, actNo, startYmd, endYmd) {
  return {
    url: `${NH_DATA_BASE[environment]}/common/inquiry/v1/totalTransaction`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ Input_0: { act_no: actNo, strt_dt: startYmd, end_dt: endYmd, trd_tp: "03" } })
    }
  };
}
export function tossTransactionsRequest(token, accountSeq, fromDate, toDate) {
  const query = new URLSearchParams({ transactionTypes: "BUY,SELL", from: fromDate, to: toDate, limit: "100" });
  return {
    url: `${BASE.toss.real}/api/v1/transactions?${query}`,
    init: { method: "GET", headers: { Authorization: `Bearer ${token}`, "X-Tossinvest-Account": String(accountSeq) } }
  };
}

// 배당/분배금 조회 요청 (조회 전용: KIS CTRGA011R, NH rightsHeld, 토스 DIVIDEND)
export function kisPeriodRightsRequest(creds, token, startYmd, endYmd, fk100 = "", nk100 = "", trCont = "") {
  const query = new URLSearchParams({
    INQR_DVSN: "03",
    CANO: creds.cano,
    ACNT_PRDT_CD: creds.productCode,
    INQR_STRT_DT: startYmd,
    INQR_END_DT: endYmd,
    CUST_RNCNO25: "",
    HMID: "",
    RGHT_TYPE_CD: "",
    PDNO: "",
    PRDT_TYPE_CD: "",
    CTX_AREA_FK100: fk100,
    CTX_AREA_NK100: nk100
  });
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    authorization: `Bearer ${token}`,
    appkey: creds.appKey,
    appsecret: creds.appSecret,
    tr_id: "CTRGA011R",
    custtype: "P"
  };
  if (trCont) headers.tr_cont = trCont;
  return { url: `${BASE.kis.real}/uapi/domestic-stock/v1/trading/period-rights?${query}`, init: { method: "GET", headers } };
}
export function nhRightsHeldRequest(environment, token, actNo, startYmd) {
  return {
    url: `${NH_DATA_BASE[environment]}/krstock/inquiry/v1/rightsHeld`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ Input_0: { sta_dt: startYmd, act_no: actNo, rit_tp_cd: "" } })
    }
  };
}
export function tossDividendsRequest(token, accountSeq, fromDate, toDate) {
  const query = new URLSearchParams({ transactionTypes: "DIVIDEND", from: fromDate, to: toDate, limit: "100" });
  return {
    url: `${BASE.toss.real}/api/v1/transactions?${query}`,
    init: { method: "GET", headers: { Authorization: `Bearer ${token}`, "X-Tossinvest-Account": String(accountSeq) } }
  };
}

const kstTime = digits => {
  const d = String(digits ?? "").replace(/\D/g, "");
  return d.length === 14 ? Date.parse(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${d.slice(8, 10)}:${d.slice(10, 12)}:${d.slice(12, 14)}+09:00`) : NaN;
};
export function parseToken(broker, body, now) {
  const token = broker === "kiwoom" ? (body?.return_code === 0 ? body.token : null) : body?.access_token;
  if (typeof token !== "string" || !token) return null;
  let expiresAt = broker === "kis" ? kstTime(body.access_token_token_expired) : broker === "kiwoom" ? kstTime(body.expires_dt) : NaN;
  if (!Number.isFinite(expiresAt)) expiresAt = now + (Number(body.expires_in) > 0 ? Number(body.expires_in) : 86400) * 1000;
  return { token, expiresAt };
}

class BrokerError extends Error {}
const won = v => `${Number(v).toLocaleString("ko-KR")}원`;
const hostOf = url => new URL(url).host;
function describe(status, body, text) {
  const parts = [`HTTP ${status}`];
  for (const k of ["error_code", "error", "msg_cd", "rt_cd", "return_code", "rsp_cd"]) if (body?.[k] !== undefined && body[k] !== "" && typeof body[k] !== "object") parts.push(`${k} ${body[k]}`);
  const message = body?.error_description ?? body?.msg1 ?? body?.return_msg ?? body?.rsp_msg ?? body?.message;
  if (message) parts.push(String(message));
  else if (!body && text.trim()) parts.push(text.trim().slice(0, 300));
  return parts.join(" · ");
}

export function maskAccount(cano, productCode) { return cano ? `****${cano.slice(-4)}-${productCode}` : null; }

export function createSettings({ db, fetch: fetchImpl = globalThis.fetch, secrets = Bun.secrets, now = () => Date.now() }) {
  const tokens = new Map();
  const busy = new Set();
  let cachedUsd = { rate: null, fetchedAt: 0 };
  async function liveUsdKrw() {
    if (cachedUsd.rate && now() - cachedUsd.fetchedAt < 10 * 60 * 1000) return cachedUsd.rate;
    for (const url of ["https://open.er-api.com/v6/latest/USD", "https://api.frankfurter.app/latest?from=USD&to=KRW"]) {
      try {
        const r = await fetchImpl(url, { method: "GET", signal: AbortSignal.timeout(4000) });
        if (!r.ok) continue;
        const body = await r.json();
        const rate = Number(body?.rates?.KRW);
        if (Number.isFinite(rate) && rate > 500 && rate < 5000) {
          cachedUsd = { rate: Math.round(rate * 100) / 100, fetchedAt: now() };
          return cachedUsd.rate;
        }
      } catch {}
    }
    return null;
  }
  const rowOf = id => db.query("SELECT * FROM broker_connections WHERE broker=?").get(id);
  const connection = row => row ? { status: row.status, environment: row.environment, environmentLabel: ENVIRONMENTS[row.environment], accountMasked: row.accountMasked, checkedAt: row.checkedAt, message: row.message } : { status: "none" };
  const tokenKey = (id, environment, creds) => `${id}:${id === "nh" ? "real" : environment}:${creds.appKey}`;
  const scrub = (text, creds) => [creds.appKey, creds.appSecret, creds.cano, ...[...tokens.values()].map(t => t.token)]
    .filter(v => typeof v === "string" && v.length >= 4)
    .flatMap(v => [v, encodeURIComponent(v)])
    .reduce((s, v) => s.split(v).join("***"), String(text));

  async function call({ url, init }, label) {
    let response;
    try { response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }); }
    catch (e) { throw new BrokerError(`${label} 실패 · ${hostOf(url)} ${e.name === "TimeoutError" ? `응답 없음 (${TIMEOUT_MS / 1000}초)` : `연결 오류: ${e.message}`}`); }
    const text = await response.text();
    let body = null;
    try { body = JSON.parse(text); } catch {}
    return { response, body, text };
  }

  async function persistToken(id, key, issued) {
    try { await secrets.set({ service: SERVICE, name: `token:${id}`, value: JSON.stringify({ key, ...issued }) }); } catch {}
  }
  async function loadPersistedToken(id, key) {
    try {
      const saved = JSON.parse(await secrets.get({ service: SERVICE, name: `token:${id}` }) ?? "null");
      if (saved && saved.key === key && typeof saved.token === "string" && Number(saved.expiresAt) - now() > REUSE_MARGIN_MS) {
        return { token: saved.token, expiresAt: Number(saved.expiresAt) };
      }
    } catch {}
    return null;
  }
  async function clearToken(id, environment, creds) {
    tokens.delete(tokenKey(id, environment, creds));
    try { await secrets.delete({ service: SERVICE, name: `token:${id}` }); } catch {}
  }
  function isTokenExpired(id, response, body) {
    if (response.status === 401) return true;
    if (id === "kis") {
      const code = String(body?.msg_cd || body?.error_code || "");
      const msg = String(body?.msg1 || body?.error_description || "");
      if (code === "EGW00123" || /만료.*token|token.*만료/i.test(msg)) return true;
    }
    if (id === "meritz" && ["EGW00121", "EGW00123"].includes(String(body?.rsp_cd || ""))) return true;
    if (id === "kiwoom" && body?.return_code === 8005) return true;
    return false;
  }

  async function token(id, environment, creds, steps, { forceRefresh = false, persist = true } = {}) {
    const key = tokenKey(id, environment, creds);
    if (!forceRefresh) {
      let cached = tokens.get(key);
      if (!cached || cached.expiresAt - now() <= REUSE_MARGIN_MS) {
        const persisted = await loadPersistedToken(id, key);
        if (persisted) { cached = persisted; tokens.set(key, persisted); }
      }
      if (cached && cached.expiresAt - now() > REUSE_MARGIN_MS) {
        steps.push({ label: "접근토큰", detail: "저장된 유효 토큰을 다시 사용", expiresAt: cached.expiresAt, reused: true });
        return cached.token;
      }
    }
    const { response, body, text } = await call(tokenRequest(id, environment, creds), "접근토큰 발급");
    const issued = response.ok ? parseToken(id, body, now()) : null;
    if (!issued) throw new BrokerError(`접근토큰 발급 실패 · ${describe(response.status, body, text)}`);
    tokens.set(key, issued);
    if (persist) await persistToken(id, key, issued);
    steps.push({ label: "접근토큰 발급", detail: forceRefresh ? "만료 후 자동 재발급 성공" : "성공", expiresAt: issued.expiresAt, reused: false });
    return issued.token;
  }

  async function callAuthed(id, environment, creds, accessTokenRef, buildReq, label, steps, persist = true) {
    let res = await call(buildReq(accessTokenRef.value), label);
    if (isTokenExpired(id, res.response, res.body)) {
      await clearToken(id, environment, creds);
      try {
        accessTokenRef.value = await token(id, environment, creds, steps, { forceRefresh: true, persist });
        res = await call(buildReq(accessTokenRef.value), label);
      } catch {}
    }
    return res;
  }

  async function verify(id, environment, creds, persist = true) {
    const steps = [];
    let accountMasked = maskAccount(creds.cano, creds.productCode);
    const tokRef = { value: await token(id, environment, creds, steps, { persist }) };
    if (id === "kis") {
      const { response, body, text } = await callAuthed(id, environment, creds, tokRef, t => kisBalanceRequest(environment, creds, t), "주식잔고조회", steps, persist);
      if (!response.ok || body?.rt_cd !== "0") throw new BrokerError(`주식잔고조회 실패 · ${describe(response.status, body, text)}`);
      const rows = Array.isArray(body.output1) ? body.output1.filter(r => Number(r.hldg_qty) > 0) : [];
      const sum = Array.isArray(body.output2) ? body.output2[0] : body.output2;
      const parts = [`보유 ${rows.length}종목${["M", "F"].includes(response.headers.get("tr_cont")) ? " (첫 페이지, 다음 페이지 있음)" : ""}`];
      if (sum?.dnca_tot_amt !== undefined) parts.push(`예수금총금액 ${won(sum.dnca_tot_amt)}`);
      if (sum?.tot_evlu_amt !== undefined) parts.push(`총평가금액 ${won(sum.tot_evlu_amt)}`);
      steps.push({ label: "주식잔고조회", detail: parts.join(" · ") });
    } else if (id === "toss") {
      const { response, body, text } = await callAuthed(id, environment, creds, tokRef, t => tossAccountsRequest(t), "계좌 목록 조회", steps, persist);
      if (!response.ok || !Array.isArray(body?.result)) throw new BrokerError(`계좌 목록 조회 실패 · ${describe(response.status, body, text)}`);
      const chosen = body.result.find(a => a.accountType === "BROKERAGE") || body.result[0];
      if (chosen?.accountNo) accountMasked = `****${String(chosen.accountNo).slice(-4)}`;
      steps.push({ label: "계좌 조회", detail: `연동 계좌 ${body.result.length}개${accountMasked ? ` (${accountMasked})` : ""}` });
    } else if (id === "ls") {
      const { response, body, text } = await callAuthed(id, environment, creds, tokRef, t => lsBalanceRequest(environment, t), "주식잔고2(t0424) 조회", steps, persist);
      if (!response.ok || (body?.rsp_cd && body.rsp_cd !== "00000")) throw new BrokerError(`주식잔고 조회 실패 · ${describe(response.status, body, text)}`);
      const list = Array.isArray(body?.t0424OutBlock1) ? body.t0424OutBlock1.filter(r => Number(r.janqty) > 0) : [];
      steps.push({ label: "주식잔고2(t0424)", detail: `보유 ${list.length}종목` });
    } else if (id === "meritz") {
      const mac = localMacAddress();
      const { response, body, text } = await callAuthed(id, environment, creds, tokRef, t => meritzDepositRequest(t, mac), "예수금 조회", steps, persist);
      const okCodes = ["0000", "0001", "5620", "5762", "5766", "5820", "5822"];
      if (!response.ok || (body?.rsp_cd && !okCodes.includes(String(body.rsp_cd)))) throw new BrokerError(`예수금 조회 실패 · ${describe(response.status, body, text)}`);
      const d = body?.data || {};
      const cash = d.d2_aft_tfam ?? d.tfam;
      steps.push({ label: "예수금 조회", detail: cash !== undefined ? `예수금 ${won(cash)}` : "계좌 연결 확인 완료" });
    } else if (id === "kb") {
      const { response, body, text } = await callAuthed(id, environment, creds, tokRef, t => kbBalanceRequest(creds, t), "보유주식 조회(SSQM1801)", steps, persist);
      const rspCd = String(body?.dataHeader?.rsp_cd ?? "");
      if (!response.ok || (rspCd && rspCd !== "00000")) throw new BrokerError(`보유주식 조회 실패 · ${describe(response.status, body?.dataHeader || body, text)}`);
      const list = Array.isArray(body?.dataBody?.list) ? body.dataBody.list.filter(r => Number(r.hld_qty) > 0) : [];
      steps.push({ label: "보유주식 조회", detail: `보유 ${list.length}종목` });
    }
    return { steps, accountMasked };
  }

  async function guarded(id, task) {
    if (!byId[id]) throw new Error("지원하지 않는 증권사입니다.");
    if (busy.has(id)) throw new Error("이미 연결을 확인하고 있습니다. 결과를 기다려 주세요.");
    busy.add(id);
    try { return await task(byId[id]); } finally { busy.delete(id); }
  }
  const stamp = () => new Date(now()).toISOString();
  const saveRow = (id, environment, accountMasked, status, message) => db.query(`INSERT INTO broker_connections(broker,environment,accountMasked,status,checkedAt,message) VALUES(?,?,?,?,?,?)
    ON CONFLICT(broker) DO UPDATE SET environment=excluded.environment,accountMasked=excluded.accountMasked,status=excluded.status,checkedAt=excluded.checkedAt,message=excluded.message`).run(id, environment, accountMasked, status, stamp(), message);

  function readInput(broker, raw) {
    if (!raw || typeof raw !== "object") throw new Error("입력값을 확인하세요.");
    const environment = raw.environment;
    if (!ENVIRONMENTS[environment]) throw new Error("환경(실전/모의)을 선택하세요.");
    if (broker.environments && !broker.environments.includes(environment)) throw new Error(`${broker.name}은 실전 환경만 지원합니다.`);
    const creds = {};
    for (const field of broker.fields) {
      const value = typeof raw[field.name] === "string" ? raw[field.name].trim() : "";
      if (!value || value.length > 512 || /\s/.test(value)) throw new Error(`${field.label}: 공백 없이 입력하세요.`);
      if (field.pattern && !new RegExp(`^${field.pattern}$`).test(value)) throw new Error(`${field.label}: 숫자 ${field.pattern.match(/\d+/)[0]}자리로 입력하세요.`);
      creds[field.name] = value;
    }
    return { environment, creds };
  }

  const serviceApi = {
    list() {
      return { brokers: BROKERS.map(b => ({ ...b, connection: connection(rowOf(b.id)) })), environments: ENVIRONMENTS };
    },
    async publicIp() {
      for (const url of ["https://api.ipify.org?format=json", "https://ifconfig.me/ip"]) {
        try {
          const r = await fetchImpl(url, { method: "GET", signal: AbortSignal.timeout(4000) });
          if (!r.ok) continue;
          const text = (await r.text()).trim();
          let ip = text;
          if (text.startsWith("{")) { try { ip = String(JSON.parse(text).ip || "").trim(); } catch {} }
          if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip) || /^[0-9a-fA-F:]+$/.test(ip)) return { ip };
        } catch {}
      }
      throw new Error("현재 공인 IP를 확인하지 못했습니다. 인터넷 연결을 확인하세요.");
    },
    test(id, raw) {
      return guarded(id, async broker => {
        const { environment, creds } = readInput(broker, raw);
        let verified;
        try { verified = await verify(id, environment, creds, false); }
        catch (e) { throw new Error(scrub(e.message, creds)); }
        try { await secrets.set({ service: SERVICE, name: `broker:${id}`, value: JSON.stringify(creds) }); }
        catch (e) { throw new Error(scrub(`연결은 확인했지만 키를 자격 증명 관리자에 저장하지 못했습니다 · ${e.message}`, creds)); }
        const activeKey = tokenKey(id, environment, creds);
        for (const key of tokens.keys()) if (key.startsWith(`${id}:`) && key !== activeKey) tokens.delete(key);
        const activeTok = tokens.get(activeKey);
        if (activeTok) await persistToken(id, activeKey, activeTok);
        saveRow(id, environment, verified.accountMasked, "connected", null);
        return { connection: connection(rowOf(id)), steps: verified.steps };
      });
    },
    check(id) {
      return guarded(id, async () => {
        const row = rowOf(id);
        if (!row) throw new Error("저장된 연결이 없습니다. 연결하기로 먼저 연결하세요.");
        let creds;
        try { creds = JSON.parse(await secrets.get({ service: SERVICE, name: `broker:${id}` }) ?? "null"); }
        catch (e) { throw new Error(`자격 증명 관리자를 읽지 못했습니다 · ${e.message}`); }
        if (!creds) {
          saveRow(id, row.environment, row.accountMasked, "error", "자격 증명 관리자에 저장된 키가 없습니다. 키 변경으로 다시 연결하세요.");
          throw new Error(rowOf(id).message);
        }
        try {
          const verified = await verify(id, row.environment, creds);
          saveRow(id, row.environment, verified.accountMasked || row.accountMasked, "connected", null);
          return { connection: connection(rowOf(id)), steps: verified.steps };
        } catch (e) {
          const message = scrub(e.message, creds);
          saveRow(id, row.environment, row.accountMasked, "error", message);
          throw new Error(message);
        }
      });
    },
    disconnect(id) {
      return guarded(id, async () => {
        try { await secrets.delete({ service: SERVICE, name: `broker:${id}` }); }
        catch (e) { throw new Error(`자격 증명 관리자에서 키를 지우지 못했습니다 · ${e.message}`); }
        try { await secrets.delete({ service: SERVICE, name: `token:${id}` }); } catch {}
        for (const key of tokens.keys()) if (key.startsWith(`${id}:`)) tokens.delete(key);
        db.query("DELETE FROM broker_connections WHERE broker=?").run(id);
        return { connection: connection(null) };
      });
    },
    sync(id) {
      return guarded(id, async broker => {
        const row = rowOf(id);
        if (!row) throw new Error("저장된 연결이 없습니다. 먼저 연결하기를 완료하세요.");
        let creds;
        try { creds = JSON.parse(await secrets.get({ service: SERVICE, name: `broker:${id}` }) ?? "null"); }
        catch (e) { throw new Error(`자격 증명 관리자를 읽지 못했습니다 · ${e.message}`); }
        if (!creds) {
          saveRow(id, row.environment, row.accountMasked, "error", "자격 증명 관리자에 저장된 키가 없습니다. 키 변경으로 다시 연결하세요.");
          throw new Error(rowOf(id).message);
        }
        const steps = [];
        try {
          const tokRef = { value: await token(id, row.environment, creds, steps) };
          const items = [];
          const cashItems = [];
          let accountLabel = `API ${ENVIRONMENTS[row.environment]}`;
          let syncedUsdRate = null;

          if (id === "kis") {
            accountLabel = `API ${ENVIRONMENTS[row.environment]} (${maskAccount(creds.cano, creds.productCode)})`;
            let fk = "", nk = "", trCont = "";
            for (let page = 0; page < 5; page++) {
              const { response, body, text } = await callAuthed(id, row.environment, creds, tokRef, t => kisBalanceRequest(row.environment, creds, t, fk, nk, trCont), "주식잔고조회", steps);
              if (!response.ok || body?.rt_cd !== "0") throw new BrokerError(`주식잔고조회 실패 · ${describe(response.status, body, text)}`);
              if (page === 0) {
                const sum = Array.isArray(body.output2) ? body.output2[0] : body.output2;
                const rawCash = [sum?.prvs_rcdl_excc_amt, sum?.dnca_tot_amt].find(v => v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v)));
                if (rawCash !== undefined) {
                  cashItems.push({
                    externalKey: `kis:KRW:${maskAccount(creds.cano, creds.productCode)}`,
                    name: `원화 예수금 (${accountLabel})`,
                    currency: "KRW",
                    balance: Math.max(0, Number(rawCash))
                  });
                }
              }
              for (const r of (Array.isArray(body.output1) ? body.output1 : [])) {
                const qty = Number(r.hldg_qty);
                if (qty > 0) {
                  items.push({
                    symbol: String(r.pdno || "").trim(),
                    name: String(r.prdt_name || r.pdno || "").trim(),
                    quantity: qty,
                    avgPrice: Number(r.pchs_avg_pric) || Number(r.prpr) || 1,
                    currentPrice: Number(r.prpr) || Number(r.pchs_avg_pric) || 1,
                    currency: "KRW",
                    fxRate: 1
                  });
                }
              }
              const nextCont = response.headers.get("tr_cont");
              fk = String(body.ctx_area_fk100 || "").trim();
              nk = String(body.ctx_area_nk100 || "").trim();
              if (!["M", "F"].includes(nextCont) || (!fk && !nk)) break;
              trCont = "N";
            }
          } else if (id === "kiwoom") {
            const { response, body, text } = await callAuthed(id, row.environment, creds, tokRef, t => kiwoomBalanceRequest(row.environment, t), "계좌평가잔고조회", steps);
            if (!response.ok || (body?.return_code !== undefined && body.return_code !== 0)) {
              throw new BrokerError(`계좌평가잔고조회 실패 · ${describe(response.status, body, text)}`);
            }
            const explicitCash = [body?.d2_entra, body?.entr, body?.dnca_tot_amt].find(v => v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v)));
            let krwCash = explicitCash !== undefined ? Number(explicitCash) : null;
            if (krwCash === null && body?.prsm_dpst_aset_amt !== undefined && body?.tot_evlt_amt !== undefined) {
              const diff = Number(body.prsm_dpst_aset_amt) - Number(body.tot_evlt_amt);
              if (Number.isFinite(diff)) krwCash = Math.max(0, diff);
            }
            if (krwCash !== null && Number.isFinite(krwCash)) {
              cashItems.push({
                externalKey: `kiwoom:KRW:${row.environment}`,
                name: `원화 예수금 (${accountLabel})`,
                currency: "KRW",
                balance: Math.max(0, krwCash)
              });
            }
            const list = Array.isArray(body?.acnt_evlt_remn_indv_tot) ? body.acnt_evlt_remn_indv_tot : [];
            for (const r of list) {
              const qty = Number(r.rmnd_qty);
              if (qty > 0) {
                const symbol = String(r.stk_cd || "").trim().replace(/^A/, "");
                items.push({
                  symbol,
                  name: String(r.stk_nm || symbol).trim(),
                  quantity: qty,
                  avgPrice: Math.abs(Number(r.pur_pric)) || Math.abs(Number(r.cur_prc)) || 1,
                  currentPrice: Math.abs(Number(r.cur_prc)) || Math.abs(Number(r.pur_pric)) || 1,
                  currency: "KRW",
                  fxRate: 1
                });
              }
            }
          } else if (id === "nh") {
            const acctRes = await callAuthed(id, row.environment, creds, tokRef, t => nhAccountListRequest(row.environment, t), "계좌목록조회", steps);
            if (!acctRes.response.ok || !Array.isArray(acctRes.body?.Output_0)) {
              throw new BrokerError(`계좌목록조회 실패 · ${describe(acctRes.response.status, acctRes.body, acctRes.text)}`);
            }
            const wantTypes = row.environment === "mock" ? ["03"] : ["01", "02"];
            const chosen = acctRes.body.Output_0.find(a => wantTypes.includes(String(a.acct_type))) || acctRes.body.Output_0[0];
            if (!chosen?.acct_no) throw new BrokerError("조회 가능한 NH 계좌를 찾지 못했습니다.");
            const balRes = await callAuthed(id, row.environment, creds, tokRef, t => nhBalanceRequest(row.environment, t, chosen.acct_no), "국내주식잔고조회", steps);
            if (!balRes.response.ok || !Array.isArray(balRes.body?.Output_1)) {
              throw new BrokerError(`국내주식잔고조회 실패 · ${describe(balRes.response.status, balRes.body, balRes.text)}`);
            }
            const maskedNh = chosen.acct_no.length >= 4 ? `****${chosen.acct_no.slice(-4)}` : "API";
            accountLabel = `API ${ENVIRONMENTS[row.environment]} (${maskedNh})`;
            const out0 = Array.isArray(balRes.body?.Output_0) ? balRes.body.Output_0[0] : balRes.body?.Output_0;
            const rawNhCash = [out0?.dnca_tot_amt, out0?.d2_dps, out0?.dps, out0?.dnca, out0?.tot_dps_amt].find(v => v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v)));
            if (rawNhCash !== undefined) {
              cashItems.push({
                externalKey: `nh:KRW:${maskedNh}`,
                name: `원화 예수금 (${accountLabel})`,
                currency: "KRW",
                balance: Math.max(0, Number(rawNhCash))
              });
            }
            for (const r of balRes.body.Output_1) {
              const qty = Number(r.hld_qty ?? r.bal_qty);
              if (qty > 0) {
                const symbol = String(r.isu_no || r.stk_cd || "").trim().replace(/^A/, "");
                items.push({
                  symbol,
                  name: String(r.isu_nm || r.stk_nm || symbol).trim(),
                  quantity: qty,
                  avgPrice: Number(r.avr_buy_prc ?? r.pchs_avg_prc) || Number(r.cur_prc) || 1,
                  currentPrice: Number(r.cur_prc) || Number(r.avr_buy_prc ?? r.pchs_avg_prc) || 1,
                  currency: "KRW",
                  fxRate: 1
                });
              }
            }
          } else if (id === "toss") {
            const acctRes = await callAuthed(id, row.environment, creds, tokRef, t => tossAccountsRequest(t), "계좌 목록 조회", steps);
            if (!acctRes.response.ok || !Array.isArray(acctRes.body?.result)) {
              throw new BrokerError(`계좌 목록 조회 실패 · ${describe(acctRes.response.status, acctRes.body, acctRes.text)}`);
            }
            const chosen = acctRes.body.result.find(a => a.accountType === "BROKERAGE") || acctRes.body.result[0];
            if (!chosen?.accountSeq) throw new BrokerError("조회 가능한 토스증권 계좌를 찾지 못했습니다.");
            const holdRes = await callAuthed(id, row.environment, creds, tokRef, t => tossHoldingsRequest(t, chosen.accountSeq), "보유 주식 조회", steps);
            if (!holdRes.response.ok || !holdRes.body?.result) {
              throw new BrokerError(`보유 주식 조회 실패 · ${describe(holdRes.response.status, holdRes.body, holdRes.text)}`);
            }
            const rawItems = Array.isArray(holdRes.body.result.items) ? holdRes.body.result.items : [];
            let usdRate = 1430;
            try {
              const fxRes = await callAuthed(id, row.environment, creds, tokRef, t => tossExchangeRateRequest(t), "환율 조회", steps);
              const parsedRate = Number(fxRes.body?.result?.rate || fxRes.body?.result?.midRate);
              if (fxRes.response.ok && parsedRate > 0) {
                usdRate = parsedRate;
                syncedUsdRate = parsedRate;
              }
            } catch {}
            if (!syncedUsdRate) {
              const pubFx = await liveUsdKrw();
              if (pubFx) { usdRate = pubFx; syncedUsdRate = pubFx; }
            }
            const maskedToss = chosen.accountNo ? `****${String(chosen.accountNo).slice(-4)}` : "API";
            accountLabel = `API 실전 (${maskedToss})`;
            for (const cur of ["KRW", "USD"]) {
              try {
                const bpRes = await callAuthed(id, row.environment, creds, tokRef, t => tossBuyingPowerRequest(t, chosen.accountSeq, cur), "매수가능금액 조회", steps);
                if (bpRes.response.ok) {
                  const rawBp = [bpRes.body?.result?.cashBuyingPower, bpRes.body?.result?.deposit, bpRes.body?.result?.amount].find(v => v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v)));
                  if (rawBp !== undefined) {
                    cashItems.push({
                      externalKey: `toss:${cur}:${maskedToss}`,
                      name: `${cur === "USD" ? "외화 예수금" : "원화 예수금"} (${accountLabel})`,
                      currency: cur,
                      balance: Math.max(0, Number(rawBp))
                    });
                  }
                }
              } catch {}
            }
            for (const r of rawItems) {
              const qty = Number(r.quantity);
              if (qty > 0) {
                const symbol = String(r.symbol || "").trim();
                const currency = (r.currency === "USD" || r.marketCountry === "US") ? "USD" : "KRW";
                items.push({
                  symbol,
                  name: String(r.name || symbol).trim(),
                  quantity: qty,
                  avgPrice: Number(r.averagePurchasePrice) || Number(r.lastPrice) || 1,
                  currentPrice: Number(r.lastPrice) || Number(r.averagePurchasePrice) || 1,
                  currency,
                  fxRate: currency === "USD" ? usdRate : 1
                });
              }
            }
          } else if (id === "ls") {
            let cts = "", trCont = "N";
            for (let page = 0; page < 5; page++) {
              const { response, body, text } = await callAuthed(id, row.environment, creds, tokRef, t => lsBalanceRequest(row.environment, t, cts, trCont), "주식잔고2(t0424) 조회", steps);
              if (!response.ok || (body?.rsp_cd && body.rsp_cd !== "00000")) throw new BrokerError(`주식잔고 조회 실패 · ${describe(response.status, body, text)}`);
              if (page === 0) {
                const out = body?.t0424OutBlock || {};
                const rawLsCash = [out.sunamt1, out.sunamt].find(v => v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v)));
                if (rawLsCash !== undefined) {
                  cashItems.push({
                    externalKey: `ls:KRW:${row.environment}`,
                    name: `원화 예수금 (${accountLabel})`,
                    currency: "KRW",
                    balance: Math.max(0, Number(rawLsCash))
                  });
                }
              }
              for (const r of (Array.isArray(body?.t0424OutBlock1) ? body.t0424OutBlock1 : [])) {
                const qty = Number(r.janqty);
                if (qty > 0) {
                  const symbol = String(r.expcode || "").trim().replace(/^A/, "");
                  const curP = Math.abs(Number(r.price)) || 0;
                  const avgP = Number(r.pamt) > 0 ? Number(r.pamt) : (Number(r.mamt) > 0 ? Number(r.mamt) / qty : curP);
                  items.push({
                    symbol,
                    name: String(r.hname || symbol).trim(),
                    quantity: qty,
                    avgPrice: avgP || curP || 1,
                    currentPrice: curP || avgP || 1,
                    currency: "KRW",
                    fxRate: 1
                  });
                }
              }
              const nextCont = response.headers.get("tr_cont");
              cts = String(body?.t0424OutBlock?.cts_expcode || "").trim();
              if (nextCont !== "Y" || !cts) break;
              trCont = "Y";
            }
          } else if (id === "meritz") {
            const mac = localMacAddress();
            const okCodes = ["0000", "0001", "5620", "5762", "5766", "5820", "5822"];
            const depRes = await callAuthed(id, row.environment, creds, tokRef, t => meritzDepositRequest(t, mac), "예수금 조회", steps);
            if (!depRes.response.ok || (depRes.body?.rsp_cd && !okCodes.includes(String(depRes.body.rsp_cd)))) {
              throw new BrokerError(`예수금 조회 실패 · ${describe(depRes.response.status, depRes.body, depRes.text)}`);
            }
            const dep = depRes.body?.data || {};
            const rawMeritzCash = [dep.d2_aft_tfam, dep.tfam].find(v => v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v)));
            if (rawMeritzCash !== undefined) {
              cashItems.push({
                externalKey: `meritz:KRW:real`,
                name: `원화 예수금 (${accountLabel})`,
                currency: "KRW",
                balance: Math.max(0, Number(rawMeritzCash))
              });
            }
            const domRes = await callAuthed(id, row.environment, creds, tokRef, t => meritzHoldingsRequest(t, mac), "국내 보유종목 조회", steps);
            if (!domRes.response.ok || (domRes.body?.rsp_cd && !okCodes.includes(String(domRes.body.rsp_cd)))) {
              throw new BrokerError(`국내 보유종목 조회 실패 · ${describe(domRes.response.status, domRes.body, domRes.text)}`);
            }
            for (const r of (Array.isArray(domRes.body?.data) ? domRes.body.data : [])) {
              const qty = Number(r.rmnd_qty);
              if (qty > 0) {
                const symbol = String(r.iscd || "").trim().replace(/^A/, "");
                items.push({
                  symbol,
                  name: String(r.isnm || symbol).trim(),
                  quantity: qty,
                  avgPrice: Number(r.byng_unpr) || Number(r.psnt_prc) || 1,
                  currentPrice: Number(r.psnt_prc) || Number(r.byng_unpr) || 1,
                  currency: "KRW",
                  fxRate: 1
                });
              }
            }
            try {
              const ovsRes = await callAuthed(id, row.environment, creds, tokRef, t => meritzOverseasHoldingsRequest(t, mac), "해외 보유종목 조회", steps);
              if (ovsRes.response.ok && (!ovsRes.body?.rsp_cd || okCodes.includes(String(ovsRes.body.rsp_cd)))) {
                for (const r of (Array.isArray(ovsRes.body?.data) ? ovsRes.body.data : [])) {
                  const qty = Number(r.rmnd_dqty ?? r.rmnd_qty);
                  if (qty > 0) {
                    const symbol = String(r.ovrs_stck_symb_iscd || r.iscd || "").trim();
                    const currency = String(r.crcd || "USD").toUpperCase() === "KRW" ? "KRW" : "USD";
                    const exrt = Number(r.exrt) > 0 ? Number(r.exrt) : null;
                    if (exrt && !syncedUsdRate && currency === "USD") syncedUsdRate = exrt;
                    items.push({
                      symbol,
                      name: String(r.isnm || symbol).trim(),
                      quantity: qty,
                      avgPrice: Number(r.avrg_unpr) || Number(r.psnt_prc) || 1,
                      currentPrice: Number(r.psnt_prc) || Number(r.avrg_unpr) || 1,
                      currency,
                      fxRate: currency === "USD" ? (exrt || syncedUsdRate || 1315) : 1
                    });
                  }
                }
              }
            } catch {}
          } else if (id === "kb") {
            accountLabel = `API 실전 (${maskAccount(creds.cano, creds.productCode)})`;
            let trCont = "", nxtKey = "";
            for (let page = 0; page < 5; page++) {
              const { response, body, text } = await callAuthed(id, row.environment, creds, tokRef, t => kbBalanceRequest(creds, t, trCont, nxtKey), "보유주식 조회(SSQM1801)", steps);
              const rspCd = String(body?.dataHeader?.rsp_cd ?? "");
              if (!response.ok || (rspCd && rspCd !== "00000")) throw new BrokerError(`보유주식 조회 실패 · ${describe(response.status, body?.dataHeader || body, text)}`);
              const dbBody = body?.dataBody || {};
              if (page === 0 && dbBody.dncl !== undefined && dbBody.dncl !== null && String(dbBody.dncl).trim() !== "" && Number.isFinite(Number(dbBody.dncl))) {
                cashItems.push({
                  externalKey: `kb:KRW:${maskAccount(creds.cano, creds.productCode)}`,
                  name: `원화 예수금 (${accountLabel})`,
                  currency: "KRW",
                  balance: Math.max(0, Number(dbBody.dncl))
                });
              }
              for (const r of (Array.isArray(dbBody.list) ? dbBody.list : [])) {
                const qty = Number(r.hld_qty);
                if (qty > 0) {
                  const symbol = String(r.is_cd || "").trim().replace(/^A/, "");
                  const avgP = Number(r.pchs_unpr) || (Number(r.pchs_amt) > 0 ? Number(r.pchs_amt) / qty : 0);
                  const curP = Number(r.cur_prc) || (Number(r.evlu_amt) > 0 ? Number(r.evlu_amt) / qty : avgP);
                  items.push({
                    symbol,
                    name: String(r.is_nm || symbol).trim(),
                    quantity: qty,
                    avgPrice: avgP || curP || 1,
                    currentPrice: curP || avgP || 1,
                    currency: "KRW",
                    fxRate: 1
                  });
                }
              }
              nxtKey = String(dbBody.nxt_key || "").trim();
              if (body?.dataHeader?.tr_cont !== "Y" || !nxtKey) break;
              trCont = "Y";
            }
          }

          if (!syncedUsdRate) syncedUsdRate = await liveUsdKrw();
          const kstDate = new Date(now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
          const syncResult = syncBrokerHoldings(db, {
            brokerName: broker.name === "NH투자증권 나무" ? "NH 나무" : broker.name,
            accountName: accountLabel,
            items,
            cashItems,
            asOf: kstDate,
            syncedAt: stamp(),
            usdRate: syncedUsdRate
          });
          saveRow(id, row.environment, row.accountMasked, "connected", null);
          return { connection: connection(rowOf(id)), sync: syncResult, steps };
        } catch (e) {
          const message = scrub(e.message, creds);
          saveRow(id, row.environment, row.accountMasked, "error", message);
          throw new Error(message);
        }
      });
    },
    async syncAll() {
      const rows = db.query("SELECT broker FROM broker_connections").all();
      if (!rows.length) throw new Error("연결된 증권사가 없습니다. 설정에서 먼저 증권사를 연결하세요.");
      const { autoTradeSync } = getTradeSyncConfig(db);
      const { autoDividendSync } = getDividendSyncConfig(db);
      const results = [];
      let totalSynced = 0, totalTradesInserted = 0, totalDividendsInserted = 0;
      for (const r of rows) {
        const name = byId[r.broker]?.name || r.broker;
        try {
          const res = await serviceApi.sync(r.broker);
          totalSynced += res.sync.syncedCount;
          let tradesInserted = 0, dividendsInserted = 0;
          if (autoTradeSync) {
            try {
              const tRes = await serviceApi.syncTrades(r.broker);
              tradesInserted = tRes.inserted || 0;
              totalTradesInserted += tradesInserted;
            } catch {}
          }
          if (autoDividendSync) {
            try {
              const dRes = await serviceApi.syncDividends(r.broker);
              dividendsInserted = dRes.inserted || 0;
              totalDividendsInserted += dividendsInserted;
            } catch {}
          }
          results.push({ broker: r.broker, name, ok: true, syncedCount: res.sync.syncedCount, totalValueKrw: res.sync.totalValueKrw, cashSyncedKrw: res.sync.cashSyncedKrw || 0, tradesInserted, dividendsInserted });
        } catch (e) {
          results.push({ broker: r.broker, name, ok: false, error: e.message });
        }
      }
      const okCount = results.filter(r => r.ok).length;
      if (!okCount) throw new Error(results.map(r => `${r.name}: ${r.error}`).join(" / "));
      return { ok: true, syncedAt: stamp(), okCount, totalBrokers: rows.length, totalSynced, totalTradesInserted, totalDividendsInserted, results };
    },
    syncTrades(id) {
      return guarded(id, async broker => {
        const row = rowOf(id);
        if (!row) throw new Error("저장된 연결이 없습니다. 먼저 연결하기를 완료하세요.");
        if (["ls", "meritz", "kb"].includes(id)) {
          return { broker: id, brokerName: broker.name, inserted: 0, buyCount: 0, sellCount: 0, totalCount: 0, fetched: 0, unsupported: true, note: `${broker.name} 체결내역 자동 수집은 추후 지원 예정입니다.`, syncedAt: stamp() };
        }
        let creds;
        try { creds = JSON.parse(await secrets.get({ service: SERVICE, name: `broker:${id}` }) ?? "null"); }
        catch (e) { throw new Error(`자격 증명 관리자를 읽지 못했습니다 · ${e.message}`); }
        if (!creds) throw new Error("자격 증명 관리자에 저장된 키가 없습니다. 키 변경으로 다시 연결하세요.");
        const { tradeSyncDays } = getTradeSyncConfig(db);
        const endMs = now() + 9 * 3600 * 1000;
        const startMs = endMs - (tradeSyncDays - 1) * 86400 * 1000;
        const toIso = ms => new Date(ms).toISOString().slice(0, 10);
        const startIso = toIso(startMs), endIso = toIso(endMs);
        const startYmd = startIso.replaceAll("-", ""), endYmd = endIso.replaceAll("-", "");
        const ymdToIso = s => { const d = String(s || "").replace(/\D/g, ""); return d.length >= 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : ""; };
        const steps = [];
        try {
          const tokRef = { value: await token(id, row.environment, creds, steps) };
          const rows = [];
          let accountLabel = `API ${ENVIRONMENTS[row.environment]}`;

          if (id === "kis") {
            accountLabel = `API ${ENVIRONMENTS[row.environment]} (${maskAccount(creds.cano, creds.productCode)})`;
            let fk = "", nk = "", trCont = "";
            for (let page = 0; page < 5; page++) {
              const { response, body, text } = await callAuthed(id, row.environment, creds, tokRef, t => kisExecutionsRequest(row.environment, creds, t, startYmd, endYmd, fk, nk, trCont), "체결내역조회", steps);
              if (!response.ok || body?.rt_cd !== "0") throw new BrokerError(`체결내역조회 실패 · ${describe(response.status, body, text)}`);
              for (const r of (Array.isArray(body.output1) ? body.output1 : [])) {
                const qty = Number(r.tot_ccld_qty);
                const price = Number(r.avg_prvs) || (qty > 0 && Number(r.tot_ccld_amt) > 0 ? Number(r.tot_ccld_amt) / qty : 0);
                const side = r.sll_buy_dvsn_cd === "01" ? "sell" : r.sll_buy_dvsn_cd === "02" ? "buy" : null;
                const dt = ymdToIso(r.ord_dt);
                if (qty > 0 && price > 0 && side && dt) {
                  const symbol = String(r.pdno || "").trim();
                  rows.push({
                    externalId: `kis:${dt}:${r.odno || ""}:${side}:${symbol}:${qty}:${price}`,
                    date: dt,
                    side,
                    symbol,
                    name: String(r.prdt_name || symbol).trim(),
                    quantity: qty,
                    price,
                    fee: 0,
                    currency: "KRW",
                    fxRate: 1
                  });
                }
              }
              const nextCont = response.headers.get("tr_cont");
              fk = String(body.ctx_area_fk100 || "").trim();
              nk = String(body.ctx_area_nk100 || "").trim();
              if (!["M", "F"].includes(nextCont) || (!fk && !nk)) break;
              trCont = "N";
            }
          } else if (id === "kiwoom") {
            const { response, body, text } = await callAuthed(id, row.environment, creds, tokRef, t => kiwoomExecutionsRequest(row.environment, t, startYmd, endYmd), "위탁종합거래내역조회", steps);
            if (!response.ok || (body?.return_code !== undefined && body.return_code !== 0)) {
              throw new BrokerError(`위탁종합거래내역조회 실패 · ${describe(response.status, body, text)}`);
            }
            const list = Array.isArray(body?.trst_ovrl_trde_prps_array) ? body.trst_ovrl_trde_prps_array : [];
            for (const r of list) {
              const tpNm = String(r.trde_tp_nm || r.io_tp_nm || "");
              const side = tpNm.includes("매도") ? "sell" : tpNm.includes("매수") ? "buy" : null;
              const qty = Math.abs(Number(r.trde_qty_jwa_cnt ?? r.qty));
              const price = Math.abs(Number(r.trde_unit ?? r.pric));
              const dt = ymdToIso(r.trde_dt);
              if (qty > 0 && price > 0 && side && dt) {
                const symbol = String(r.stk_cd || "").trim().replace(/^A/, "");
                rows.push({
                  externalId: `kiwoom:${dt}:${r.trde_no || ""}:${side}:${symbol}:${qty}:${price}`,
                  date: dt,
                  side,
                  symbol,
                  name: String(r.stk_nm || symbol).trim(),
                  quantity: qty,
                  price,
                  fee: Math.abs(Number(r.cmsn ?? 0)) + Math.abs(Number(r.trde_tax ?? 0)),
                  currency: "KRW",
                  fxRate: 1
                });
              }
            }
          } else if (id === "nh") {
            const acctRes = await callAuthed(id, row.environment, creds, tokRef, t => nhAccountListRequest(row.environment, t), "계좌목록조회", steps);
            if (!acctRes.response.ok || !Array.isArray(acctRes.body?.Output_0)) {
              throw new BrokerError(`계좌목록조회 실패 · ${describe(acctRes.response.status, acctRes.body, acctRes.text)}`);
            }
            const wantTypes = row.environment === "mock" ? ["03"] : ["01", "02"];
            const chosen = acctRes.body.Output_0.find(a => wantTypes.includes(String(a.acct_type))) || acctRes.body.Output_0[0];
            if (!chosen?.acct_no) throw new BrokerError("조회 가능한 NH 계좌를 찾지 못했습니다.");
            const trRes = await callAuthed(id, row.environment, creds, tokRef, t => nhExecutionsRequest(row.environment, t, chosen.acct_no, startYmd, endYmd), "종합거래내역조회", steps);
            if (!trRes.response.ok) throw new BrokerError(`종합거래내역조회 실패 · ${describe(trRes.response.status, trRes.body, trRes.text)}`);
            const maskedNh = chosen.acct_no.length >= 4 ? `****${chosen.acct_no.slice(-4)}` : "API";
            accountLabel = `API ${ENVIRONMENTS[row.environment]} (${maskedNh})`;
            const list = Array.isArray(trRes.body?.Output_1) ? trRes.body.Output_1 : Array.isArray(trRes.body?.Output_0) ? trRes.body.Output_0 : [];
            for (const r of list) {
              const tpNm = String(r.trd_nm || r.trd_tp_nm || "");
              const side = tpNm.includes("매도") ? "sell" : tpNm.includes("매수") ? "buy" : null;
              const qty = Math.abs(Number(r.trd_qty ?? r.qty));
              const price = Math.abs(Number(r.trd_prc ?? r.trd_uprc));
              const dt = ymdToIso(r.trd_dt);
              if (qty > 0 && price > 0 && side && dt) {
                const symbol = String(r.isu_no || r.stk_cd || "").trim().replace(/^A/, "");
                rows.push({
                  externalId: `nh:${dt}:${r.trd_no || ""}:${side}:${symbol}:${qty}:${price}`,
                  date: dt,
                  side,
                  symbol,
                  name: String(r.isu_nm || r.stk_nm || symbol).trim(),
                  quantity: qty,
                  price,
                  fee: Math.abs(Number(r.cmsn ?? 0)) + Math.abs(Number(r.tax ?? 0)),
                  currency: "KRW",
                  fxRate: 1
                });
              }
            }
          } else if (id === "toss") {
            const acctRes = await callAuthed(id, row.environment, creds, tokRef, t => tossAccountsRequest(t), "계좌 목록 조회", steps);
            if (!acctRes.response.ok || !Array.isArray(acctRes.body?.result)) {
              throw new BrokerError(`계좌 목록 조회 실패 · ${describe(acctRes.response.status, acctRes.body, acctRes.text)}`);
            }
            const chosen = acctRes.body.result.find(a => a.accountType === "BROKERAGE") || acctRes.body.result[0];
            if (!chosen?.accountSeq) throw new BrokerError("조회 가능한 토스증권 계좌를 찾지 못했습니다.");
            const txRes = await callAuthed(id, row.environment, creds, tokRef, t => tossTransactionsRequest(t, chosen.accountSeq, startIso, endIso), "거래내역 조회", steps);
            if (!txRes.response.ok || !txRes.body?.result) {
              throw new BrokerError(`거래내역 조회 실패 · ${describe(txRes.response.status, txRes.body, txRes.text)}`);
            }
            const maskedToss = chosen.accountNo ? `****${String(chosen.accountNo).slice(-4)}` : "API";
            accountLabel = `API 실전 (${maskedToss})`;
            const list = Array.isArray(txRes.body.result.transactions) ? txRes.body.result.transactions : [];
            for (const r of list) {
              if (r.isCancellation) continue;
              const side = r.transactionType === "SELL" ? "sell" : r.transactionType === "BUY" ? "buy" : null;
              const qty = Number(r.quantity);
              const price = Number(r.filledPrice);
              const dt = String(r.transactionTime || r.settlementDate || "").slice(0, 10);
              const symbol = String(r.symbol || r.isinCode || "").trim();
              if (qty > 0 && price > 0 && side && /^\d{4}-\d{2}-\d{2}$/.test(dt) && symbol) {
                const currency = r.currency === "USD" || r.marketCountry === "US" ? "USD" : "KRW";
                const fee = (Number(r.commission) || 0) + (Number(r.tax) || 0);
                const fxRate = currency === "USD" ? (Number(r.exchangeRate) || 1430) : 1;
                rows.push({
                  externalId: `toss:${r.transactionTime || dt}:${side}:${symbol}:${qty}:${price}`,
                  date: dt,
                  side,
                  symbol,
                  name: String(r.name || symbol).trim(),
                  quantity: qty,
                  price,
                  fee,
                  currency,
                  fxRate
                });
              }
            }
          }

          return upsertBrokerExecutions(db, {
            broker: id,
            brokerName: broker.name === "NH투자증권 나무" ? "NH 나무" : broker.name,
            accountName: accountLabel,
            rows,
            syncedAt: stamp()
          });
        } catch (e) {
          throw new Error(scrub(e.message, creds));
        }
      });
    },
    async syncTradesAll() {
      const rows = db.query("SELECT broker FROM broker_connections").all();
      if (!rows.length) throw new Error("연결된 증권사가 없습니다. 설정에서 먼저 증권사를 연결하세요.");
      const results = [];
      let totalInserted = 0, totalBuy = 0, totalSell = 0;
      for (const r of rows) {
        const name = byId[r.broker]?.name || r.broker;
        try {
          const res = await serviceApi.syncTrades(r.broker);
          totalInserted += res.inserted;
          totalBuy += res.buyCount;
          totalSell += res.sellCount;
          results.push({ broker: r.broker, name, ok: true, ...res });
        } catch (e) {
          results.push({ broker: r.broker, name, ok: false, error: e.message });
        }
      }
      const okCount = results.filter(r => r.ok).length;
      if (!okCount) throw new Error(results.map(r => `${r.name}: ${r.error}`).join(" / "));
      return { ok: true, syncedAt: stamp(), okCount, totalBrokers: rows.length, totalInserted, totalBuy, totalSell, results };
    },
    syncDividends(id) {
      return guarded(id, async broker => {
        const row = rowOf(id);
        if (!row) throw new Error("저장된 연결이 없습니다. 먼저 연결하기를 완료하세요.");
        if (["kiwoom", "ls", "meritz", "kb"].includes(id)) {
          return { broker: id, brokerName: broker.name, inserted: 0, insertedNetKrw: 0, fetched: 0, unsupported: true, note: `${broker.name} 배당 전용 API 자동 수집은 미지원입니다. 수동 입력을 사용하세요.`, syncedAt: stamp() };
        }
        if (id === "kis" && row.environment !== "real") {
          return { broker: id, brokerName: broker.name, inserted: 0, insertedNetKrw: 0, fetched: 0, unsupported: true, note: "한투 기간별계좌권리현황조회(CTRGA011R)는 실전 환경에서만 지원됩니다.", syncedAt: stamp() };
        }
        let creds;
        try { creds = JSON.parse(await secrets.get({ service: SERVICE, name: `broker:${id}` }) ?? "null"); }
        catch (e) { throw new Error(`자격 증명 관리자를 읽지 못했습니다 · ${e.message}`); }
        if (!creds) throw new Error("자격 증명 관리자에 저장된 키가 없습니다. 키 변경으로 다시 연결하세요.");
        const { dividendSyncDays } = getDividendSyncConfig(db);
        const endMs = now() + 9 * 3600 * 1000;
        const startMs = endMs - (dividendSyncDays - 1) * 86400 * 1000;
        const toIso = ms => new Date(ms).toISOString().slice(0, 10);
        const startIso = toIso(startMs), endIso = toIso(endMs);
        const startYmd = startIso.replaceAll("-", ""), endYmd = endIso.replaceAll("-", "");
        const ymdToIso = s => { const d = String(s || "").replace(/\D/g, ""); return d.length >= 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : ""; };
        const steps = [];
        try {
          const tokRef = { value: await token(id, row.environment, creds, steps) };
          const rows = [];
          let accountLabel = `API ${ENVIRONMENTS[row.environment]}`;

          if (id === "kis") {
            accountLabel = `API ${ENVIRONMENTS[row.environment]} (${maskAccount(creds.cano, creds.productCode)})`;
            let fk = "", nk = "", trCont = "";
            for (let page = 0; page < 5; page++) {
              const { response, body, text } = await callAuthed(id, row.environment, creds, tokRef, t => kisPeriodRightsRequest(creds, t, startYmd, endYmd, fk, nk, trCont), "기간별권리현황조회", steps);
              if (!response.ok || body?.rt_cd !== "0") throw new BrokerError(`배당 권리현황 조회 실패 · ${describe(response.status, body, text)}`);
              const list = Array.isArray(body.output) ? body.output : Array.isArray(body.output1) ? body.output1 : [];
              for (const r of list) {
                const gross = Number(r.last_alct_amt);
                const tax = Number(r.tax_amt) || 0;
                const dt = ymdToIso(r.cash_dfrm_dt || r.bass_dt);
                const symbol = String(r.shtn_pdno || r.pdno || "").trim().replace(/^A/, "");
                if (gross > 0 && dt && symbol) {
                  rows.push({
                    externalId: `kis:${dt}:${r.rght_type_cd || ""}:${symbol}:${gross}:${tax}`,
                    date: dt,
                    symbol,
                    name: String(r.prdt_name || symbol).trim(),
                    gross,
                    tax,
                    currency: "KRW",
                    fxRate: 1
                  });
                }
              }
              const nextCont = response.headers.get("tr_cont");
              fk = String(body.ctx_area_fk100 || "").trim();
              nk = String(body.ctx_area_nk100 || "").trim();
              if (!["M", "F"].includes(nextCont) || (!fk && !nk)) break;
              trCont = "N";
            }
          } else if (id === "nh") {
            const acctRes = await callAuthed(id, row.environment, creds, tokRef, t => nhAccountListRequest(row.environment, t), "계좌목록조회", steps);
            if (!acctRes.response.ok || !Array.isArray(acctRes.body?.Output_0)) {
              throw new BrokerError(`계좌목록조회 실패 · ${describe(acctRes.response.status, acctRes.body, acctRes.text)}`);
            }
            const wantTypes = row.environment === "mock" ? ["03"] : ["01", "02"];
            const chosen = acctRes.body.Output_0.find(a => wantTypes.includes(String(a.acct_type))) || acctRes.body.Output_0[0];
            if (!chosen?.acct_no) throw new BrokerError("조회 가능한 NH 계좌를 찾지 못했습니다.");
            const divRes = await callAuthed(id, row.environment, creds, tokRef, t => nhRightsHeldRequest(row.environment, t, chosen.acct_no, startYmd), "권리보유현황조회", steps);
            if (!divRes.response.ok) throw new BrokerError(`배당 권리현황 조회 실패 · ${describe(divRes.response.status, divRes.body, divRes.text)}`);
            const maskedNh = chosen.acct_no.length >= 4 ? `****${chosen.acct_no.slice(-4)}` : "API";
            accountLabel = `API ${ENVIRONMENTS[row.environment]} (${maskedNh})`;
            const list = Array.isArray(divRes.body?.Output_1) ? divRes.body.Output_1 : [];
            for (const r of list) {
              const tp = String(r.rit_tp_cd || "");
              const gross = Number(r.rit_aloc_amt);
              const dt = ymdToIso(r.aloc_amt_pym_dt || r.bse_dt);
              const symbol = String(r.iem_cd || "").trim().replace(/^A/, "");
              if (["01", "07", "17"].includes(tp) && gross > 0 && dt && symbol) {
                rows.push({
                  externalId: `nh:${dt}:${tp}:${symbol}:${gross}`,
                  date: dt,
                  symbol,
                  name: String(r.iem_nm || symbol).trim(),
                  gross,
                  tax: 0,
                  currency: "KRW",
                  fxRate: 1
                });
              }
            }
          } else if (id === "toss") {
            const acctRes = await callAuthed(id, row.environment, creds, tokRef, t => tossAccountsRequest(t), "계좌 목록 조회", steps);
            if (!acctRes.response.ok || !Array.isArray(acctRes.body?.result)) {
              throw new BrokerError(`계좌 목록 조회 실패 · ${describe(acctRes.response.status, acctRes.body, acctRes.text)}`);
            }
            const chosen = acctRes.body.result.find(a => a.accountType === "BROKERAGE") || acctRes.body.result[0];
            if (!chosen?.accountSeq) throw new BrokerError("조회 가능한 토스증권 계좌를 찾지 못했습니다.");
            const txRes = await callAuthed(id, row.environment, creds, tokRef, t => tossDividendsRequest(t, chosen.accountSeq, startIso, endIso), "배당 내역 조회", steps);
            if (!txRes.response.ok || !txRes.body?.result) {
              throw new BrokerError(`배당 내역 조회 실패 · ${describe(txRes.response.status, txRes.body, txRes.text)}`);
            }
            const maskedToss = chosen.accountNo ? `****${String(chosen.accountNo).slice(-4)}` : "API";
            accountLabel = `API 실전 (${maskedToss})`;
            const list = Array.isArray(txRes.body.result.transactions) ? txRes.body.result.transactions : [];
            let fallbackUsd = null;
            for (const r of list) {
              if (r.isCancellation || r.transactionType !== "DIVIDEND") continue;
              const gross = Number(r.amount);
              const tax = Number(r.tax) || 0;
              const dt = String(r.settlementDate || r.transactionTime || "").slice(0, 10);
              const symbol = String(r.symbol || r.isinCode || "").trim();
              if (gross > 0 && /^\d{4}-\d{2}-\d{2}$/.test(dt) && symbol) {
                const currency = r.currency === "USD" || r.marketCountry === "US" ? "USD" : "KRW";
                let fxRate = 1;
                if (currency === "USD") {
                  fxRate = Number(r.exchangeRate) || 0;
                  if (!fxRate) {
                    if (!fallbackUsd) fallbackUsd = (await liveUsdKrw()) || 1315;
                    fxRate = fallbackUsd;
                  }
                }
                rows.push({
                  externalId: `toss:${r.transactionTime || dt}:${symbol}:${gross}:${tax}`,
                  date: dt,
                  symbol,
                  name: String(r.name || symbol).trim(),
                  gross,
                  tax,
                  currency,
                  fxRate
                });
              }
            }
          }

          return upsertBrokerDividends(db, {
            broker: id,
            brokerName: broker.name === "NH투자증권 나무" ? "NH 나무" : broker.name,
            accountName: accountLabel,
            rows,
            syncedAt: stamp()
          });
        } catch (e) {
          throw new Error(scrub(e.message, creds));
        }
      });
    },
    async syncDividendsAll() {
      const rows = db.query("SELECT broker FROM broker_connections").all();
      if (!rows.length) throw new Error("연결된 증권사가 없습니다. 설정에서 먼저 증권사를 연결하세요.");
      const results = [];
      let totalInserted = 0, totalNetKrw = 0;
      for (const r of rows) {
        const name = byId[r.broker]?.name || r.broker;
        try {
          const res = await serviceApi.syncDividends(r.broker);
          totalInserted += res.inserted || 0;
          totalNetKrw += res.insertedNetKrw || 0;
          results.push({ broker: r.broker, name, ok: true, ...res });
        } catch (e) {
          results.push({ broker: r.broker, name, ok: false, error: e.message });
        }
      }
      const okCount = results.filter(r => r.ok).length;
      if (!okCount) throw new Error(results.map(r => `${r.name}: ${r.error}`).join(" / "));
      return { ok: true, syncedAt: stamp(), okCount, totalBrokers: rows.length, totalInserted, totalNetKrw, results };
    }
  };
  return serviceApi;
}
