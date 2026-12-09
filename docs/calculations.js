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

export const TAX_RATES = { normal: 0.154, preferential: 0.095, taxfree: 0 };

const parseUtc = ymd => Date.parse(`${ymd}T00:00:00Z`);
const daysInUtcMonth = (year, month1Based) => new Date(Date.UTC(year, month1Based, 0)).getUTCDate();

export function addMonthsClamped(startYmd, addMonths, targetDay) {
  const [sY, sM, sD] = String(startYmd).split("-").map(Number);
  const day = targetDay ? Number(targetDay) : sD;
  const totalMonths = sY * 12 + (sM - 1) + addMonths;
  const y = Math.floor(totalMonths / 12);
  const m = (totalMonths % 12) + 1;
  const d = Math.min(day, daysInUtcMonth(y, m));
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function calculateSavingsPreview(item, asOf, fxRate = 1) {
  const taxRate = TAX_RATES[item.taxType] ?? 0.154;
  const rate = Number(item.rate) || 0;
  const r = rate / 100;
  const principal = Math.max(0, Number(item.principal) || 0);
  const category = item.category || "checking";
  const fx = Number(fxRate) > 0 ? Number(fxRate) : 1;

  if (category === "checking" || category === "broker_cash") {
    const paidNative = principal;
    const balanceKrw = paidNative * fx;
    return {
      paidNative,
      balanceKrw,
      annualInterestNetKrw: paidNative * r * (1 - taxRate) * fx,
      accruedNetKrw: 0,
      maturityInterestGrossKrw: 0,
      maturityInterestNetKrw: 0,
      maturityPrincipalKrw: balanceKrw,
      maturityTotalNetKrw: balanceKrw,
      daysLeft: null,
      elapsedDays: null,
      totalDays: null,
      progressPct: null,
      matured: false,
      schedule: [],
      paidCount: null,
      totalInstallments: null,
      nextPaymentDate: null
    };
  }

  const startMs = parseUtc(item.startDate);
  const maturityMs = parseUtc(item.maturityDate);
  const asOfMs = parseUtc(asOf);
  if (!Number.isFinite(startMs) || !Number.isFinite(maturityMs) || maturityMs <= startMs || !Number.isFinite(asOfMs)) {
    return {
      paidNative: 0,
      balanceKrw: 0,
      annualInterestNetKrw: 0,
      accruedNetKrw: 0,
      maturityInterestGrossKrw: 0,
      maturityInterestNetKrw: 0,
      maturityPrincipalKrw: 0,
      maturityTotalNetKrw: 0,
      daysLeft: null,
      elapsedDays: 0,
      totalDays: 0,
      progressPct: 0,
      matured: false,
      schedule: [],
      paidCount: category === "installment" ? 0 : null,
      totalInstallments: category === "installment" ? 0 : null,
      nextPaymentDate: null
    };
  }

  const [sY, sM, sD] = item.startDate.split("-").map(Number);
  const [mY, mM, mD] = item.maturityDate.split("-").map(Number);

  if (category === "deposit") {
    const totalDays = Math.max(1, Math.round((maturityMs - startMs) / 86400000));
    const elapsedDays = Math.max(0, Math.min(totalDays, Math.round((asOfMs - startMs) / 86400000)));
    const exactMonths = (mY - sY) * 12 + (mM - sM);
    const useExactMonths = mD === sD && exactMonths >= 1;
    let maturityGrossNative;
    if (item.interestType === "compound") {
      const months = useExactMonths ? exactMonths : totalDays / (365 / 12);
      maturityGrossNative = principal * (Math.pow(1 + r / 12, months) - 1);
    } else {
      maturityGrossNative = useExactMonths
        ? principal * r * (exactMonths / 12)
        : principal * r * (totalDays / 365);
    }
    const maturityNetNative = maturityGrossNative * (1 - taxRate);
    const accruedNetNative = maturityNetNative * (elapsedDays / totalDays);
    const paidNative = principal;
    const balanceKrw = paidNative * fx;
    const maturityPrincipalKrw = principal * fx;
    const maturityInterestGrossKrw = maturityGrossNative * fx;
    const maturityInterestNetKrw = maturityNetNative * fx;
    return {
      paidNative,
      balanceKrw,
      annualInterestNetKrw: 0,
      accruedNetKrw: accruedNetNative * fx,
      maturityInterestGrossKrw,
      maturityInterestNetKrw,
      maturityPrincipalKrw,
      maturityTotalNetKrw: maturityPrincipalKrw + maturityInterestNetKrw,
      daysLeft: Math.round((maturityMs - asOfMs) / 86400000),
      elapsedDays,
      totalDays,
      progressPct: (elapsedDays / totalDays) * 100,
      matured: asOf >= item.maturityDate,
      schedule: [],
      paidCount: null,
      totalInstallments: null,
      nextPaymentDate: null
    };
  }

  // installment (정기적금 - 정액적립식)
  const totalInstallments = Math.max(1, (mY - sY) * 12 + (mM - sM));
  const payDay = item.paymentDay ? Number(item.paymentDay) : sD;
  const schedule = [];
  for (let k = 0; k < totalInstallments; k++) {
    let date = k === 0 ? item.startDate : addMonthsClamped(item.startDate, k, payDay);
    if (date > item.maturityDate) date = item.maturityDate;
    const paid = asOf >= date;
    schedule.push({
      round: k + 1,
      date,
      amountNative: principal,
      amountKrw: principal * fx,
      cumulativeKrw: (k + 1) * principal * fx,
      paid
    });
  }
  const paidCount = schedule.filter(s => s.paid).length;
  const paidNative = principal * paidCount;
  const balanceKrw = paidNative * fx;
  let maturityGrossNative = 0;
  if (item.interestType === "compound") {
    for (let m = 1; m <= totalInstallments; m++) {
      maturityGrossNative += principal * (Math.pow(1 + r / 12, m) - 1);
    }
  } else {
    maturityGrossNative = principal * r * ((totalInstallments * (totalInstallments + 1)) / 2) / 12;
  }
  const maturityNetNative = maturityGrossNative * (1 - taxRate);

  let accruedGrossNative = 0;
  if (asOf >= item.maturityDate && paidCount === totalInstallments) {
    accruedGrossNative = maturityGrossNative;
  } else {
    const effMs = parseUtc(asOf < item.maturityDate ? asOf : item.maturityDate);
    let sum = 0;
    for (const s of schedule) {
      if (!s.paid) continue;
      const heldMonths = Math.max(0, (effMs - parseUtc(s.date)) / (86400000 * (365 / 12)));
      sum += item.interestType === "compound"
        ? principal * (Math.pow(1 + r / 12, heldMonths) - 1)
        : principal * (r / 12) * heldMonths;
    }
    accruedGrossNative = Math.min(maturityGrossNative, sum);
  }

  const maturityPrincipalKrw = principal * totalInstallments * fx;
  const maturityInterestGrossKrw = maturityGrossNative * fx;
  const maturityInterestNetKrw = maturityNetNative * fx;
  return {
    paidNative,
    balanceKrw,
    annualInterestNetKrw: 0,
    accruedNetKrw: accruedGrossNative * (1 - taxRate) * fx,
    maturityInterestGrossKrw,
    maturityInterestNetKrw,
    maturityPrincipalKrw,
    maturityTotalNetKrw: maturityPrincipalKrw + maturityInterestNetKrw,
    daysLeft: Math.round((maturityMs - asOfMs) / 86400000),
    elapsedDays: null,
    totalDays: null,
    progressPct: (paidCount / totalInstallments) * 100,
    matured: asOf >= item.maturityDate,
    schedule,
    paidCount,
    totalInstallments,
    nextPaymentDate: schedule.find(s => !s.paid)?.date || null
  };
}

export function valueCashAccounts(cashAccounts, asOf, fx) {
  return cashAccounts.map(c => {
    const fxRate = c.currency === "KRW" ? 1 : (fx.get(c.currency) ?? 1430);
    return { ...c, fxRate, ...calculateSavingsPreview(c, asOf, fxRate) };
  });
}

export function cashTotals(valuedCash, securitiesValueKrw = 0) {
  const sumBy = (pred, fn) => valuedCash.filter(pred).reduce((s, c) => s + fn(c), 0);
  const checkingKrw = sumBy(c => c.category === "checking", c => c.balanceKrw);
  const brokerCashKrw = sumBy(c => c.category === "broker_cash", c => c.balanceKrw);
  const depositKrw = sumBy(c => c.category === "deposit", c => c.balanceKrw);
  const installmentKrw = sumBy(c => c.category === "installment", c => c.balanceKrw);
  const liquidCashKrw = checkingKrw + brokerCashKrw;
  const savingsKrw = depositKrw + installmentKrw;
  const totalBalanceKrw = liquidCashKrw + savingsKrw;
  const accruedInterestNetKrw = valuedCash.reduce((s, c) => s + c.accruedNetKrw, 0);
  const expectedInterestNetKrw = valuedCash.reduce((s, c) => s + c.maturityInterestNetKrw, 0);
  const maturityTotalNetKrw = sumBy(c => c.category === "deposit" || c.category === "installment", c => c.maturityTotalNetKrw);
  return {
    count: valuedCash.length,
    checkingKrw,
    brokerCashKrw,
    depositKrw,
    installmentKrw,
    liquidCashKrw,
    savingsKrw,
    totalBalanceKrw,
    accruedInterestNetKrw,
    expectedInterestNetKrw,
    maturityTotalNetKrw,
    netWorthKrw: securitiesValueKrw + totalBalanceKrw
  };
}
