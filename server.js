import { openDb, state, mutate, previewCsv, importCsv, seed, setAutoSyncMinutes, setTradeSyncConfig, setDividendSyncConfig } from "./db.js";
import { createSettings } from "./brokers.js";
const assets = {
  "/": "public/index.html", "/app.js": "public/app.js", "/style.css": "public/style.css",
  "/calculations.js": "calculations.js",
  "/samples/kiwoom.csv": "samples/kiwoom.csv",
  "/samples/korea-investment.csv": "samples/korea-investment.csv",
  "/samples/nh.csv": "samples/nh.csv"
};
export function createHandler(db, settings) {
  return async function fetch(req) {
    const url = new URL(req.url);
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return new Response("Forbidden", {status:403});
    try {
      if(url.pathname.startsWith("/api/")) {
        if(req.method!=="GET") {
          const origin=req.headers.get("origin");
          if(origin&&origin!==url.origin) return Response.json({error:"다른 사이트의 요청은 허용하지 않습니다."},{status:403});
          if(!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({error:"JSON 요청이 필요합니다."},{status:415});
        }
        let result;
        const broker=url.pathname.match(/^\/api\/settings\/(kis|kiwoom|nh|toss|ls|meritz|kb)(?:\/(test|check|sync|sync-trades|sync-dividends))?$/);
        if(url.pathname==="/api/state"&&req.method==="GET") result=state(db);
        else if(url.pathname==="/api/settings"&&req.method==="GET") result=settings.list();
        else if(url.pathname==="/api/network/public-ip"&&req.method==="GET") result=await settings.publicIp();
        else if(url.pathname==="/api/settings/sync-all"&&req.method==="POST") result=await settings.syncAll();
        else if(url.pathname==="/api/settings/sync-trades"&&req.method==="POST") result=await settings.syncTradesAll();
        else if(url.pathname==="/api/settings/sync-dividends"&&req.method==="POST") result=await settings.syncDividendsAll();
        else if(url.pathname==="/api/settings/auto-sync"&&req.method==="POST") result=setAutoSyncMinutes(db,(await req.json()).minutes);
        else if(url.pathname==="/api/settings/trade-sync"&&req.method==="POST") result=setTradeSyncConfig(db,await req.json());
        else if(url.pathname==="/api/settings/dividend-sync"&&req.method==="POST") result=setDividendSyncConfig(db,await req.json());
        else if(broker&&req.method==="POST"&&broker[2]==="test") result=await settings.test(broker[1],await req.json());
        else if(broker&&req.method==="POST"&&broker[2]==="check") result=await settings.check(broker[1]);
        else if(broker&&req.method==="POST"&&broker[2]==="sync") result=await settings.sync(broker[1]);
        else if(broker&&req.method==="POST"&&broker[2]==="sync-trades") result=await settings.syncTrades(broker[1]);
        else if(broker&&req.method==="POST"&&broker[2]==="sync-dividends") result=await settings.syncDividends(broker[1]);
        else if(broker&&req.method==="DELETE"&&!broker[2]) result=await settings.disconnect(broker[1]);
        else if(url.pathname==="/api/reset"&&req.method==="POST") {
          if((await req.json()).confirm!=="RESET_FAKE_DATA") throw new Error("초기화 확인이 필요합니다.");
          seed(db); result={ok:true};
        } else if(["/api/import","/api/import/preview"].includes(url.pathname)&&req.method==="POST") {
          const {csv}=await req.json();
          result=url.pathname.endsWith("preview")?previewCsv(db,csv):importCsv(db,csv);
        } else {
          const match=url.pathname.match(/^\/api\/(trades|dividends|cash-accounts)(?:\/(\d+))?$/);
          if(!match||!["POST","PUT","DELETE"].includes(req.method)||(req.method==="POST"&&match[2])||(req.method!=="POST"&&!match[2])) return Response.json({error:"경로를 찾을 수 없습니다."},{status:404});
          result=mutate(db,match[1],req.method,match[2]?Number(match[2]):null,req.method==="DELETE"?null:await req.json());
        }
        return Response.json(result,{headers:{"Cache-Control":"no-store"}});
      }
      if(req.method==="GET"&&assets[url.pathname]) return new Response(Bun.file(`${import.meta.dir}/${assets[url.pathname]}`),{headers:{"Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"}});
      if(url.pathname==="/favicon.ico") return new Response(null,{status:204});
      return new Response("Not found",{status:404});
    } catch(e) { return Response.json({error:e.message},{status:400}); }
  };
}
if(import.meta.main) {
  const db = openDb();
  const settings = createSettings({db});
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: Number(process.env.PORT || 4317),
    maxRequestBodySize: 1100000,
    fetch: createHandler(db, settings)
  });
  let bgRunning = false, lastBgAttempt = 0;
  const runBgSync = async () => {
    if (bgRunning) return;
    const st = state(db);
    const mins = Number(st.autoSyncMinutes || 0);
    if (st.dataMode !== "live" || mins <= 0 || !(st.connectedBrokers > 0)) return;
    const intervalMs = mins * 60 * 1000;
    const lastSynced = st.syncedAt ? Date.parse(st.syncedAt) : 0;
    const nowMs = Date.now();
    if (nowMs - lastSynced < intervalMs) return;
    if (nowMs - lastBgAttempt < Math.max(intervalMs, 5 * 60 * 1000)) return;
    bgRunning = true;
    lastBgAttempt = nowMs;
    try { await settings.syncAll(); } catch {} finally { bgRunning = false; }
  };
  setTimeout(runBgSync, 5000);
  setInterval(runBgSync, 60 * 1000);
  console.log(`READY 자산록 http://127.0.0.1:${server.port}`);
}
