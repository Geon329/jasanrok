import { mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { openDb, AS_OF, START } from "../db.js";
import { BROKERS, ENVIRONMENTS } from "../brokers.js";

const root = resolve(import.meta.dir, "..");
const out = join(root, "docs");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "samples"), { recursive: true });

// 1. Export compact seed data straight from the real SQLite seed
const db = openDb(":memory:");
const accounts = db.query("SELECT * FROM accounts ORDER BY id").all();
const instruments = db.query("SELECT * FROM instruments ORDER BY id").all();
const trades = db.query("SELECT * FROM trades ORDER BY id").all();
const dividends = db.query("SELECT * FROM dividends ORDER BY id").all();
const cashAccounts = db.query("SELECT * FROM cash_accounts ORDER BY id").all();
const fxRows = db.query("SELECT date, rate FROM fx_rates WHERE currency='USD' ORDER BY date").all();
const dates = fxRows.map(r => r.date);
const fxUsd = fxRows.map(r => r.rate);
const prices = {};
for (const i of instruments) {
  prices[String(i.id)] = db.query("SELECT close FROM daily_prices WHERE instrumentId=? ORDER BY date").all(i.id).map(r => r.close);
}
db.close();

writeFileSync(join(out, "demo-seed.json"), JSON.stringify({
  asOf: AS_OF,
  start: START,
  accounts,
  instruments,
  trades,
  dividends,
  cashAccounts,
  dates,
  fxUsd,
  prices,
  brokers: BROKERS,
  environments: ENVIRONMENTS
}));

// 2. Copy static assets & inject demo-api.js before app.js in docs/index.html
const indexHtml = readFileSync(join(root, "public", "index.html"), "utf8").replace(
  '<script type="module" src="./app.js"></script>',
  '<script type="module" src="./demo-api.js"></script>\n  <script type="module" src="./app.js"></script>'
);
writeFileSync(join(out, "index.html"), indexHtml);
copyFileSync(join(root, "public", "style.css"), join(out, "style.css"));
copyFileSync(join(root, "public", "app.js"), join(out, "app.js"));
copyFileSync(join(root, "calculations.js"), join(out, "calculations.js"));
copyFileSync(join(root, "scripts", "demo-api.js"), join(out, "demo-api.js"));
for (const name of ["kiwoom.csv", "korea-investment.csv", "nh.csv"]) {
  copyFileSync(join(root, "samples", name), join(out, "samples", name));
}
writeFileSync(join(out, ".nojekyll"), "");

console.log(`Built GitHub Pages bundle in docs/ (${dates.length} days, ${trades.length} trades, ${dividends.length} dividends)`);
