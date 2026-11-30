"use strict";

const Mortgage = (() => {
  const bands = [
    { id: "ideal", name: "最理想", range: "≤ 30%", upper: 0.30 },
    { id: "reasonable", name: "合理", range: "> 30% – 35%", upper: 0.35 },
    { id: "caution", name: "警戒", range: "> 35% – 45%", upper: 0.45 },
    { id: "elevated", name: "偏高", range: "> 45% – < 50%", upper: 0.50, strict: true },
    { id: "risk", name: "高風險", range: "≥ 50%", upper: null }
  ];

  const tolerance = 1e-7;
  const floor = value => Math.floor(value + tolerance);
  const ceil = value => Math.ceil(value - tolerance);
  const exclusiveFloor = value => ceil(value) - 1;
  const exclusiveCeil = value => floor(value) + 1;

  function factor(annualRate, years) {
    const months = years * 12;
    const rate = annualRate / 1200;
    return rate === 0 ? 1 / months : rate / -Math.expm1(-months * Math.log1p(rate));
  }

  function bandAt(payment, income) {
    return bands.find(band => {
      if (band.upper === null) return true;
      const distance = payment - income * band.upper;
      return band.strict ? distance < -tolerance : distance <= tolerance;
    });
  }

  function paymentConstraints(income, extra) {
    const cap = extra.useDebtLimit ? income * extra.debtLimit - extra.debt : Infinity;
    const cash = extra.useCashFlow ? income - extra.debt - extra.costs - extra.reserve : Infinity;
    return { cap, cash };
  }

  function maxPrincipal(income, band, paymentFactor, extra) {
    const constraints = paymentConstraints(income, extra);
    const housing = band.strict ? exclusiveFloor(income * band.upper / paymentFactor)
      : floor(income * band.upper / paymentFactor);
    return Math.max(0, Math.min(housing, floor(constraints.cap / paymentFactor), floor(constraints.cash / paymentFactor)));
  }

  function minIncome(payment, band, extra) {
    const housing = band.strict ? exclusiveCeil(payment / band.upper) : ceil(payment / band.upper);
    const debt = extra.useDebtLimit ? ceil((payment + extra.debt) / extra.debtLimit) : 0;
    const cash = extra.useCashFlow ? ceil(payment + extra.debt + extra.costs + extra.reserve) : 0;
    return Math.max(1, housing, debt, cash);
  }

  function purchase(budgetLoan, ltv, available) {
    const price = available === null
      ? floor(budgetLoan / ltv)
      : Math.min(budgetLoan + available, floor(available / (1 - ltv)));
    const loan = available === null ? floor(price * ltv) : Math.max(0, price - available);
    return { price, down: price - loan, loan };
  }

  return { bands, factor, bandAt, maxPrincipal, minIncome, purchase, paymentConstraints, floor, ceil };
})();

if (typeof module !== "undefined") module.exports = Mortgage;
