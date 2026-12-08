export function positions(trades) {
  const result = new Map();
  for (const t of [...trades].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    const key = `${t.accountId}:${t.instrumentId}`;
    const p = result.get(key) || { accountId: t.accountId, instrumentId: t.instrumentId, quantity: 0, cost: 0, costKrw: 0, realizedPnlKrw: 0 };
    if (t.side === "buy") {
      p.quantity += t.quantity;
      p.cost += t.quantity * t.price + t.fee;
      p.costKrw += (t.quantity * t.price + t.fee) * t.fxRate;
    } else {
      if (t.quantity > p.quantity + 1e-9) throw new Error(`${t.date}: 매도 수량이 해당 날짜의 보유 수량을 초과합니다.`);
      const fraction = t.quantity / p.quantity;
      const removed = p.costKrw * fraction;
      p.realizedPnlKrw += (t.quantity * t.price - t.fee) * t.fxRate - removed;
      p.cost *= 1 - fraction;
      p.costKrw -= removed;
      p.quantity -= t.quantity;
      if (Math.abs(p.quantity) < 1e-9) p.quantity = p.cost = p.costKrw = 0;
    }
    result.set(key, p);
  }
  return [...result.values()];
}

export function valuePositions(trades, instruments, prices, fx, dividends = []) {
  return positions(trades).map(p => {
    const instrument = instruments.find(i => i.id === p.instrumentId);
    const currentPrice = prices.get(p.instrumentId);
    const fxRate = instrument.currency === "KRW" ? 1 : fx.get(instrument.currency);
    if (!Number.isFinite(currentPrice) || !Number.isFinite(fxRate)) throw new Error("가격 또는 환율이 없습니다.");
    const valueKrw = p.quantity * currentPrice * fxRate;
    const own = dividends.filter(d => d.accountId === p.accountId && d.instrumentId === p.instrumentId);
    return {
      ...p, averagePrice: p.quantity ? p.cost / p.quantity : 0, currentPrice, fxRate, valueKrw,
      unrealizedPnlKrw: valueKrw - p.costKrw,
      unrealizedReturnPct: p.costKrw ? (valueKrw / p.costKrw - 1) * 100 : 0,
      dividendGrossKrw: own.reduce((s, d) => s + d.gross * d.fxRate, 0),
      dividendNetKrw: own.reduce((s, d) => s + (d.gross - d.tax) * d.fxRate, 0)
    };
  });
}

export function totals(holdings, dividends) {
  const summary = Object.fromEntries(["costKrw", "valueKrw", "unrealizedPnlKrw", "realizedPnlKrw"].map(k => [k, holdings.reduce((s, h) => s + h[k], 0)]));
  summary.unrealizedReturnPct = summary.costKrw ? summary.unrealizedPnlKrw / summary.costKrw * 100 : 0;
  summary.dividendGrossKrw = dividends.reduce((s, d) => s + d.gross * d.fxRate, 0);
  summary.dividendNetKrw = dividends.reduce((s, d) => s + (d.gross - d.tax) * d.fxRate, 0);
  return summary;
}

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted) quoted = false;
      else if (!cell) quoted = true;
      else throw new Error("CSV 따옴표 위치가 올바르지 않습니다.");
    } else if (c === "," && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (quoted) throw new Error("CSV 따옴표가 닫히지 않았습니다.");
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw new Error("헤더와 최소 1개 거래 행이 필요합니다.");
  const header = rows.shift();
  if (new Set(header).size !== header.length) throw new Error("중복된 CSV 열 이름입니다.");
  return rows.map((values, index) => {
    if (values.length !== header.length) throw new Error(`${index + 2}행: 열 개수가 다릅니다.`);
    return Object.fromEntries(header.map((h, i) => [h, values[i]]));
  });
}
