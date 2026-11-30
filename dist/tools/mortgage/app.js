"use strict";

const $ = id => document.getElementById(id);
const M = Mortgage;
const number = new Intl.NumberFormat("zh-TW");
const decimal = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 });
const fmt = value => number.format(Math.round(value));
const money = value => fmt(value) + " 元";
const wan = value => decimal.format(value / 10000) + " 萬元";
const exactLoan = value => wan(value) + "（" + money(value) + "）";
const pct = value => decimal.format(value * 100) + "%";
const signed = value => value < 0 ? "−" + money(-value) : money(value);
const inputs = new Map();
let budgetBand = "reasonable";
let amountSource = "principal";
const amountFields = new Set(["principal", "price"]);
const toNT = value => Math.round(value * 10000);

// Sliders cover common values. Number fields also accept values outside the slider span.
const fields = {
  income: { label: "稅後月收入", initial: 60000, optional: true, min: 1, max: 100000000, unit: "元", step: 1,
    slider: [1000, 300000, 1000], help: "可留空，從貸款金額反推所需收入" },
  principal: { label: "貸款金額", initial: "", max: 1000000, unit: "萬元", step: 0.0001 },
  price: { label: "房屋總價", initial: "", max: 1000000, unit: "萬元", step: 0.0001 },
  rate: { label: "房貸年利率", initial: 2.5, max: 100, unit: "%", step: 0.01, slider: [0, 8, 0.05] },
  years: { label: "還款年限／剩餘年限", initial: 30, min: 1, max: 60, unit: "年", step: 1, slider: [1, 60, 1], options: [20, 30, 40] },
  ltv: { label: "貸款成數", initial: 80, min: 1, max: 99, unit: "%", step: 0.1, slider: [1, 99, 1] },
  debt: { label: "其他每月貸款", initial: 0, max: 100000000, unit: "元", step: 1 },
  living: { label: "每月生活費", initial: "", max: 100000000, unit: "元", step: 1 },
  holding: { label: "每月房屋持有成本", initial: "", max: 100000000, unit: "元", step: 1, help: "管理費、稅費及保險等月均金額" },
  reserve: { label: "每月最低結餘", initial: "", max: 100000000, unit: "元", step: 1 },
  available: { label: "可用頭期款", initial: "", max: 1000000, unit: "萬元", step: 0.0001, help: "用於從月收入估購屋預算" },
  debtLimit: { label: "總負債目標", initial: 40, min: 1, max: 100, unit: "%", step: 0.1 },
  shock: { label: "自訂升幅", initial: 1, max: 100, unit: "百分點", step: 0.1, slider: [0, 5, 0.1] }
};

Object.entries(fields).forEach(([key, config]) => {
  const wrapper = document.querySelector('[data-field="' + key + '"]');
  const optional = config.optional || config.initial === "";
  const description = [key + "-unit", key + "-error", config.help ? key + "-help" : "",
    amountFields.has(key) || key === "ltv" ? "property-help" : ""].filter(Boolean).join(" ");
  const options = (config.options || []).map(value =>
    '<button type="button" class="preset" data-value="' + value + '">' + value + " " + config.unit + "</button>").join("");
  wrapper.className = "field";
  wrapper.innerHTML = '<div class="field-top"><label for="' + key + '">' + config.label + '</label>' +
    '<div class="number"><input id="' + key + '" type="number" inputmode="decimal" min="' + (config.min ?? 0) +
    '" max="' + config.max + '" step="' + config.step + '" value="' + config.initial +
    '" aria-describedby="' + description + '"' + (optional ? ' placeholder="選填"' : "") +
    '><span id="' + key + '-unit">' + config.unit + "</span></div></div>" +
    (config.slider ? '<input class="range" type="range" aria-label="' + config.label + '滑桿" min="' +
      config.slider[0] + '" max="' + config.slider[1] + '" step="' + config.slider[2] + '">' : "") +
    (options ? '<div class="presets">' + options + "</div>" : "") +
    (config.help ? '<small class="field-help" id="' + key + '-help">' + config.help + "</small>" : "") +
    '<span class="field-error" id="' + key + '-error" hidden></span>';
  const input = $(key);
  const slider = wrapper.querySelector(".range");
  const buttons = wrapper.querySelectorAll(".preset");
  inputs.set(key, { input, slider, buttons });
  input.addEventListener("input", () => {
    if (amountFields.has(key)) amountSource = key;
    render();
  });
  if (slider) slider.addEventListener("input", () => { input.value = slider.value; render(); });
  buttons.forEach(button => button.addEventListener("click", () => setField(key, Number(button.dataset.value))));
});

function setField(key, value) {
  $(key).value = value;
  render();
}

function syncAmounts() {
  const source = $(amountSource);
  const dependent = $(amountSource === "principal" ? "price" : "principal");
  source.max = fields[amountSource].max;
  dependent.removeAttribute("max");
  const ratio = $("ltv");
  if (!source.validity.valid || !source.value || !ratio.validity.valid || !ratio.value) {
    dependent.value = "";
    return;
  }
  const amount = toNT(source.valueAsNumber);
  const fraction = ratio.valueAsNumber / 100;
  const linked = amountSource === "principal" ? M.ceil(amount / fraction) : M.floor(amount * fraction);
  dependent.value = linked / 10000;
}

function getForm() {
  syncAmounts();
  let hasError = false;
  const values = {};
  for (const [key, { input, slider, buttons }] of inputs) {
    const config = fields[key];
    const raw = input.valueAsNumber;
    const missing = input.value === "" && config.initial !== "" && !config.optional;
    const invalid = !input.validity.valid || missing;
    const error = invalid ? (key === "income" ? "請輸入大於 0 的有效月收入，或留空。" : "請輸入範圍內的有效數字。") : "";
    $(key + "-error").textContent = error;
    $(key + "-error").hidden = !error;
    input.setAttribute("aria-invalid", String(Boolean(error)));
    hasError ||= Boolean(error) && key !== "shock" && (key !== "available" || !$("principal").value);
    values[key] = !error && Number.isFinite(raw) ? raw : null;

    if (slider) {
      slider.value = values[key] ?? slider.min;
      const progress = (Number(slider.value) - Number(slider.min)) / (Number(slider.max) - Number(slider.min));
      slider.style.setProperty("--progress", pct(progress));
    }
    buttons.forEach(button => button.setAttribute("aria-pressed", String(Number(button.dataset.value) === values[key])));
  }
  if (hasError) return null;

  const { income } = values;
  const hasLoan = values.principal !== null;
  if (income === null && !hasLoan) return { mode: "empty" };
  const mode = hasLoan ? (income === null ? "target" : "review") : "budget";
  const hasCosts = values.living !== null && values.holding !== null;
  const extra = {
    debt: values.debt,
    costs: (values.living ?? 0) + (values.holding ?? 0),
    reserve: values.reserve ?? 0,
    debtLimit: values.debtLimit / 100,
    useDebtLimit: $("apply-debt-limit").checked,
    useCashFlow: [values.living, values.holding, values.reserve].some(value => value !== null)
  };
  const ltv = values.ltv / 100;
  const available = values.available === null ? null : toNT(values.available);
  const factor = M.factor(values.rate, values.years);
  let property;
  if (mode === "budget") {
    const band = M.bands.find(item => item.id === budgetBand);
    const cap = M.maxPrincipal(income, band, factor, extra);
    property = M.purchase(cap, ltv, available);
  } else {
    const price = toNT(values.price);
    const loan = toNT(values.principal);
    property = { price, down: price - loan, loan };
  }
  const principal = property.loan;
  const payment = principal * factor;
  return { ...values, mode, income, available, ltv, hasCosts, extra, factor, property, principal, payment,
    current: income === null ? null : M.bandAt(payment, income) };
}

function metric(label, value, sub = "") {
  return '<div class="metric"><span>' + label + '</span><strong>' + value + "</strong>" +
    (sub ? "<small>" + sub + "</small>" : "") + "</div>";
}

function renderSummary(data) {
  const { mode, payment, income, principal, property, current, extra, years } = data;
  let heading, main, detail, side, tone;
  if (mode === "budget") {
    const chosen = M.bands.find(item => item.id === budgetBand);
    const cap = M.maxPrincipal(income, chosen, data.factor, extra);
    heading = chosen.name + "上限試算";
    main = wan(cap);
    detail = "可負擔貸款上限 " + money(cap);
    side = metric("推估房價", wan(property.price)) + metric("所需頭期款", wan(property.down)) +
      metric("購屋方案月付", money(payment), "實際試算貸款 " + wan(principal));
    tone = chosen.id;
  } else if (mode === "review") {
    const debtRatio = (payment + extra.debt) / income;
    heading = "目前房貸負擔";
    main = pct(payment / income);
    detail = current.name + " · " + current.range;
    side = metric("每月房貸", money(payment)) +
      metric("總負債比", pct(debtRatio), debtRatio > extra.debtLimit ? "高於 " + pct(extra.debtLimit) + " 參考線" : "在 " + pct(extra.debtLimit) + " 參考線內") +
      metric("貸款本金", wan(principal), property?.price > 0 ? "貸款成數 " + pct(principal / property.price) : "");
    tone = current.id;
  } else {
    heading = "目前貸款月付";
    main = money(payment);
    detail = wan(principal) + "貸款 · " + years + " 年";
    side = metric("達到合理或更佳", money(M.minIncome(payment, M.bands[1], extra)), "每月至少需有的稅後收入") +
      (property ? metric("所需頭期款", wan(property.down), property.price ? "貸款成數 " + pct(principal / property.price) : "") : "");
    tone = "neutral";
  }
  $("summary").dataset.tone = tone;
  $("summary").innerHTML = '<div class="overview-main"><span>' + heading + '</span><strong>' + main +
    "</strong><p>" + detail + "</p>" +
    '</div><div class="overview-side">' + side + "</div>";
}

function renderSpectrum(data) {
  const { mode, current, payment, income } = data;
  const ratio = income ? payment / income : 0;
  const pinpoint = mode === "review" ? '<span class="pin" style="--point:' +
    Math.min(100, ratio / 0.65 * 100) + '%"></span>' : "";
  $("spectrum").innerHTML = '<figure class="spectrum" aria-label="' +
    (current && mode === "review" ? "目前房貸佔比 " + pct(ratio) + "，" + current.name : "房貸佔收入的五個區間") +
    '"><div class="spectrum-track">' + M.bands.map(band =>
      '<span class="slice ' + band.id + '"></span>').join("") + pinpoint +
    '</div><div class="ticks" aria-hidden="true"><span>0%</span><span>30%</span><span>35%</span><span>45%</span><span>50%</span></div></figure>';
}

function renderBands(data) {
  const { mode, current, income, principal, payment, extra, factor, ltv, available } = data;
  const focused = document.activeElement?.dataset.band;
  $("bands-hint").textContent = {
    budget: "各列顯示該級別的上限。選取一列，更新下方的現金流與升息比較。",
    review: "高亮列為目前區間。每列顯示達到該級或更佳所需的條件。",
    target: "以目前月付反推。每列顯示達到該級或更佳所需的稅後月收。"
  }[mode];
  renderSpectrum(data);
  $("bands").innerHTML = M.bands.map((band, index) => {
    const active = mode === "review" && current.id === band.id;
    const selected = mode === "budget" && budgetBand === band.id;
    let results;
    if (band.upper === null) {
      if (mode === "budget") {
        const threshold = M.ceil(income * 0.5 / factor);
        results = metric("達此級的貸款門檻", exactLoan(threshold), "房貸月付達月收 50% 起") +
          metric("區間上限", "無上限");
      } else {
        const threshold = M.floor(payment / 0.5);
        results = threshold > 0 ? metric("落入此區的稅後月收", "≤ " + money(threshold), "房貸月付達月收 50% 起")
          : metric("貸款狀態", "目前本金與月付不會落入此區");
      }
    } else if (mode === "budget") {
      const cap = M.maxPrincipal(income, band, factor, extra);
      const purchase = M.purchase(cap, ltv, available);
      const lower = index ? M.bands[index - 1].upper : 0;
      const reachable = index === 0 || cap * factor > income * lower + 1e-7;
      results = metric("可負擔貸款上限", wan(cap), "房貸月付約 " + money(cap * factor)) +
        metric("推估房價", wan(purchase.price), "所需頭期款 " + wan(purchase.down)) +
        (!reachable ? '<p class="band-note">依目前預算限制，貸款上限落在較低負擔區間。</p>' : "");
    } else {
      const needed = M.minIncome(payment, band, extra);
      if (mode === "review") {
        const cap = M.maxPrincipal(income, band, factor, extra);
        const incomeGap = Math.max(0, needed - income);
        const loanGap = Math.max(0, principal - cap);
        const constraints = M.paymentConstraints(income, extra);
        const impossible = Math.min(constraints.cap, constraints.cash) < -1e-7;
        results = metric("稅後月收至少", money(needed), incomeGap ? "每月再增加 " + money(incomeGap) : "已達此收入門檻") +
          (impossible ? metric("只調整貸款本金", "目前無法達到", "需先補足房貸以外的預算缺口") :
            metric("貸款本金上限", exactLoan(cap), loanGap ? "本金需減少 " + exactLoan(loanGap) : "已在此本金上限內"));
      } else {
        const baseline = M.minIncome(payment, M.bands[1], extra);
        const difference = needed - baseline;
        const context = index === 1 ? "此收入為合理區間的門檻" : difference === 0 ? "與合理區間的最低收入相同" :
          index === 0 ? "每月比合理門檻多 " + money(difference) : "每月再增加 " + money(-difference) + " 可達合理門檻";
        results = metric("稅後月收至少", money(needed), context);
      }
    }
    const title = '<span class="band-key"><strong>' + band.name + '</strong><span>' + band.range +
      "</span></span>";
    const tag = active ? '<span class="status-tag">目前區間</span>' : selected ? '<span class="status-tag">試算中</span>' : "";
    const content = '<div class="band-label">' + title + tag + '</div><div class="band-metrics">' + results + "</div>";
    if (mode === "budget" && band.upper !== null) {
      return '<button class="band ' + band.id + '" type="button" data-band="' + band.id + '" aria-pressed="' +
        selected + '" aria-label="以' + band.name + '上限試算">' + content + "</button>";
    }
    return '<div class="band ' + band.id + (active ? " current" : "") + '">' + content + "</div>";
  }).join("");
  if (focused) $("bands").querySelector('[data-band="' + focused + '"]')?.focus({ preventScroll: true });
}

function renderFlow(data) {
  const { income, payment, debt, living, holding, reserve, hasCosts } = data;
  $("flow-panel").hidden = income === null;
  if (income === null) return;
  const items = [
    ["房貸", payment, "mortgage"],
    ["其他貸款", debt, "debt"],
    ["生活費", living, "living"],
    ["房屋持有成本", holding, "holding"]
  ];
  const outflow = payment + debt + (living ?? 0) + (holding ?? 0);
  const remainder = income - outflow;
  const goalGap = reserve === null ? 0 : reserve - remainder;
  const scale = Math.max(outflow, income, 1);
  const segments = [...items, ["結餘", Math.max(remainder, 0), "remaining"]];
  $("flow-note").textContent = hasCosts ? "按目前填入的月支出計算。" : "有支出未填，結餘只扣除已填項目。";
  $("flow").innerHTML = '<div class="flow-summary"><span>每月' + (remainder < 0 ? "缺口" : "結餘") + '</span><strong class="' +
    (remainder < 0 ? "negative" : "") + '">' + money(Math.abs(remainder)) + "</strong></div>" +
    '<div class="cash-bar" aria-hidden="true">' + segments.filter(item => item[1] > 0).map(item =>
      '<span class="' + item[2] + '" style="width:' + item[1] / scale * 100 + '%"></span>').join("") + "</div>" +
    '<ul class="legend">' + items.map(([label, value, key]) =>
      '<li><i class="' + key + '"></i><span>' + label + "</span><b>" + (value === null ? "未填" : money(value)) + "</b></li>").join("") +
    "</ul>" + (goalGap > 0 ? '<p class="negative">距離每月最低結餘目標仍差 ' + money(M.ceil(goalGap)) + "。</p>" : "");
}

function renderStress(data) {
  const { income, rate, years, principal, payment, mode, extra, shock } = data;
  const deltas = [...new Set([0, 0.5, 1, ...(shock === null ? [] : [shock])])].sort((a, b) => a - b);
  const cases = deltas.map(delta => {
    const monthly = principal * M.factor(rate + delta, years);
    return { delta, monthly };
  });
  const maximum = Math.max(...cases.map(item => item.monthly), 1);
  $("stress-note").textContent = "以 " + wan(principal) + "本金與 " + years + " 年還款期比較。";
  $("stress").innerHTML = '<div class="scenario-list">' + cases.map(({ delta, monthly }) => {
    const remaining = income === null ? null : income - monthly - extra.debt - extra.costs;
    const band = income === null ? null : M.bandAt(monthly, income);
    const second = mode === "target" ? "要達合理，稅後月收至少 " + money(M.minIncome(monthly, M.bands[1], extra)) :
      band.name + " " + pct(monthly / income) + " · " + (remaining < 0 ? "缺口 " : "結餘 ") + money(Math.abs(remaining));
    return '<div class="scenario"><div class="scenario-title"><span>' +
      (delta ? "+" + decimal.format(delta) + " 百分點" : "基準利率") + '</span><small>' + decimal.format(rate + delta) +
      '%</small></div><div class="scenario-body"><div class="scenario-bar ' + (band?.id ?? "neutral") +
      '" aria-hidden="true"><span style="width:' + monthly / maximum * 100 + '%"></span></div><small>' + second +
      '</small></div><div class="scenario-money"><strong>' + money(monthly) + '</strong><small>' +
      (delta ? "+" + signed(Math.round(monthly - payment)) + "／月" : "每月房貸") + "</small></div></div>";
  }).join("") + "</div>";
}

function renderTerms(data) {
  const { years, rate, principal } = data;
  const options = [...new Set([20, 30, 40, years])].sort((a, b) => a - b);
  const terms = options.map(option => {
    const monthly = M.factor(rate, option) * principal;
    return { option, monthly, interest: Math.max(0, monthly * option * 12 - principal) };
  });
  const maximum = Math.max(...terms.map(item => item.interest), 1);
  const focused = document.activeElement?.dataset.term;
  $("terms").innerHTML = '<div class="scenario-list">' + terms.map(({ option, monthly, interest }) =>
    '<button type="button" class="scenario term" data-term="' + option + '" aria-pressed="' + (years === option) +
    '"><span class="scenario-title"><strong>' + option + ' 年</strong></span><span class="scenario-body">' +
    '<span class="scenario-bar neutral" aria-hidden="true"><span style="width:' + interest / maximum * 100 + '%"></span></span>' +
    '<small>全期利息 ' + money(interest) + '</small></span><span class="scenario-money"><strong>' +
    money(monthly) + "</strong><small>每月房貸</small></span></button>").join("") + "</div>";
  if (focused) $("terms").querySelector('[data-term="' + focused + '"]')?.focus({ preventScroll: true });
}

function render() {
  const data = getForm();
  const hasProperty = Boolean(data?.property && data.mode !== "budget");
  $("property-equity").hidden = !hasProperty;
  $("property-equity").textContent = hasProperty ? "推估頭期款 " + wan(data.property.down) : "";
  if (!data || data.mode === "empty") {
    const message = data ? "填入稅後月收入、貸款金額或房屋總價，即可開始試算。" : "請修正試算條件，結果會隨即更新。";
    $("summary").dataset.tone = "neutral";
    $("summary").innerHTML = '<p class="input-status" role="status">' + message + "</p>";
    document.querySelectorAll(".results > .panel").forEach(panel => { panel.hidden = true; });
    return;
  }
  document.querySelectorAll(".results > .panel").forEach(panel => { panel.hidden = false; });
  renderSummary(data);
  renderBands(data);
  renderFlow(data);
  renderStress(data);
  renderTerms(data);
}

$("apply-debt-limit").addEventListener("change", render);
$("bands").addEventListener("click", event => {
  const button = event.target.closest("[data-band]");
  if (button) { budgetBand = button.dataset.band; render(); }
});
$("terms").addEventListener("click", event => {
  const button = event.target.closest("[data-term]");
  if (button) setField("years", Number(button.dataset.term));
});
$("reset").addEventListener("click", () => {
  for (const [key, config] of Object.entries(fields)) $(key).value = config.initial;
  amountSource = "principal";
  $("apply-debt-limit").checked = false;
  budgetBand = "reasonable";
  render();
});
document.querySelector(".top-link").addEventListener("click", () => { $("method").open = true; });
render();
