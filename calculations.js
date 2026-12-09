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

const CAL_PRIORITY = { maturity: 0, bond: 1, dividend: 2, savings: 3, trade: 4 };

export function buildCalendarEvents(stateData) {
  if (!stateData) return [];
  const asOf = stateData.asOf || "";
  const accounts = stateData.accounts || [];
  const instruments = stateData.instruments || [];
  const accountMap = new Map(accounts.map(a => [a.id, a]));
  const instMap = new Map(instruments.map(i => [i.id, i]));
  const apiAcctIds = new Set(accounts.filter(a => /^API\s/.test(a.name || "")).map(a => a.id));

  const fmtNum = (v, d = 0) => Number(v).toLocaleString("ko-KR", { maximumFractionDigits: d, minimumFractionDigits: d });
  const fmtMoney = (v, cur) => cur === "KRW" ? `${fmtNum(v)}원` : `$${fmtNum(v, 2)}`;
  const fmtQty = (q, assetClass) => assetClass === "채권" ? `${fmtNum(q)}좌` : `${fmtNum(q, q % 1 ? 2 : 0)}주`;

  const events = [];

  for (const t of (stateData.trades || [])) {
    if (stateData.dataMode === "live" && apiAcctIds.has(t.accountId)) continue;
    const acct = accountMap.get(t.accountId);
    const inst = instMap.get(t.instrumentId);
    if (!acct || !inst || !t.date) continue;
    const isBuy = t.side === "buy";
    const amountKrw = (t.quantity * t.price + (isBuy ? t.fee : -t.fee)) * t.fxRate;
    events.push({
      id: `trade:${t.id}`,
      date: t.date,
      category: "trade",
      subtype: t.side,
      badge: isBuy ? "매수" : "매도",
      title: `${inst.name} ${isBuy ? "매수" : "매도"}`,
      subtitle: `${acct.broker} · ${acct.name} · ${fmtQty(t.quantity, inst.assetClass)} × ${fmtMoney(t.price, inst.currency)}`,
      amountKrw,
      direction: isBuy ? "out" : "in",
      status: t.date <= asOf ? "done" : "scheduled",
      link: "#trades"
    });
  }

  for (const x of (stateData.apiExecutions || [])) {
    if (!x.date) continue;
    const isBuy = x.side === "buy";
    const amountKrw = x.quantity * x.price * x.fxRate + (isBuy ? 1 : -1) * (x.fee || 0) * x.fxRate;
    events.push({
      id: `exec:${x.id}`,
      date: x.date,
      category: "trade",
      subtype: x.side,
      badge: isBuy ? "매수" : "매도",
      title: `${x.name} ${isBuy ? "매수" : "매도"}`,
      subtitle: `${x.brokerName} · ${x.accountName} · ${fmtQty(x.quantity, "주식")} × ${fmtMoney(x.price, x.currency)}`,
      amountKrw,
      direction: isBuy ? "out" : "in",
      status: x.date <= asOf ? "done" : "scheduled",
      link: "#trades"
    });
  }

  for (const d of (stateData.dividends || [])) {
    const acct = accountMap.get(d.accountId);
    const inst = instMap.get(d.instrumentId);
    if (!acct || !inst || !d.date) continue;
    events.push({
      id: `div:${d.id}`,
      date: d.date,
      category: "dividend",
      subtype: "dividend",
      badge: "배당",
      title: `${inst.name} 배당금`,
      subtitle: `${acct.broker} · ${acct.name} · 세전 ${fmtMoney(d.gross, inst.currency)}`,
      amountKrw: (d.gross - d.tax) * d.fxRate,
      direction: "in",
      status: d.date <= asOf ? "done" : "scheduled",
      link: "#dividends"
    });
  }

  for (const c of (stateData.cashHoldings || [])) {
    if (c.category !== "deposit" && c.category !== "installment") continue;
    if (c.category === "deposit" && c.startDate) {
      events.push({
        id: `sav-open:${c.id}`,
        date: c.startDate,
        category: "savings",
        subtype: "deposit_open",
        badge: "예금 가입",
        title: `${c.name} 가입`,
        subtitle: `${c.institution} · 연 ${fmtNum(c.rate, 2)}% · 만기 ${(c.maturityDate || "").replaceAll("-", ".")}`,
        amountKrw: c.balanceKrw,
        direction: "out",
        status: c.startDate <= asOf ? "done" : "scheduled",
        link: "#banking"
      });
    }
    if (c.category === "installment" && Array.isArray(c.schedule)) {
      for (const s of c.schedule) {
        const isFirst = s.round === 1;
        events.push({
          id: `sav-pay:${c.id}:${s.round}`,
          date: s.date,
          category: "savings",
          subtype: isFirst ? "installment_open" : "installment_pay",
          badge: isFirst ? "적금 가입" : "적금 납입",
          title: isFirst ? `${c.name} 가입 (1/${c.totalInstallments}회)` : `${c.name} (${s.round}/${c.totalInstallments}회)`,
          subtitle: `${c.institution} · 누적 ${fmtNum(Math.round(s.cumulativeKrw))}원`,
          amountKrw: s.amountKrw,
          direction: "out",
          status: s.paid ? "done" : "scheduled",
          link: "#banking"
        });
      }
    }
    if (c.maturityDate) {
      events.push({
        id: `mat:${c.id}`,
        date: c.maturityDate,
        category: "maturity",
        subtype: c.category === "deposit" ? "deposit_maturity" : "installment_maturity",
        badge: c.category === "deposit" ? "예금 만기" : "적금 만기",
        title: `${c.name} 만기`,
        subtitle: `${c.institution} · 원금 ${fmtNum(Math.round(c.maturityPrincipalKrw))}원 + 세후이자 ${fmtNum(Math.round(c.maturityInterestNetKrw))}원`,
        amountKrw: c.maturityTotalNetKrw,
        direction: "in",
        status: c.matured ? "done" : "scheduled",
        link: "#banking"
      });
    }
  }

  for (const h of (stateData.holdings || [])) {
    const inst = instMap.get(h.instrumentId);
    const acct = accountMap.get(h.accountId);
    if (!inst || !acct || inst.assetClass !== "채권" || !inst.maturityDate || !(inst.couponMonths > 0)) continue;
    const ownTrades = (stateData.trades || []).filter(t => t.accountId === h.accountId && t.instrumentId === h.instrumentId);
    const firstBuyDate = ownTrades.length ? ownTrades.map(t => t.date).sort()[0] : asOf;
    let cursor = new Date(`${inst.maturityDate}T00:00:00Z`);
    for (let guard = 0; guard < 240; guard++) {
      const d = cursor.toISOString().slice(0, 10);
      if (d < firstBuyDate) break;
      events.push({
        id: `bond-cpn:${h.accountId}:${h.instrumentId}:${d}`,
        date: d,
        category: "bond",
        subtype: "bond_coupon",
        badge: "채권 이자",
        title: `${inst.name} 이자`,
        subtitle: `${acct.broker} · ${acct.name} · 표면 연 ${fmtNum(inst.couponRate, 2)}% (세전)`,
        amountKrw: h.quantity * inst.faceValue * (inst.couponRate / 100) * (inst.couponMonths / 12) * h.fxRate,
        direction: "in",
        status: d <= asOf ? "done" : "scheduled",
        link: "#bonds"
      });
      if (d === inst.maturityDate) {
        events.push({
          id: `bond-mat:${h.accountId}:${h.instrumentId}:${d}`,
          date: d,
          category: "bond",
          subtype: "bond_maturity",
          badge: "채권 만기",
          title: `${inst.name} 만기 상환`,
          subtitle: `${acct.broker} · ${acct.name} · 액면 원금 상환`,
          amountKrw: h.quantity * inst.faceValue * h.fxRate,
          direction: "in",
          status: d <= asOf ? "done" : "scheduled",
          link: "#bonds"
        });
      }
      cursor.setUTCMonth(cursor.getUTCMonth() - inst.couponMonths);
    }
  }

  events.sort((a, b) =>
    a.date.localeCompare(b.date) ||
    ((CAL_PRIORITY[a.category] ?? 9) - (CAL_PRIORITY[b.category] ?? 9)) ||
    a.id.localeCompare(b.id)
  );
  return events;
}
