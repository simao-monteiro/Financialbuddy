// Persistence layer. Backed by localStorage today; every function is async
// so this can be swapped for real HTTP calls later without touching callers.
// Exposed as window.ContasStore (plain script, no ES modules) so the site
// works when index.html is opened directly by double-click (file://),
// which Chrome blocks for <script type="module">.

(function (global) {
  const EXPENSES_KEY = 'contas_expenses_v1';
  const SETTINGS_KEY = 'contas_settings_v1';
  const INVESTMENTS_KEY = 'contas_investments_v1';
  const GOALS_KEY = 'contas_goals_v1';
  const RECURRING_KEY = 'contas_recurring_v1';
  const INCOMES_KEY = 'contas_incomes_v1';

  // monthlyIncome (always in EUR) is the salary used on the "Balanço"
  // page to compare against that month's spending.
  const DEFAULT_SETTINGS = {
    displayCurrency: 'EUR',
    monthlyIncome: 0,
  };

  const DEFAULT_CATEGORY = 'comida';

  function genId() {
    if (global.crypto?.randomUUID) return global.crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  async function getExpenses() {
    return readJSON(EXPENSES_KEY, []).map((e) => ({ category: DEFAULT_CATEGORY, ...e }));
  }

  async function addExpense({ date, description, amount, currency, category }) {
    const expenses = readJSON(EXPENSES_KEY, []);
    const expense = {
      id: genId(),
      date,
      description: description || '',
      amount,
      currency,
      category: category || DEFAULT_CATEGORY,
    };
    expenses.push(expense);
    writeJSON(EXPENSES_KEY, expenses);
    return expense;
  }

  async function updateExpense(id, patch) {
    const expenses = readJSON(EXPENSES_KEY, []);
    const idx = expenses.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    expenses[idx] = { ...expenses[idx], ...patch };
    writeJSON(EXPENSES_KEY, expenses);
    return expenses[idx];
  }

  async function deleteExpense(id) {
    const expenses = readJSON(EXPENSES_KEY, []).filter((e) => e.id !== id);
    writeJSON(EXPENSES_KEY, expenses);
  }

  // Investments used to have a single amount/annualRate/startDate. They now keep
  // a dated history: `movements` (deposits > 0, withdrawals < 0) and `rates`
  // (annual % in force from each date). Old records are converted on read.
  function migrateInvestment(inv) {
    if (Array.isArray(inv.movements)) return inv;
    const { amount, annualRate, startDate, ...rest } = inv;
    return {
      ...rest,
      movements: [{ id: genId(), date: startDate, amount: amount || 0 }],
      rates: [{ id: genId(), date: startDate, rate: annualRate || 0 }],
    };
  }

  function readInvestments() {
    const raw = readJSON(INVESTMENTS_KEY, []);
    const investments = raw.map(migrateInvestment);
    // Persist the conversion so generated ids stay stable between reads.
    if (investments.some((inv, i) => inv !== raw[i])) writeJSON(INVESTMENTS_KEY, investments);
    return investments;
  }

  async function getInvestments() {
    return readInvestments();
  }

  // type: 'etf' | 'cash' | 'shares'; interestType: 'composto' | 'dividendo';
  // annualRate is a percentage (e.g. 4.5 for 4.5%/year).
  async function addInvestment({ name, type, interestType, amount, currency, annualRate, startDate }) {
    const investments = readInvestments();
    const investment = {
      id: genId(),
      name: name || '',
      type,
      interestType,
      currency,
      movements: [{ id: genId(), date: startDate, amount }],
      rates: [{ id: genId(), date: startDate, rate: annualRate }],
    };
    investments.push(investment);
    writeJSON(INVESTMENTS_KEY, investments);
    return investment;
  }

  async function updateInvestment(id, patch) {
    const investments = readInvestments();
    const idx = investments.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    investments[idx] = { ...investments[idx], ...patch };
    writeJSON(INVESTMENTS_KEY, investments);
    return investments[idx];
  }

  async function deleteInvestment(id) {
    const investments = readInvestments().filter((i) => i.id !== id);
    writeJSON(INVESTMENTS_KEY, investments);
  }

  // Savings goals: target and saved are always in EUR.
  async function getGoals() {
    return readJSON(GOALS_KEY, []);
  }

  async function addGoal({ name, target, saved }) {
    const goals = readJSON(GOALS_KEY, []);
    const goal = { id: genId(), name: name || '', target, saved: saved || 0 };
    goals.push(goal);
    writeJSON(GOALS_KEY, goals);
    return goal;
  }

  async function updateGoal(id, patch) {
    const goals = readJSON(GOALS_KEY, []);
    const idx = goals.findIndex((g) => g.id === id);
    if (idx === -1) return null;
    goals[idx] = { ...goals[idx], ...patch };
    writeJSON(GOALS_KEY, goals);
    return goals[idx];
  }

  async function deleteGoal(id) {
    writeJSON(GOALS_KEY, readJSON(GOALS_KEY, []).filter((g) => g.id !== id));
  }

  // Recurring expenses: a rule adds one expense per month on `day`.
  // `generatedMonths` ("YYYY-MM") remembers which months were already created,
  // so deleting a generated expense does not bring it back.
  async function getRecurring() {
    return readJSON(RECURRING_KEY, []);
  }

  async function addRecurring({ description, amount, currency, category, day }) {
    const rules = readJSON(RECURRING_KEY, []);
    const rule = {
      id: genId(),
      description: description || '',
      amount,
      currency,
      category: category || DEFAULT_CATEGORY,
      day,
      startMonth: new Date().toISOString().slice(0, 7),
      generatedMonths: [],
    };
    rules.push(rule);
    writeJSON(RECURRING_KEY, rules);
    return rule;
  }

  async function updateRecurring(id, patch) {
    const rules = readJSON(RECURRING_KEY, []);
    const idx = rules.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    rules[idx] = { ...rules[idx], ...patch };
    writeJSON(RECURRING_KEY, rules);
    return rules[idx];
  }

  async function deleteRecurring(id) {
    writeJSON(RECURRING_KEY, readJSON(RECURRING_KEY, []).filter((r) => r.id !== id));
  }

  // Incomes (money received): source is 'ordenado' | 'freelance' | 'subsidio' | 'outros'.
  async function getIncomes() {
    return readJSON(INCOMES_KEY, []);
  }

  async function addIncome({ date, description, amount, currency, source }) {
    const incomes = readJSON(INCOMES_KEY, []);
    const income = { id: genId(), date, description: description || '', amount, currency, source: source || 'outros' };
    incomes.push(income);
    writeJSON(INCOMES_KEY, incomes);
    return income;
  }

  async function deleteIncome(id) {
    writeJSON(INCOMES_KEY, readJSON(INCOMES_KEY, []).filter((i) => i.id !== id));
  }

  async function getSettings() {
    return { ...DEFAULT_SETTINGS, ...readJSON(SETTINGS_KEY, {}) };
  }

  async function updateSettings(patch) {
    const settings = { ...(await getSettings()), ...patch };
    writeJSON(SETTINGS_KEY, settings);
    return settings;
  }

  async function exportBackup() {
    return {
      version: 3,
      exportedAt: new Date().toISOString(),
      expenses: readJSON(EXPENSES_KEY, []),
      investments: readInvestments(),
      settings: readJSON(SETTINGS_KEY, {}),
      goals: readJSON(GOALS_KEY, []),
      recurring: readJSON(RECURRING_KEY, []),
      incomes: readJSON(INCOMES_KEY, []),
    };
  }

  async function importBackup(data) {
    if (!data || !Array.isArray(data.expenses)) {
      throw new Error('Ficheiro de backup inválido: falta a lista de despesas.');
    }
    writeJSON(EXPENSES_KEY, data.expenses);
    // Backups from before investments existed (version 1) have no list; keep current ones.
    if (Array.isArray(data.investments)) writeJSON(INVESTMENTS_KEY, data.investments);
    if (data.settings) writeJSON(SETTINGS_KEY, data.settings);
    if (Array.isArray(data.goals)) writeJSON(GOALS_KEY, data.goals);
    if (Array.isArray(data.recurring)) writeJSON(RECURRING_KEY, data.recurring);
    if (Array.isArray(data.incomes)) writeJSON(INCOMES_KEY, data.incomes);
  }

  global.ContasStore = {
    getExpenses,
    addExpense,
    updateExpense,
    deleteExpense,
    genId,
    getInvestments,
    addInvestment,
    updateInvestment,
    deleteInvestment,
    getGoals,
    addGoal,
    updateGoal,
    deleteGoal,
    getRecurring,
    addRecurring,
    updateRecurring,
    deleteRecurring,
    getIncomes,
    addIncome,
    deleteIncome,
    getSettings,
    updateSettings,
    exportBackup,
    importBackup,
  };
})(window);
