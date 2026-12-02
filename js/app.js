// Plain script (no ES modules) so the site works when index.html is opened
// directly by double-click (file://) — Chrome blocks module scripts there.
(function () {
  const store = window.ContasStore;
  const { getRate } = window.ContasRates;
  const { renderWeekChart, renderPieChart, render3DPieChart } = window.ContasChart;
  const {
    toISODate,
    parseISODate,
    addDays,
    getMonday,
    formatDayName,
    formatShortDate,
    formatWeekRange,
    getMonthsInWeek,
    formatMonthLabel,
    addMonths,
    daysBetween,
  } = window.ContasDates;

const CATEGORIES = [
  { id: 'comida', label: 'Comida' },
  { id: 'transportes', label: 'Transportes' },
  { id: 'lazer', label: 'Museus/Diversões' },
  { id: 'roupa', label: 'Roupa' },
];

const INVESTMENT_TYPES = [
  { id: 'etf', label: 'ETF' },
  { id: 'cash', label: 'Invest on cash' },
  { id: 'shares', label: 'Shares' },
];

const INTEREST_TYPES = {
  composto: {
    label: 'Juro composto',
    hint: 'Os juros são reinvestidos: cada dia rende sobre o valor já acumulado.',
  },
  dividendo: {
    label: 'Dividendo diário',
    hint: 'Recebes todos os dias a mesma parte da taxa anual sobre o valor investido (sem reinvestir).',
  },
};

// Fixed monthly budgets, in EUR — not user-configurable.
const BUDGET_COMIDA_EUR = 300;
const BUDGET_OUTRAS_EUR = 100;
const BUDGET_TOTAL_EUR = 400;

const now = new Date();

const state = {
  view: 'inicio',
  year: now.getFullYear(),
  incomeMonth: { year: now.getFullYear(), month: now.getMonth() },
  incomes: [],
  weekMonday: getMonday(now),
  resumoMonth: { year: now.getFullYear(), month: now.getMonth() },
  expenses: [],
  investments: [],
  editingInvestmentId: null,
  openHistoryIds: new Set(),
  settings: { displayCurrency: 'EUR', monthlyIncome: 0 },
  rate: { rate: 25, fetchedAt: null, stale: true },
  goals: [],
  editingGoalId: null,
  recurring: [],
};

function showView(view) {
  state.view = view;
  el.viewTabs.forEach((t) => {
    const active = t.dataset.view === view;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  });
  el.viewNav.hidden = view === 'inicio';
  el.viewInicio.hidden = view !== 'inicio';
  el.viewDespesas.hidden = view !== 'despesas';
  el.viewInvestimentos.hidden = view !== 'investimentos';
  el.viewBalanco.hidden = view !== 'balanco';
  el.viewAnos.hidden = view !== 'anos';
  el.viewRendimentos.hidden = view !== 'rendimentos';
  if (view === 'inicio') {
    const h = new Date().getHours();
    el.homeGreeting.textContent = h < 12 ? 'Bom dia!' : h < 20 ? 'Boa tarde!' : 'Boa noite!';
  }
  window.scrollTo(0, 0);
}

const el = {
  viewTabs: document.querySelectorAll('.view-tab'),
  viewLinks: document.querySelectorAll('[data-view]'),
  viewNav: document.querySelector('.view-tabs'),
  viewInicio: document.getElementById('view-inicio'),
  homeGreeting: document.getElementById('home-greeting'),
  viewDespesas: document.getElementById('view-despesas'),
  viewInvestimentos: document.getElementById('view-investimentos'),
  viewBalanco: document.getElementById('view-balanco'),
  viewAnos: document.getElementById('view-anos'),
  viewRendimentos: document.getElementById('view-rendimentos'),
  investForm: document.getElementById('invest-form'),
  investStepInterest: document.getElementById('invest-step-interest'),
  investStepDetails: document.getElementById('invest-step-details'),
  investInterestHint: document.getElementById('invest-interest-hint'),
  investName: document.getElementById('invest-name'),
  investAmount: document.getElementById('invest-amount'),
  investCurrency: document.getElementById('invest-currency'),
  investRate: document.getElementById('invest-rate'),
  investStart: document.getElementById('invest-start'),
  investList: document.getElementById('invest-list'),
  investTotalPrincipal: document.getElementById('invest-total-principal'),
  investTotalValue: document.getElementById('invest-total-value'),
  investTotalGain: document.getElementById('invest-total-gain'),
  investTotalDaily: document.getElementById('invest-total-daily'),
  statIncomeDetail: document.getElementById('stat-income-detail'),
  weekRangeLabel: document.getElementById('week-range-label'),
  btnPrevWeek: document.getElementById('btn-prev-week'),
  btnNextWeek: document.getElementById('btn-next-week'),
  btnToday: document.getElementById('btn-today'),
  currencyButtons: document.querySelectorAll('.currency-btn'),
  rateInfo: document.getElementById('rate-info'),
  btnRefreshRate: document.getElementById('btn-refresh-rate'),
  btnExportBackup: document.getElementById('btn-export-backup'),
  btnImportBackup: document.getElementById('btn-import-backup'),
  inputImportBackup: document.getElementById('input-import-backup'),
  weekTableBody: document.getElementById('week-table-body'),
  chartContainer: document.getElementById('chart-container'),
  monthSummary: document.getElementById('month-summary'),
  homeSpent: document.getElementById('home-spent'),
  homeSpentDetail: document.getElementById('home-spent-detail'),
  homeLeft: document.getElementById('home-left'),
  homeBudget: document.getElementById('home-budget'),
  monthRangeLabel: document.getElementById('month-range-label'),
  btnPrevMonth: document.getElementById('btn-prev-month'),
  btnNextMonth: document.getElementById('btn-next-month'),
  btnCurrentMonth: document.getElementById('btn-current-month'),
  statIncome: document.getElementById('stat-income'),
  statExpenses: document.getElementById('stat-expenses'),
  statBalance: document.getElementById('stat-balance'),
  budgetProgress: document.getElementById('budget-progress'),
  statInvested: document.getElementById('stat-invested'),
  balancePieContainer: document.getElementById('balance-pie-container'),
  balanceNote: document.getElementById('balance-note'),
  categoryChartContainer: document.getElementById('category-chart-container'),
  categoryPieContainer: document.getElementById('category-pie-container'),
};

function convert(amount, fromCurrency, toCurrency) {
  if (fromCurrency === toCurrency) return amount;
  if (fromCurrency === 'EUR' && toCurrency === 'CZK') return amount * state.rate.rate;
  if (fromCurrency === 'CZK' && toCurrency === 'EUR') return amount / state.rate.rate;
  return amount;
}

function formatAmount(value, { compact = false } = {}) {
  const currency = state.settings.displayCurrency;
  const digits = compact ? 0 : 2;
  return new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

// Converts a fixed EUR budget constant into the currently displayed currency.
function budgetDisplay(amountEur) {
  return convert(amountEur, 'EUR', state.settings.displayCurrency);
}

function weekDates() {
  return Array.from({ length: 7 }, (_, i) => addDays(state.weekMonday, i));
}

function expensesForDate(iso) {
  return state.expenses.filter((e) => e.date === iso);
}

function dayTotalDisplay(iso) {
  return expensesForDate(iso).reduce(
    (sum, e) => sum + convert(e.amount, e.currency, state.settings.displayCurrency),
    0
  );
}

function totalForMonth(year, month) {
  return state.expenses.reduce((sum, e) => {
    const d = parseISODate(e.date);
    if (d.getFullYear() === year && d.getMonth() === month) {
      return sum + convert(e.amount, e.currency, state.settings.displayCurrency);
    }
    return sum;
  }, 0);
}

// Total spent in the given month, broken down per category id.
function totalForMonthByCategory(year, month) {
  const totals = {};
  CATEGORIES.forEach((c) => (totals[c.id] = 0));
  state.expenses.forEach((e) => {
    const d = parseISODate(e.date);
    if (d.getFullYear() === year && d.getMonth() === month) {
      totals[e.category] = (totals[e.category] || 0) + convert(e.amount, e.currency, state.settings.displayCurrency);
    }
  });
  return totals;
}

function today() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// Investments keep a dated history of money movements (initial deposit,
// top-ups > 0, withdrawals < 0) and of annual rate changes. Every stretch of
// days between two dated events earns interest on the balance and at the
// rate in force during that stretch.

function sortedByDate(list) {
  return list.slice().sort((a, b) => a.date.localeCompare(b.date));
}

function investmentStartDate(inv) {
  return sortedByDate(inv.movements)[0]?.date || toISODate(today());
}

// Annual rate (%) in force on ISO date `iso`; before the first change, the first rate applies.
function rateOn(inv, iso) {
  const rates = sortedByDate(inv.rates);
  let rate = rates[0]?.rate || 0;
  rates.forEach((r) => {
    if (r.date <= iso) rate = r.rate;
  });
  return rate;
}

// Net money put in (deposits minus withdrawals) up to and including `date`,
// in the investment's own currency.
function investmentPrincipalAt(inv, date) {
  const iso = toISODate(date);
  return inv.movements.reduce((sum, m) => (m.date <= iso ? sum + m.amount : sum), 0);
}

// Gain accumulated up to `date`, in the investment's own currency. Compound:
// interest is reinvested, so each stretch grows the whole value. Daily
// dividend: rate/365 of the invested balance is paid each day, not reinvested.
function investmentGainAt(inv, date) {
  const endIso = toISODate(date);
  const dates = [...new Set([...inv.movements, ...inv.rates].map((x) => x.date).filter((d) => d <= endIso))];
  if (!dates.length) return 0;
  dates.push(endIso);
  const points = [...new Set(dates)].sort();

  const compound = inv.interestType === 'composto';
  let balance = 0;
  let dividends = 0;
  points.forEach((iso, i) => {
    if (i > 0) {
      const prevIso = points[i - 1];
      const days = daysBetween(parseISODate(prevIso), parseISODate(iso));
      const r = rateOn(inv, prevIso) / 100;
      if (compound) balance *= Math.pow(1 + r, days / 365);
      else dividends += (Math.max(0, balance) * r * days) / 365;
    }
    inv.movements.forEach((m) => {
      if (m.date === iso) balance += m.amount;
    });
  });
  return compound ? balance - investmentPrincipalAt(inv, date) : dividends;
}

function investmentGainDisplay(inv, date) {
  return convert(investmentGainAt(inv, date), inv.currency, state.settings.displayCurrency);
}

// Gain earned today (from today to tomorrow), in display currency.
function investmentDailyDisplay(inv) {
  const t = today();
  return investmentGainDisplay(inv, addDays(t, 1)) - investmentGainDisplay(inv, t);
}

// Investment earnings in the given month, counted only up to today.
function investmentEarningsForMonth(year, month) {
  const start = new Date(year, month, 1);
  const nextMonth = new Date(year, month + 1, 1);
  const end = nextMonth < today() ? nextMonth : today();
  if (end <= start) return 0;
  return state.investments.reduce(
    (sum, inv) => sum + investmentGainDisplay(inv, end) - investmentGainDisplay(inv, start),
    0
  );
}

// Net money put into investments during the given month (deposits and
// top-ups minus withdrawals). Never negative, since it is a slice of the pie.
function investedInMonth(year, month) {
  const total = state.investments.reduce((sum, inv) => {
    return inv.movements.reduce((acc, m) => {
      const d = parseISODate(m.date);
      if (d.getFullYear() === year && d.getMonth() === month) {
        return acc + convert(m.amount, inv.currency, state.settings.displayCurrency);
      }
      return acc;
    }, sum);
  }, 0);
  return Math.max(0, total);
}

function renderHome() {
  const year = now.getFullYear();
  const month = now.getMonth();
  const spent = totalForMonth(year, month);
  const budget = budgetDisplay(BUDGET_TOTAL_EUR);
  const left = budget - spent;

  el.homeSpent.textContent = formatAmount(spent);
  el.homeSpentDetail.textContent = `${Math.round((spent / budget) * 100)}% do orçamento`;
  el.homeLeft.textContent = formatAmount(Math.abs(left));
  el.homeLeft.className = `stat-value ${left >= 0 ? 'balance-positive' : 'balance-negative'}`;
  el.homeBudget.innerHTML = renderBudgetMeter('Orçamento do mês', spent, budget);
  renderHomeAlerts();
}

function render() {
  renderWeekNav();
  renderCurrencyToggle();
  renderRateInfo();
  renderWeekTable();
  renderChart();
  renderMonthSummary();
  renderInvestimentos();
  renderResumo();
  renderHome();
  renderRecurring();
  renderGoals();
  renderAnos();
  renderRendimentos();
}

function renderWeekNav() {
  el.weekRangeLabel.textContent = formatWeekRange(state.weekMonday);
}

function renderCurrencyToggle() {
  el.currencyButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.currency === state.settings.displayCurrency);
  });
}

function renderRateInfo() {
  if (!state.rate.fetchedAt) {
    el.rateInfo.textContent = `1 EUR = ${state.rate.rate.toFixed(3).replace('.', ',')} CZK (valor de referência, sem ligação)`;
    return;
  }
  const date = new Date(state.rate.fetchedAt);
  const dateLabel = date.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const staleLabel = state.rate.stale ? ' · desatualizada' : '';
  el.rateInfo.textContent = `1 EUR = ${state.rate.rate.toFixed(3).replace('.', ',')} CZK · ${dateLabel}${staleLabel}`;
}

function categoryOptions(selectedId) {
  return CATEGORIES.map((c) => `<option value="${c.id}" ${selectedId === c.id ? 'selected' : ''}>${c.label}</option>`).join('');
}

function renderWeekTable() {
  const dates = weekDates();
  const html = dates
    .map((date) => {
      const iso = toISODate(date);
      const expenses = expensesForDate(iso);
      const total = dayTotalDisplay(iso);

      const rows = expenses.length
        ? expenses
            .map(
              (exp) => `
          <tr class="expense-row" data-id="${exp.id}">
            <td></td>
            <td>
              <input type="text" class="input-desc" data-field="description" data-id="${exp.id}" value="${escapeHtml(exp.description)}" placeholder="Descrição" />
            </td>
            <td>
              <select class="input-category" data-field="category" data-id="${exp.id}">
                ${categoryOptions(exp.category)}
              </select>
            </td>
            <td>
              <input type="number" class="input-amount" data-field="amount" data-id="${exp.id}" value="${exp.amount}" min="0" step="0.01" />
            </td>
            <td>
              <select class="input-currency" data-field="currency" data-id="${exp.id}">
                <option value="EUR" ${exp.currency === 'EUR' ? 'selected' : ''}>EUR</option>
                <option value="CZK" ${exp.currency === 'CZK' ? 'selected' : ''}>CZK</option>
              </select>
            </td>
            <td><button class="btn-icon btn-delete-expense" data-id="${exp.id}" title="Remover" aria-label="Remover despesa">✕</button></td>
          </tr>`
            )
            .join('')
        : `<tr class="empty-row"><td></td><td colspan="5" class="empty-day-msg">Sem despesas registadas</td></tr>`;

      return `
      <tbody class="day-group" data-date="${iso}">
        <tr class="day-header-row">
          <td colspan="6">
            <div class="day-header">
              <span class="day-name">${formatDayName(date)}</span>
              <span class="day-date">${formatShortDate(date)}</span>
              <span class="day-total">Total: ${formatAmount(total)}</span>
              <button class="btn-add-expense" data-date="${iso}">+ Adicionar despesa</button>
            </div>
          </td>
        </tr>
        ${rows}
      </tbody>`;
    })
    .join('');

  el.weekTableBody.innerHTML = html;
  wireWeekTableEvents();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function wireWeekTableEvents() {
  el.weekTableBody.querySelectorAll('.btn-add-expense').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await store.addExpense({ date: btn.dataset.date, description: '', amount: 0, currency: state.settings.displayCurrency });
      state.expenses = await store.getExpenses();
      render();
      const lastInput = el.weekTableBody.querySelector(`.day-group[data-date="${btn.dataset.date}"] .expense-row:last-child .input-desc`);
      lastInput?.focus();
    });
  });

  el.weekTableBody.querySelectorAll('.btn-delete-expense').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await store.deleteExpense(btn.dataset.id);
      state.expenses = await store.getExpenses();
      render();
    });
  });

  el.weekTableBody.querySelectorAll('[data-field]').forEach((input) => {
    input.addEventListener('change', async () => {
      const { id, field } = input.dataset;
      let value = input.value;
      if (field === 'amount') value = Math.max(0, parseFloat(value) || 0);
      await store.updateExpense(id, { [field]: value });
      state.expenses = await store.getExpenses();
      render();
    });
    input.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        input.blur();
      }
    });
  });
}

function renderChart() {
  const dates = weekDates();
  const days = dates.map((date) => ({
    label: date.toLocaleDateString('pt-PT', { weekday: 'short' }).replace('.', ''),
    dateLabel: formatShortDate(date),
    value: dayTotalDisplay(toISODate(date)),
    threshold: null,
  }));
  renderWeekChart(el.chartContainer, days, formatAmount, 'Gastos diários da semana');
}

function renderMonthSummary() {
  const months = getMonthsInWeek(state.weekMonday);
  const html = months
    .map(({ year, month }) => {
      const total = totalForMonth(year, month);
      return `<div class="month-total"><span>${formatMonthLabel(year, month)}</span><strong>${formatAmount(total)}</strong></div>`;
    })
    .join('');
  el.monthSummary.innerHTML = html;
}

function renderInvestimentos() {
  const t = today();
  let principal = 0;
  let gain = 0;
  let daily = 0;

  const cards = state.investments
    .slice()
    .sort((a, b) => investmentStartDate(a).localeCompare(investmentStartDate(b)))
    .map((inv) => {
      const invPrincipal = convert(investmentPrincipalAt(inv, t), inv.currency, state.settings.displayCurrency);
      const invGain = investmentGainDisplay(inv, t);
      const invDaily = investmentDailyDisplay(inv);
      principal += invPrincipal;
      gain += invGain;
      daily += invDaily;
      if (inv.id === state.editingInvestmentId) return renderInvestmentEditCard(inv);
      const typeLabel = INVESTMENT_TYPES.find((x) => x.id === inv.type)?.label || inv.type;
      const interestLabel = INTEREST_TYPES[inv.interestType]?.label || inv.interestType;
      const started = parseISODate(investmentStartDate(inv)).toLocaleDateString('pt-PT');
      return `
        <article class="invest-card">
          <div class="invest-card-head">
            <span class="invest-badge invest-badge-${inv.type}">${typeLabel}</span>
            <strong class="invest-name">${escapeHtml(inv.name || typeLabel)}</strong>
            <button class="btn-icon btn-card-action btn-edit-investment" data-id="${inv.id}" title="Editar" aria-label="Editar investimento">✎</button>
            <button class="btn-icon btn-card-action btn-delete-expense btn-delete-investment" data-id="${inv.id}" title="Remover" aria-label="Remover investimento">✕</button>
          </div>
          <div class="invest-card-meta">${interestLabel} · ${rateOn(inv, toISODate(t))}%/ano · desde ${started}</div>
          <dl class="invest-card-grid">
            <div><dt>Investido</dt><dd>${formatAmount(invPrincipal)}</dd></div>
            <div><dt>Acumulado</dt><dd class="balance-positive">+ ${formatAmount(invGain)}</dd></div>
            <div><dt>Valor atual</dt><dd>${formatAmount(invPrincipal + invGain)}</dd></div>
            <div><dt>Por dia</dt><dd>${formatAmount(invDaily)}</dd></div>
          </dl>
          ${renderInvestmentHistory(inv)}
        </article>`;
    })
    .join('');

  el.investList.innerHTML = cards || '<p class="empty-day-msg">Ainda não tens investimentos registados.</p>';
  el.investTotalPrincipal.textContent = formatAmount(principal);
  el.investTotalValue.textContent = formatAmount(principal + gain);
  el.investTotalGain.textContent = `+ ${formatAmount(gain)}`;
  el.investTotalDaily.textContent = formatAmount(daily);

  el.investList.querySelectorAll('.btn-delete-investment').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remover este investimento?')) return;
      await store.deleteInvestment(btn.dataset.id);
      state.investments = await store.getInvestments();
      render();
    });
  });

  el.investList.querySelectorAll('.btn-edit-investment').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingInvestmentId = btn.dataset.id;
      renderInvestimentos();
      el.investList.querySelector('.invest-edit-form input')?.focus();
    });
  });

  const editForm = el.investList.querySelector('.invest-edit-form');
  if (editForm) wireInvestmentEditForm(editForm);
  wireInvestmentHistory();
}

// Collapsible list of an investment's movements and rate changes, each row
// editable in place like the expenses grid.
function renderInvestmentHistory(inv) {
  let running = 0;
  const movementRows = sortedByDate(inv.movements)
    .map((m, i) => {
      running += m.amount;
      const kind = i === 0 ? 'Depósito inicial' : m.amount < 0 ? 'Levantamento' : 'Reforço';
      return `
        <tr>
          <td><input type="date" data-inv="${inv.id}" data-list="movements" data-item="${m.id}" data-field="date" value="${m.date}" /></td>
          <td class="history-kind">${kind}</td>
          <td><input type="number" step="0.01" data-inv="${inv.id}" data-list="movements" data-item="${m.id}" data-field="amount" value="${m.amount}" /></td>
          <td class="history-running">${formatAmount(convert(running, inv.currency, state.settings.displayCurrency))}</td>
          <td>${removeHistoryButton(inv, 'movements', m.id)}</td>
        </tr>`;
    })
    .join('');

  const rateRows = sortedByDate(inv.rates)
    .map(
      (r) => `
        <tr>
          <td><input type="date" data-inv="${inv.id}" data-list="rates" data-item="${r.id}" data-field="date" value="${r.date}" /></td>
          <td class="history-kind">A partir desta data</td>
          <td><input type="number" min="0" step="0.01" data-inv="${inv.id}" data-list="rates" data-item="${r.id}" data-field="rate" value="${r.rate}" /></td>
          <td class="history-running">%/ano</td>
          <td>${removeHistoryButton(inv, 'rates', r.id)}</td>
        </tr>`
    )
    .join('');

  const open = state.openHistoryIds.has(inv.id) ? 'open' : '';
  return `
    <details class="invest-history" data-id="${inv.id}" ${open}>
      <summary>Movimentos e taxa (${inv.movements.length + inv.rates.length})</summary>
      <table class="history-table">
        <thead><tr><th>Data</th><th>Movimento</th><th>Valor (${inv.currency})</th><th>Saldo</th><th></th></tr></thead>
        <tbody>${movementRows}</tbody>
      </table>
      <button type="button" class="btn-add-expense btn-add-history" data-inv="${inv.id}" data-list="movements">+ Reforço / levantamento</button>
      <table class="history-table">
        <thead><tr><th>Data</th><th>Taxa</th><th>Valor</th><th></th><th></th></tr></thead>
        <tbody>${rateRows}</tbody>
      </table>
      <button type="button" class="btn-add-expense btn-add-history" data-inv="${inv.id}" data-list="rates">+ Mudança de taxa</button>
      <p class="form-hint">Valores negativos são levantamentos.</p>
    </details>`;
}

// The first deposit and the only rate can't be removed: an investment always needs one of each.
function removeHistoryButton(inv, list, itemId) {
  if (inv[list].length <= 1) return '';
  return `<button type="button" class="btn-icon btn-delete-expense btn-remove-history" data-inv="${inv.id}" data-list="${list}" data-item="${itemId}" title="Remover" aria-label="Remover">✕</button>`;
}

async function saveInvestmentList(invId, list, items) {
  await store.updateInvestment(invId, { [list]: items });
  state.investments = await store.getInvestments();
  render();
}

function wireInvestmentHistory() {
  const findInv = (id) => state.investments.find((i) => i.id === id);

  el.investList.querySelectorAll('.invest-history').forEach((details) => {
    details.addEventListener('toggle', () => {
      if (details.open) state.openHistoryIds.add(details.dataset.id);
      else state.openHistoryIds.delete(details.dataset.id);
    });
  });

  el.investList.querySelectorAll('.invest-history input[data-field]').forEach((input) => {
    input.addEventListener('change', () => {
      const { inv: invId, list, item, field } = input.dataset;
      const inv = findInv(invId);
      let value = input.value;
      if (field === 'date' && !value) return;
      if (field === 'amount') value = parseFloat(value) || 0;
      if (field === 'rate') value = Math.max(0, parseFloat(value) || 0);
      const items = inv[list].map((x) => (x.id === item ? { ...x, [field]: value } : x));
      saveInvestmentList(invId, list, items);
    });
    input.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        input.blur();
      }
    });
  });

  el.investList.querySelectorAll('.btn-add-history').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { inv: invId, list } = btn.dataset;
      const inv = findInv(invId);
      const date = toISODate(today());
      const item =
        list === 'movements'
          ? { id: store.genId(), date, amount: 0 }
          : { id: store.genId(), date, rate: rateOn(inv, date) };
      saveInvestmentList(invId, list, [...inv[list], item]);
    });
  });

  el.investList.querySelectorAll('.btn-remove-history').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { inv: invId, list, item } = btn.dataset;
      const inv = findInv(invId);
      saveInvestmentList(invId, list, inv[list].filter((x) => x.id !== item));
    });
  });
}

function renderInvestmentEditCard(inv) {
  const typeOptions = INVESTMENT_TYPES.map(
    (x) => `<option value="${x.id}" ${inv.type === x.id ? 'selected' : ''}>${x.label}</option>`
  ).join('');
  const interestOptions = Object.entries(INTEREST_TYPES)
    .map(([id, x]) => `<option value="${id}" ${inv.interestType === id ? 'selected' : ''}>${x.label}</option>`)
    .join('');
  return `
    <article class="invest-card invest-card-editing">
      <form class="invest-edit-form" data-id="${inv.id}">
        <div class="form-grid">
          <label>Nome
            <input type="text" name="name" value="${escapeHtml(inv.name)}" />
          </label>
          <label>Tipo
            <select name="type">${typeOptions}</select>
          </label>
          <label>Juro
            <select name="interestType">${interestOptions}</select>
          </label>
          <label>Moeda
            <select name="currency">
              <option value="EUR" ${inv.currency === 'EUR' ? 'selected' : ''}>EUR</option>
              <option value="CZK" ${inv.currency === 'CZK' ? 'selected' : ''}>CZK</option>
            </select>
          </label>
        </div>
        <p class="form-hint">Os valores, datas e taxas alteram-se em "Movimentos e taxa", no cartão do investimento.</p>
        <div class="invest-edit-actions">
          <button type="submit" class="btn-primary">Guardar</button>
          <button type="button" class="btn-today btn-cancel-edit">Cancelar</button>
        </div>
      </form>
    </article>`;
}

function wireInvestmentEditForm(form) {
  const cancel = () => {
    state.editingInvestmentId = null;
    renderInvestimentos();
  };
  form.querySelector('.btn-cancel-edit').addEventListener('click', cancel);
  form.addEventListener('keydown', (evt) => {
    if (evt.key === 'Escape') cancel();
  });
  form.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const f = form.elements;
    await store.updateInvestment(form.dataset.id, {
      name: f.name.value.trim(),
      type: f.type.value,
      interestType: f.interestType.value,
      currency: f.currency.value,
    });
    state.investments = await store.getInvestments();
    state.editingInvestmentId = null;
    render();
  });
}

function resetInvestForm() {
  el.investForm.reset();
  el.investStepInterest.hidden = true;
  el.investStepDetails.hidden = true;
  el.investCurrency.value = state.settings.displayCurrency;
  el.investStart.value = toISODate(new Date());
}

function wireInvestForm() {
  resetInvestForm();
  el.investForm.addEventListener('change', (evt) => {
    if (evt.target.name === 'invest-type') {
      el.investStepInterest.hidden = false;
    }
    if (evt.target.name === 'invest-interest') {
      el.investInterestHint.textContent = INTEREST_TYPES[evt.target.value].hint;
      el.investStepDetails.hidden = false;
    }
  });
  el.investForm.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const type = el.investForm.elements['invest-type'].value;
    const interestType = el.investForm.elements['invest-interest'].value;
    if (!type || !interestType || !el.investStart.value) return;
    await store.addInvestment({
      name: el.investName.value.trim(),
      type,
      interestType,
      amount: Math.max(0, parseFloat(el.investAmount.value) || 0),
      currency: el.investCurrency.value,
      annualRate: Math.max(0, parseFloat(el.investRate.value) || 0),
      startDate: el.investStart.value,
    });
    state.investments = await store.getInvestments();
    resetInvestForm();
    render();
  });
}

function renderBudgetMeter(label, spent, budget) {
  const ratio = budget > 0 ? spent / budget : 1;
  const over = ratio > 1;
  const warn = !over && ratio >= 0.8;
  const pct = Math.min(100, ratio * 100);
  const fillClass = over ? 'limit-meter-fill-over' : warn ? 'limit-meter-fill-warn' : '';
  return `
    <div class="limit-meter">
      <div class="limit-meter-head">
        <span>${label}</span>
        <strong class="${over ? 'balance-negative' : ''}">${formatAmount(spent)} / ${formatAmount(budget)} · ${Math.round(ratio * 100)}%</strong>
      </div>
      <div class="limit-meter-track">
        <div class="limit-meter-fill ${fillClass}" style="width:${pct}%"></div>
      </div>
    </div>`;
}

// The three monthly budgets, with what was spent against each.
function budgetLines(year, month) {
  const totals = totalForMonthByCategory(year, month);
  return [
    { label: 'Comida', spent: totals.comida, budget: budgetDisplay(BUDGET_COMIDA_EUR) },
    {
      label: 'Outras despesas (Transportes, Museus/Diversões, Roupa)',
      shortLabel: 'Outras despesas',
      spent: totals.transportes + totals.lazer + totals.roupa,
      budget: budgetDisplay(BUDGET_OUTRAS_EUR),
    },
    { label: 'Total geral', spent: totalForMonth(year, month), budget: budgetDisplay(BUDGET_TOTAL_EUR) },
  ];
}

function renderHomeAlerts() {
  const alerts = budgetLines(now.getFullYear(), now.getMonth()).flatMap((l) => {
    const name = l.shortLabel || l.label;
    const ratio = l.budget > 0 ? l.spent / l.budget : 1;
    if (ratio > 1) return [`<div class="alert alert-over">⚠ Ultrapassaste o orçamento de <strong>${name}</strong> em ${formatAmount(l.spent - l.budget)}.</div>`];
    if (ratio >= 0.8) return [`<div class="alert alert-warn">Já usaste ${Math.round(ratio * 100)}% do orçamento de <strong>${name}</strong> (restam ${formatAmount(l.budget - l.spent)}).</div>`];
    return [];
  });
  document.getElementById('home-alerts').innerHTML = alerts.length
    ? alerts.join('')
    : '<div class="alert alert-ok">✓ Tudo dentro do orçamento este mês.</div>';
}

function renderResumo() {
  el.monthRangeLabel.textContent = formatMonthLabel(state.resumoMonth.year, state.resumoMonth.month);

  const salary = budgetDisplay(BUDGET_TOTAL_EUR);
  const investEarnings = investmentEarningsForMonth(state.resumoMonth.year, state.resumoMonth.month);
  const earned = incomeForMonth(state.resumoMonth.year, state.resumoMonth.month);
  const income = salary + investEarnings + earned;
  const spent = totalForMonth(state.resumoMonth.year, state.resumoMonth.month);
  const invested = investedInMonth(state.resumoMonth.year, state.resumoMonth.month);
  const balance = income - spent - invested;
  const positive = balance >= 0;

  el.statIncome.textContent = formatAmount(income);
  el.statIncomeDetail.textContent = `Orçamento ${formatAmount(salary)} · Rendimentos ${formatAmount(earned)} · Investimentos ${formatAmount(investEarnings)}`;
  el.statExpenses.textContent = formatAmount(spent);
  el.statInvested.textContent = formatAmount(invested);
  el.statBalance.textContent = `${positive ? '▲' : '▼'} ${formatAmount(Math.abs(balance))}`;
  el.statBalance.className = `stat-value ${positive ? 'balance-positive' : 'balance-negative'}`;

  // One 3D pie with the month's money in (fixed salary and interest earned on
  // investments) and out (spending and money put into investments).
  const balanceItems = [
    { label: 'Orçamento mensal', value: salary, colorClass: 'bal-fixo', group: 'Entradas' },
    { label: 'Rendimentos', value: earned, colorClass: 'bal-rend', group: 'Entradas' },
    { label: 'Ganhos de investimento', value: investEarnings, colorClass: 'bal-juros', group: 'Entradas' },
    { label: 'Gastos', value: spent, colorClass: 'bal-gastos', group: 'Saídas' },
    { label: 'Investido', value: invested, colorClass: 'bal-invest', group: 'Saídas' },
  ];
  render3DPieChart(el.balancePieContainer, balanceItems, formatAmount, {
    emptyMessage: 'Sem ganhos, gastos nem investimentos neste mês.',
    ariaLabel: 'Orçamento mensal, ganhos de investimento, gastos e dinheiro investido no mês',
  });
  el.balanceNote.hidden = positive;
  el.balanceNote.textContent = positive
    ? ''
    : `Gastaste e investiste mais ${formatAmount(-balance)} do que o dinheiro obtido (${formatAmount(income)}).`;

  const categoryTotals = totalForMonthByCategory(state.resumoMonth.year, state.resumoMonth.month);

  el.budgetProgress.innerHTML = budgetLines(state.resumoMonth.year, state.resumoMonth.month)
    .map((l) => renderBudgetMeter(l.label, l.spent, l.budget))
    .join('');

  renderMonthCompare(categoryTotals, spent);

  const categoryBars = CATEGORIES.map((c, i) => ({
    label: c.label,
    dateLabel: '',
    value: categoryTotals[c.id],
    threshold: null,
    colorClass: `cat-bar-${i + 1}`,
  }));
  renderWeekChart(el.categoryChartContainer, categoryBars, formatAmount, 'Total gasto por categoria este mês');

  const pieItems = CATEGORIES.map((c, i) => ({
    label: c.label,
    value: categoryTotals[c.id],
    colorClass: `cat-${i + 1}`,
  }));
  renderPieChart(el.categoryPieContainer, pieItems, formatAmount);
}

// --- Comparison with the previous month ---

function renderMonthCompare(currentTotals, currentSpent) {
  const prev = addMonths(state.resumoMonth, -1);
  const prevTotals = totalForMonthByCategory(prev.year, prev.month);
  const prevSpent = totalForMonth(prev.year, prev.month);

  const row = (label, before, after, strong) => {
    const diff = after - before;
    const cls = diff > 0.005 ? 'balance-negative' : diff < -0.005 ? 'balance-positive' : '';
    const arrow = diff > 0.005 ? '▲' : diff < -0.005 ? '▼' : '=';
    const pct = before > 0 ? ` (${diff >= 0 ? '+' : '−'}${Math.round((Math.abs(diff) / before) * 100)}%)` : '';
    return `<tr class="${strong ? 'compare-total' : ''}">
      <td>${label}</td>
      <td>${formatAmount(before)}</td>
      <td>${formatAmount(after)}</td>
      <td class="${cls}">${arrow} ${formatAmount(Math.abs(diff))}${pct}</td>
    </tr>`;
  };

  document.getElementById('month-compare').innerHTML = `
    <table class="history-table compare-table-el">
      <thead><tr>
        <th></th>
        <th>${formatMonthLabel(prev.year, prev.month)}</th>
        <th>${formatMonthLabel(state.resumoMonth.year, state.resumoMonth.month)}</th>
        <th>Diferença</th>
      </tr></thead>
      <tbody>
        ${CATEGORIES.map((c) => row(c.label, prevTotals[c.id], currentTotals[c.id], false)).join('')}
        ${row('Total', prevSpent, currentSpent, true)}
      </tbody>
    </table>`;
}

// --- CSV export ---

function exportCsv() {
  const catLabel = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));
  const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = state.expenses
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, e.description, catLabel[e.category] || e.category, String(e.amount).replace('.', ','), e.currency].map(cell).join(';'));
  const csv = ['Data;Descrição;Categoria;Valor;Moeda', ...rows].join('\r\n');
  // BOM so Excel reads the accents correctly; ";" matches Portuguese Excel.
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `despesas-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Recurring expenses ---

async function applyRecurring() {
  const rules = await store.getRecurring();
  const t = new Date();
  const todayISO = toISODate(t);
  let created = false;
  for (const rule of rules) {
    const start = rule.startMonth || todayISO.slice(0, 7);
    const done = new Set(rule.generatedMonths || []);
    let y = Number(start.slice(0, 4));
    let m = Number(start.slice(5, 7)) - 1;
    let changed = false;
    while (y < t.getFullYear() || (y === t.getFullYear() && m <= t.getMonth())) {
      const key = `${y}-${String(m + 1).padStart(2, '0')}`;
      const day = Math.min(rule.day, new Date(y, m + 1, 0).getDate());
      const date = toISODate(new Date(y, m, day));
      if (!done.has(key) && date <= todayISO) {
        await store.addExpense({
          date,
          description: rule.description,
          amount: rule.amount,
          currency: rule.currency,
          category: rule.category,
        });
        done.add(key);
        changed = true;
        created = true;
      }
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    if (changed) await store.updateRecurring(rule.id, { generatedMonths: [...done] });
  }
  if (created) state.expenses = await store.getExpenses();
  state.recurring = await store.getRecurring();
}

function renderRecurring() {
  const catLabel = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));
  const list = document.getElementById('recurring-list');
  list.innerHTML = state.recurring.length
    ? state.recurring.map((r) => `
      <div class="simple-row">
        <span class="simple-row-main"><strong>${escapeHtml(r.description)}</strong>
          <span class="invest-card-meta">${catLabel[r.category] || r.category} · todos os meses no dia ${r.day}</span></span>
        <span class="simple-row-amount">${formatAmount(convert(r.amount, r.currency, state.settings.displayCurrency))}</span>
        <button class="btn-icon btn-delete-expense" data-del-recurring="${r.id}" aria-label="Remover despesa recorrente" title="Remover">✕</button>
      </div>`).join('')
    : '<p class="form-hint">Ainda não tens despesas recorrentes.</p>';
}

function wireRecurring() {
  const select = document.getElementById('recurring-category');
  select.innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join('');
  document.getElementById('recurring-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const amount = parseFloat(document.getElementById('recurring-amount').value);
    const day = Math.min(31, Math.max(1, parseInt(document.getElementById('recurring-day').value, 10) || 1));
    if (!(amount > 0)) return;
    await store.addRecurring({
      description: document.getElementById('recurring-desc').value.trim(),
      amount,
      currency: document.getElementById('recurring-currency').value,
      category: select.value,
      day,
    });
    ev.target.reset();
    await applyRecurring();
    render();
  });
  document.getElementById('recurring-list').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-del-recurring]');
    if (!btn) return;
    if (!confirm('Remover esta despesa recorrente? As despesas já criadas mantêm-se.')) return;
    await store.deleteRecurring(btn.dataset.delRecurring);
    state.recurring = await store.getRecurring();
    renderRecurring();
  });
}

// --- Savings goals ---

function renderGoals() {
  const list = document.getElementById('goal-list');
  list.innerHTML = state.goals.length
    ? state.goals.map((g) => {
      if (g.id === state.editingGoalId) {
        return `
      <div class="limit-meter goal-editing" data-goal-card="${g.id}">
        <div class="form-grid">
          <label>Meta
            <input type="text" data-goal-field="name" value="${escapeHtml(g.name)}" />
          </label>
          <label>Objetivo (€)
            <input type="number" data-goal-field="target" min="1" step="1" value="${g.target}" />
          </label>
          <label>Já poupado (€)
            <input type="number" data-goal-field="saved" min="0" step="1" value="${g.saved}" />
          </label>
        </div>
        <div class="goal-actions">
          <button class="btn-primary" data-goal-action="save" data-id="${g.id}">Guardar</button>
          <button class="btn-today" data-goal-action="cancel" data-id="${g.id}">Cancelar</button>
        </div>
      </div>`;
      }
      const ratio = g.target > 0 ? g.saved / g.target : 0;
      const done = ratio >= 1;
      return `
      <div class="limit-meter">
        <div class="limit-meter-head">
          <span><strong>${escapeHtml(g.name)}</strong>${done ? ' 🎉 Meta atingida!' : ''}</span>
          <strong>${formatAmount(budgetDisplay(g.saved))} / ${formatAmount(budgetDisplay(g.target))} · ${Math.round(ratio * 100)}%</strong>
        </div>
        <div class="limit-meter-track"><div class="limit-meter-fill ${done ? 'limit-meter-fill-done' : ''}" style="width:${Math.min(100, ratio * 100)}%"></div></div>
        <div class="goal-actions">
          <button class="btn-today" data-goal-action="add" data-id="${g.id}">+ Adicionar</button>
          <button class="btn-today" data-goal-action="sub" data-id="${g.id}">− Retirar</button>
          <button class="btn-today" data-goal-action="edit" data-id="${g.id}">Editar</button>
          <button class="btn-today btn-delete-expense" data-goal-action="del" data-id="${g.id}">Apagar meta</button>
        </div>
      </div>`;
    }).join('')
    : '<p class="form-hint">Cria a tua primeira meta (viagem, fundo de emergência, computador novo…).</p>';
}

function wireGoals() {
  document.getElementById('goal-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const target = parseFloat(document.getElementById('goal-target').value);
    if (!(target > 0)) return;
    await store.addGoal({
      name: document.getElementById('goal-name').value.trim(),
      target,
      saved: Math.max(0, parseFloat(document.getElementById('goal-saved').value) || 0),
    });
    ev.target.reset();
    state.goals = await store.getGoals();
    renderGoals();
  });
  document.getElementById('goal-list').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-goal-action]');
    if (!btn) return;
    const { goalAction: action, id } = btn.dataset;
    const goal = state.goals.find((g) => g.id === id);
    if (!goal) return;
    if (action === 'edit') {
      state.editingGoalId = id;
      renderGoals();
      return;
    }
    if (action === 'cancel') {
      state.editingGoalId = null;
      renderGoals();
      return;
    }
    if (action === 'save') {
      const card = btn.closest('[data-goal-card]');
      const field = (name) => card.querySelector(`[data-goal-field="${name}"]`).value;
      const target = parseFloat(field('target'));
      if (!(target > 0)) {
        alert('O objetivo tem de ser maior que zero.');
        return;
      }
      await store.updateGoal(id, {
        name: field('name').trim() || goal.name,
        target,
        saved: Math.max(0, parseFloat(field('saved')) || 0),
      });
      state.editingGoalId = null;
    } else if (action === 'del') {
      if (!confirm(`Apagar a meta "${goal.name}"?`)) return;
      await store.deleteGoal(id);
    } else {
      const answer = prompt(`${action === 'add' ? 'Quanto queres adicionar' : 'Quanto queres retirar'} (em €)?`) || '';
      const value = parseFloat(answer.replace(',', '.'));
      if (!(value > 0)) return;
      await store.updateGoal(id, { saved: Math.max(0, goal.saved + (action === 'add' ? value : -value)) });
    }
    state.goals = await store.getGoals();
    renderGoals();
  });
}

// --- Year overview ---

const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function availableYears() {
  const years = new Set([now.getFullYear(), state.year]);
  state.expenses.forEach((e) => years.add(parseISODate(e.date).getFullYear()));
  state.investments.forEach((inv) => {
    (inv.movements || []).forEach((m) => years.add(parseISODate(m.date).getFullYear()));
  });
  return [...years].sort((a, b) => b - a);
}

function renderAnos() {
  const year = state.year;
  const picker = document.getElementById('year-picker');
  picker.innerHTML = availableYears()
    .map((y) => `<button type="button" class="year-chip ${y === year ? 'active' : ''}" data-year="${y}" aria-pressed="${y === year}">${y}</button>`)
    .join('');

  // Months that count: all 12 for past years, up to the current month for this
  // year, and just January for a year that hasn't started.
  const counted = year < now.getFullYear() ? 12 : year === now.getFullYear() ? now.getMonth() + 1 : 0;
  const budget = budgetDisplay(BUDGET_TOTAL_EUR);

  const monthly = MONTH_SHORT.map((_, m) => totalForMonth(year, m));
  const spent = monthly.reduce((a, b) => a + b, 0);
  const invested = MONTH_SHORT.reduce((sum, _, m) => sum + investedInMonth(year, m), 0);
  const earnings = MONTH_SHORT.reduce((sum, _, m) => sum + investmentEarningsForMonth(year, m), 0);
  const okMonths = monthly.slice(0, counted).filter((v) => v <= budget).length;

  document.getElementById('year-spent').textContent = formatAmount(spent);
  document.getElementById('year-spent-detail').textContent = `${state.expenses.filter((e) => parseISODate(e.date).getFullYear() === year).length} despesas registadas`;
  const monthlyIncome = MONTH_SHORT.map((_, m) => incomeForMonth(year, m));
  const incomeTotal = monthlyIncome.reduce((a, b) => a + b, 0);
  const incomeCount = state.incomes.filter((i) => parseISODate(i.date).getFullYear() === year).length;
  document.getElementById('year-incomes').textContent = formatAmount(incomeTotal);
  document.getElementById('year-incomes-detail').textContent = `${incomeCount} ${incomeCount === 1 ? 'entrada' : 'entradas'} · sobra ${formatAmount(incomeTotal - spent)} face aos gastos`;
  document.getElementById('year-avg').textContent = counted ? formatAmount(spent / counted) : formatAmount(0);
  document.getElementById('year-avg-detail').textContent = counted ? `em ${counted} ${counted === 1 ? 'mês' : 'meses'}` : 'ano ainda não começou';
  document.getElementById('year-invested').textContent = formatAmount(invested);
  document.getElementById('year-earnings').textContent = `Ganhos de investimento ${formatAmount(earnings)}`;
  const okEl = document.getElementById('year-ok-months');
  okEl.textContent = counted ? `${okMonths} / ${counted}` : '–';
  okEl.className = `stat-value ${counted && okMonths === counted ? 'balance-positive' : ''}`;

  const bars = monthly.map((value, m) => ({
    label: MONTH_SHORT[m],
    dateLabel: '',
    value,
    threshold: budget,
    colorClass: '',
  }));
  renderWeekChart(document.getElementById('year-chart-container'), bars, formatAmount, `Gastos por mês em ${year}`);

  const incomeBars = monthlyIncome.map((value, m) => ({
    label: MONTH_SHORT[m],
    dateLabel: '',
    value,
    threshold: null,
    colorClass: 'chart-bar-neutral',
  }));
  renderWeekChart(document.getElementById('year-income-chart-container'), incomeBars, formatAmount, `Rendimentos por mês em ${year}`);

  const catTotals = {};
  CATEGORIES.forEach((c) => (catTotals[c.id] = 0));
  MONTH_SHORT.forEach((_, m) => {
    const t = totalForMonthByCategory(year, m);
    CATEGORIES.forEach((c) => (catTotals[c.id] += t[c.id]));
  });
  document.getElementById('year-categories').innerHTML = `
    <table class="history-table compare-table-el">
      <thead><tr><th></th><th>Total</th><th>% do ano</th></tr></thead>
      <tbody>
        ${CATEGORIES.map((c) => `<tr><td>${c.label}</td><td>${formatAmount(catTotals[c.id])}</td><td>${spent > 0 ? Math.round((catTotals[c.id] / spent) * 100) : 0}%</td></tr>`).join('')}
        <tr class="compare-total"><td>Total</td><td>${formatAmount(spent)}</td><td>${spent > 0 ? '100%' : '0%'}</td></tr>
      </tbody>
    </table>`;
}

function wireYearPicker() {
  document.getElementById('year-picker').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-year]');
    if (!btn) return;
    state.year = Number(btn.dataset.year);
    renderAnos();
  });
}

// --- Incomes ("Rendimentos") ---

const INCOME_SOURCES = {
  ordenado: 'Ordenado',
  freelance: 'Trabalho extra',
  subsidio: 'Subsídio',
  outros: 'Outros',
};

function sumIncomes(predicate) {
  return state.incomes.reduce((sum, i) => {
    const d = parseISODate(i.date);
    return predicate(d) ? sum + convert(i.amount, i.currency, state.settings.displayCurrency) : sum;
  }, 0);
}

function incomeForMonth(year, month) {
  return sumIncomes((d) => d.getFullYear() === year && d.getMonth() === month);
}

function renderRendimentos() {
  const { year, month } = state.incomeMonth;
  document.getElementById('income-month-label').textContent = formatMonthLabel(year, month);

  const monthItems = state.incomes
    .filter((i) => {
      const d = parseISODate(i.date);
      return d.getFullYear() === year && d.getMonth() === month;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const monthTotal = incomeForMonth(year, month);
  const yearTotal = sumIncomes((d) => d.getFullYear() === year);
  const counted = year < now.getFullYear() ? 12 : year === now.getFullYear() ? now.getMonth() + 1 : 1;
  const yearCount = state.incomes.filter((i) => parseISODate(i.date).getFullYear() === year).length;

  document.getElementById('income-month-total').textContent = formatAmount(monthTotal);
  document.getElementById('income-month-detail').textContent = `${monthItems.length} ${monthItems.length === 1 ? 'entrada' : 'entradas'}`;
  document.getElementById('income-year-total').textContent = formatAmount(yearTotal);
  document.getElementById('income-year-detail').textContent = `${yearCount} ${yearCount === 1 ? 'entrada' : 'entradas'} em ${year}`;
  document.getElementById('income-year-avg').textContent = formatAmount(yearTotal / counted);

  document.getElementById('income-list').innerHTML = monthItems.length
    ? monthItems.map((i) => `
      <div class="simple-row">
        <span class="simple-row-main"><strong>${escapeHtml(i.description || INCOME_SOURCES[i.source] || 'Rendimento')}</strong>
          <span class="invest-card-meta">${formatShortDate(parseISODate(i.date))} · ${INCOME_SOURCES[i.source] || 'Outros'}</span></span>
        <span class="simple-row-amount balance-positive">+${formatAmount(convert(i.amount, i.currency, state.settings.displayCurrency))}</span>
        <button class="btn-icon btn-delete-expense" data-del-income="${i.id}" aria-label="Remover rendimento" title="Remover">✕</button>
      </div>`).join('')
    : '<p class="form-hint">Ainda não registaste rendimentos neste mês.</p>';
}

function wireIncomes() {
  const dateInput = document.getElementById('income-date');
  dateInput.value = toISODate(new Date());
  document.getElementById('btn-prev-income-month').addEventListener('click', () => {
    state.incomeMonth = addMonths(state.incomeMonth, -1);
    renderRendimentos();
  });
  document.getElementById('btn-next-income-month').addEventListener('click', () => {
    state.incomeMonth = addMonths(state.incomeMonth, 1);
    renderRendimentos();
  });
  document.getElementById('btn-current-income-month').addEventListener('click', () => {
    state.incomeMonth = { year: now.getFullYear(), month: now.getMonth() };
    renderRendimentos();
  });
  document.getElementById('income-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const amount = parseFloat(document.getElementById('income-amount').value);
    if (!(amount > 0) || !dateInput.value) return;
    await store.addIncome({
      date: dateInput.value,
      description: document.getElementById('income-desc').value.trim(),
      amount,
      currency: document.getElementById('income-currency').value,
      source: document.getElementById('income-source').value,
    });
    const d = parseISODate(dateInput.value);
    state.incomeMonth = { year: d.getFullYear(), month: d.getMonth() };
    ev.target.reset();
    dateInput.value = toISODate(new Date());
    state.incomes = await store.getIncomes();
    render();
  });
  document.getElementById('income-list').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-del-income]');
    if (!btn || !confirm('Remover este rendimento?')) return;
    await store.deleteIncome(btn.dataset.delIncome);
    state.incomes = await store.getIncomes();
    render();
  });
}

function wireGlobalEvents() {
  wireIncomes();
  wireYearPicker();
  document.getElementById('btn-export-csv').addEventListener('click', exportCsv);
  el.btnPrevWeek.addEventListener('click', () => {
    state.weekMonday = addDays(state.weekMonday, -7);
    render();
  });
  el.btnNextWeek.addEventListener('click', () => {
    state.weekMonday = addDays(state.weekMonday, 7);
    render();
  });
  el.btnToday.addEventListener('click', () => {
    state.weekMonday = getMonday(new Date());
    render();
  });
  el.currencyButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.settings = await store.updateSettings({ displayCurrency: btn.dataset.currency });
      render();
    });
  });
  el.btnRefreshRate.addEventListener('click', async () => {
    el.rateInfo.textContent = 'A atualizar taxa de câmbio…';
    state.rate = await getRate({ forceRefresh: true });
    renderRateInfo();
    render();
  });
  el.btnExportBackup.addEventListener('click', async () => {
    const backup = await store.exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `despesas-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  el.btnImportBackup.addEventListener('click', () => {
    el.inputImportBackup.click();
  });
  el.inputImportBackup.addEventListener('change', async () => {
    const file = el.inputImportBackup.files[0];
    el.inputImportBackup.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!confirm('Isto substitui todas as despesas, investimentos e configurações atuais pelas do ficheiro. Continuar?')) return;
      await store.importBackup(data);
      state.settings = await store.getSettings();
      state.expenses = await store.getExpenses();
      state.investments = await store.getInvestments();
      state.goals = await store.getGoals();
      state.incomes = await store.getIncomes();
      state.recurring = await store.getRecurring();
      render();
      alert('Backup importado com sucesso.');
    } catch (err) {
      alert(`Não foi possível importar o ficheiro: ${err.message}`);
    }
  });
  el.viewLinks.forEach((link) => {
    link.addEventListener('click', () => showView(link.dataset.view));
  });
  showView(state.view);
  el.btnPrevMonth.addEventListener('click', () => {
    state.resumoMonth = addMonths(state.resumoMonth, -1);
    renderResumo();
  });
  el.btnNextMonth.addEventListener('click', () => {
    state.resumoMonth = addMonths(state.resumoMonth, 1);
    renderResumo();
  });
  el.btnCurrentMonth.addEventListener('click', () => {
    state.resumoMonth = { year: now.getFullYear(), month: now.getMonth() };
    renderResumo();
  });
}

const AVATAR_KEY = 'contas_app_avatar';

function setupAvatar() {
  const img = document.getElementById('avatar-img');
  const placeholder = document.getElementById('avatar-placeholder');
  const input = document.getElementById('input-avatar');
  const show = (src) => {
    img.src = src;
    img.hidden = false;
    placeholder.style.display = 'none';
  };
  try {
    const saved = localStorage.getItem(AVATAR_KEY);
    if (saved) show(saved);
  } catch (e) {}
  document.getElementById('btn-avatar').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        // Crop to a centred square and shrink so it fits comfortably in localStorage.
        const size = 160;
        const side = Math.min(image.width, image.height);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d').drawImage(
          image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size,
        );
        const data = canvas.toDataURL('image/jpeg', 0.85);
        try {
          localStorage.setItem(AVATAR_KEY, data);
        } catch (e) {}
        show(data);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
    input.value = '';
  });
}

async function init() {
  setupAvatar();
  state.settings = await store.getSettings();
  state.expenses = await store.getExpenses();
  state.investments = await store.getInvestments();
  state.rate = await getRate();
  state.goals = await store.getGoals();
  state.incomes = await store.getIncomes();
  await applyRecurring();
  wireRecurring();
  wireGoals();
  wireGlobalEvents();
  wireInvestForm();
  render();
}

init();
})();
