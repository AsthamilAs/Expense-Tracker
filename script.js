/* ==========================================================================
   VAULT — EXPENSE TRACKER
   Vanilla JavaScript app logic. Everything lives in this one file:
   data storage, rendering, charts, filters, and event handling.

   Sections:
   1. Constants & app state
   2. Local storage helpers
   3. Utility/formatting helpers
   4. Rendering: dashboard, stats, balance card
   5. Rendering: transaction lists
   6. Charts (Chart.js)
   7. Modal: add / edit transaction
   8. Delete confirmation
   9. Search, filter, sort
   10. Theme toggle (dark/light)
   11. View switching (dashboard / transactions / analytics)
   12. Toast notifications
   13. Event wiring & init
   ========================================================================== */

/* ---------- 1. CONSTANTS & APP STATE ---------- */

// Category definitions: each has a display name, emoji icon, and chart color.
const CATEGORIES = {
  expense: [
    { name: "Food & Dining",     icon: "🍔", color: "#FF6B6B" },
    { name: "Transport",         icon: "🚗", color: "#F5C264" },
    { name: "Shopping",          icon: "🛍️", color: "#A78BFA" },
    { name: "Bills & Utilities", icon: "💡", color: "#60A5FA" },
    { name: "Entertainment",     icon: "🎬", color: "#F472B6" },
    { name: "Health",            icon: "💊", color: "#34D399" },
    { name: "Education",         icon: "📚", color: "#818CF8" },
    { name: "Other",             icon: "📦", color: "#9CA3AF" },
  ],
  income: [
    { name: "Salary",     icon: "💼", color: "#00D9A3" },
    { name: "Freelance",  icon: "💻", color: "#22D3EE" },
    { name: "Investment", icon: "📈", color: "#F5C264" },
    { name: "Gift",       icon: "🎁", color: "#F472B6" },
    { name: "Other",      icon: "📦", color: "#9CA3AF" },
  ],
};

const STORAGE_KEY = "vault_expense_tracker_transactions";
const THEME_KEY = "vault_expense_tracker_theme";

// In-memory copy of all transactions. Kept in sync with localStorage.
let transactions = [];

// The transaction type currently selected inside the Add/Edit modal.
let currentModalType = "expense";

// Chart.js instances, kept so we can destroy/redraw them when data or theme changes.
let cashflowChartInstance = null;
let categoryChartInstance = null;
let trendChartInstance = null;
let categoryChart2Instance = null;

/* ---------- 2. LOCAL STORAGE HELPERS ---------- */

// Save the current transactions array to localStorage as JSON.
function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

// Load transactions from localStorage. If none exist yet (first run),
// seed the app with a few sample transactions so the dashboard isn't empty.
function loadTransactions() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    transactions = JSON.parse(stored);
  } else {
    transactions = getSampleTransactions();
    saveTransactions();
  }
}

// A handful of realistic starter transactions, dated across recent months,
// so charts and lists look good the very first time someone opens the app.
function getSampleTransactions() {
  const today = new Date();
  const daysAgo = (n) => {
    const d = new Date(today);
    d.setDate(d.getDate() - n);
    return d.toISOString().split("T")[0];
  };
  return [
    { id: "s1", type: "income",  amount: 4200,  category: "Salary",         description: "Monthly salary",         date: daysAgo(2) },
    { id: "s2", type: "expense", amount: 62.50, category: "Food & Dining",  description: "Grocery run",             date: daysAgo(1) },
    { id: "s3", type: "expense", amount: 18.00, category: "Transport",      description: "Uber to work",            date: daysAgo(3) },
    { id: "s4", type: "expense", amount: 1200,  category: "Bills & Utilities", description: "Rent payment",         date: daysAgo(5) },
    { id: "s5", type: "income",  amount: 650,   category: "Freelance",      description: "Logo design project",    date: daysAgo(10) },
    { id: "s6", type: "expense", amount: 89.99, category: "Shopping",       description: "New running shoes",       date: daysAgo(12) },
    { id: "s7", type: "expense", amount: 45.00, category: "Entertainment",  description: "Movie night",             date: daysAgo(20) },
    { id: "s8", type: "expense", amount: 32.20, category: "Health",         description: "Pharmacy",                date: daysAgo(35) },
    { id: "s9", type: "income",  amount: 4200,  category: "Salary",         description: "Monthly salary",         date: daysAgo(33) },
    { id: "s10", type: "expense", amount: 150.00, category: "Bills & Utilities", description: "Electricity bill",  date: daysAgo(40) },
    { id: "s11", type: "expense", amount: 75.30, category: "Food & Dining", description: "Dinner with friends",     date: daysAgo(48) },
    { id: "s12", type: "income",  amount: 300,   category: "Investment",    description: "Dividend payout",        date: daysAgo(55) },
  ];
}

/* ---------- 3. UTILITY / FORMATTING HELPERS ---------- */

// Format a number as USD currency, e.g. 1234.5 -> "$1,234.50"
function formatCurrency(amount) {
  return "$" + amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Format a YYYY-MM-DD date string into something readable, e.g. "Mar 14, 2026"
function formatDate(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Look up icon/color info for a given category name and type.
function getCategoryMeta(type, categoryName) {
  const list = CATEGORIES[type] || CATEGORIES.expense;
  return list.find((c) => c.name === categoryName) || { icon: "📦", color: "#9CA3AF" };
}

// Generate a reasonably unique ID for a new transaction.
function generateId() {
  return "tx_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
}

// Compute totals: income, expenses, balance, savings rate.
function calculateTotals(list) {
  const income = list.filter((t) => t.type === "income").reduce((sum, t) => sum + t.amount, 0);
  const expenses = list.filter((t) => t.type === "expense").reduce((sum, t) => sum + t.amount, 0);
  const balance = income - expenses;
  const savingsRate = income > 0 ? Math.max(0, (balance / income) * 100) : 0;
  return { income, expenses, balance, savingsRate };
}

/* ---------- 4. RENDERING: DASHBOARD, STATS, BALANCE CARD ---------- */

// Animate a number counting up from its previous displayed value to a new one.
// Gives the dashboard a "live" fintech feel without being distracting.
function animateNumber(el, newValue, formatter) {
  const oldValue = parseFloat(el.dataset.rawValue || "0");
  const duration = 500;
  const startTime = performance.now();

  function tick(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    // Ease-out curve for a natural deceleration
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = oldValue + (newValue - oldValue) * eased;
    el.textContent = formatter(current);
    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      el.dataset.rawValue = newValue;
    }
  }
  requestAnimationFrame(tick);
}

// Re-render the balance card, stat cards, and everything derived from totals.
function renderDashboardStats() {
  const { income, expenses, balance, savingsRate } = calculateTotals(transactions);

  animateNumber(document.getElementById("balanceAmount"), balance, formatCurrency);
  animateNumber(document.getElementById("totalIncome"), income, formatCurrency);
  animateNumber(document.getElementById("totalExpenses"), expenses, formatCurrency);

  const savingsEl = document.getElementById("savingsRate");
  savingsEl.textContent = savingsRate.toFixed(0) + "%";
  savingsEl.classList.add("pulse");
  setTimeout(() => savingsEl.classList.remove("pulse"), 400);
}

/* ---------- 5. RENDERING: TRANSACTION LISTS ---------- */

// Build the HTML for a single transaction row.
function renderTxItem(tx) {
  const meta = getCategoryMeta(tx.type, tx.category);
  const sign = tx.type === "income" ? "+" : "-";
  return `
    <div class="tx-item" data-id="${tx.id}">
      <div class="tx-icon" style="background:${meta.color}22; color:${meta.color}">${meta.icon}</div>
      <div class="tx-info">
        <div class="tx-desc">${escapeHtml(tx.description)}</div>
        <div class="tx-meta">${tx.category} · ${formatDate(tx.date)}</div>
      </div>
      <div class="tx-amount ${tx.type}">${sign}${formatCurrency(tx.amount)}</div>
      <div class="tx-actions">
        <button class="icon-btn edit-btn" data-id="${tx.id}" aria-label="Edit">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="icon-btn delete-btn" data-id="${tx.id}" aria-label="Delete">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
        </button>
      </div>
    </div>`;
}

// Escape user-entered text before inserting it into innerHTML, to avoid
// broken markup if someone types characters like < or & in a description.
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Render the "Recent activity" preview list on the dashboard (5 most recent).
function renderRecentList() {
  const container = document.getElementById("recentTxList");
  const sorted = [...transactions].sort((a, b) => new Date(b.date) - new Date(a.date));
  const recent = sorted.slice(0, 5);
  container.innerHTML = recent.length
    ? recent.map(renderTxItem).join("")
    : `<div class="empty-state"><p>No transactions yet.</p><span>Add your first transaction to get started.</span></div>`;
}

// Render the full, filterable transaction list on the Transactions view.
function renderFullList() {
  const filtered = getFilteredTransactions();
  const container = document.getElementById("fullTxList");
  const emptyState = document.getElementById("emptyState");

  if (filtered.length === 0) {
    container.innerHTML = "";
    emptyState.style.display = "block";
  } else {
    emptyState.style.display = "none";
    container.innerHTML = filtered.map(renderTxItem).join("");
  }
}

/* ---------- 6. CHARTS (Chart.js) ---------- */

// Read current theme colors so charts match dark/light mode.
function getChartTheme() {
  const isLight = document.body.classList.contains("light-mode");
  return {
    text: isLight ? "#5C6673" : "#8B96A5",
    grid: isLight ? "#E4E9EE" : "#232C38",
    income: "#00D9A3",
    expense: "#FF6B6B",
  };
}

// Group transactions by month for the last N months, returning income/expense sums.
function getMonthlyBreakdown(monthsBack) {
  const now = new Date();
  const months = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString("en-US", { month: "short" }), income: 0, expense: 0 });
  }
  transactions.forEach((tx) => {
    const d = new Date(tx.date + "T00:00:00");
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const month = months.find((m) => m.key === key);
    if (month) {
      if (tx.type === "income") month.income += tx.amount;
      else month.expense += tx.amount;
    }
  });
  return months;
}

// Sum expenses per category (used for the doughnut charts + legends + top list).
function getCategoryTotals() {
  const totals = {};
  transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => {
      totals[t.category] = (totals[t.category] || 0) + t.amount;
    });
  return totals;
}

// Draw / redraw the "Cash flow" bar chart (income vs expenses per month).
function renderCashflowChart() {
  const theme = getChartTheme();
  const months = getMonthlyBreakdown(6);
  const ctx = document.getElementById("cashflowChart").getContext("2d");

  if (cashflowChartInstance) cashflowChartInstance.destroy();
  cashflowChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: months.map((m) => m.label),
      datasets: [
        { label: "Income", data: months.map((m) => m.income), backgroundColor: theme.income, borderRadius: 6, maxBarThickness: 22 },
        { label: "Expenses", data: months.map((m) => m.expense), backgroundColor: theme.expense, borderRadius: 6, maxBarThickness: 22 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 700, easing: "easeOutQuart" },
      plugins: {
        legend: { position: "top", align: "end", labels: { color: theme.text, boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: "circle", font: { family: "Inter", size: 12 } } },
        tooltip: { callbacks: { label: (ctx) => ctx.dataset.label + ": " + formatCurrency(ctx.raw) } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: theme.text, font: { family: "Inter", size: 11.5 } } },
        y: { grid: { color: theme.grid }, ticks: { color: theme.text, font: { family: "Inter", size: 11 }, callback: (v) => "$" + v } },
      },
    },
  });
}

// Draw / redraw a category doughnut chart into the given canvas ID,
// and populate a matching legend list (used for both dashboard + analytics).
function renderCategoryDoughnut(canvasId, legendId, existingInstanceSetter, existingInstanceGetter) {
  const theme = getChartTheme();
  const totals = getCategoryTotals();
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const ctx = document.getElementById(canvasId).getContext("2d");

  const labels = entries.map((e) => e[0]);
  const data = entries.map((e) => e[1]);
  const colors = labels.map((name) => getCategoryMeta("expense", name).color);

  const prevInstance = existingInstanceGetter();
  if (prevInstance) prevInstance.destroy();

  const newInstance = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{ data, backgroundColor: colors, borderWidth: 2, borderColor: theme.grid === "#232C38" ? "#141B24" : "#FFFFFF", hoverOffset: 6 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      animation: { duration: 700, easing: "easeOutQuart" },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => ctx.label + ": " + formatCurrency(ctx.raw) } },
      },
    },
  });
  existingInstanceSetter(newInstance);

  // Build the text legend under the chart
  const legendEl = document.getElementById(legendId);
  const total = data.reduce((a, b) => a + b, 0) || 1;
  legendEl.innerHTML = entries
    .slice(0, 6)
    .map(([name, amount]) => {
      const color = getCategoryMeta("expense", name).color;
      const pct = ((amount / total) * 100).toFixed(0);
      return `<div class="legend-item"><span class="legend-dot" style="background:${color}"></span>${name} <span style="color:var(--text-muted); margin-left:4px;">${pct}%</span><span class="legend-amount">${formatCurrency(amount)}</span></div>`;
    })
    .join("") || `<div class="legend-item">No expenses recorded yet.</div>`;
}

// Draw / redraw the "Monthly trend" line chart (net balance per month) on Analytics.
function renderTrendChart() {
  const theme = getChartTheme();
  const months = getMonthlyBreakdown(6);
  const ctx = document.getElementById("trendChart").getContext("2d");

  if (trendChartInstance) trendChartInstance.destroy();
  trendChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: months.map((m) => m.label),
      datasets: [
        {
          label: "Net balance",
          data: months.map((m) => m.income - m.expense),
          borderColor: theme.income,
          backgroundColor: (context) => {
            const chart = context.chart;
            const { ctx, chartArea } = chart;
            if (!chartArea) return null;
            const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, "rgba(0, 217, 163, 0.35)");
            gradient.addColorStop(1, "rgba(0, 217, 163, 0)");
            return gradient;
          },
          fill: true,
          tension: 0.4,
          pointRadius: 4,
          pointBackgroundColor: theme.income,
          pointBorderColor: "transparent",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 700, easing: "easeOutQuart" },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => "Net: " + formatCurrency(ctx.raw) } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: theme.text, font: { family: "Inter", size: 11.5 } } },
        y: { grid: { color: theme.grid }, ticks: { color: theme.text, font: { family: "Inter", size: 11 }, callback: (v) => "$" + v } },
      },
    },
  });
}

// Render the "Top spending categories" progress-bar list on Analytics.
function renderTopCategories() {
  const totals = getCategoryTotals();
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const maxAmount = entries.length ? entries[0][1] : 1;
  const container = document.getElementById("topCategoriesList");

  container.innerHTML = entries.length
    ? entries
        .map(([name, amount]) => {
          const meta = getCategoryMeta("expense", name);
          const pct = (amount / maxAmount) * 100;
          return `
          <div class="top-cat-row">
            <div class="top-cat-label">${meta.icon} ${name}</div>
            <div class="top-cat-bar-track"><div class="top-cat-bar-fill" style="width:${pct}%; background:${meta.color}"></div></div>
            <div class="top-cat-amount">${formatCurrency(amount)}</div>
          </div>`;
        })
        .join("")
    : `<div class="empty-state"><p>Nothing to show yet.</p><span>Add some expenses to see your spending breakdown.</span></div>`;
}

// Redraw every chart currently on screen. Called after data changes or theme toggles.
function renderAllCharts() {
  renderCashflowChart();
  renderCategoryDoughnut(
    "categoryChart", "categoryLegend",
    (inst) => (categoryChartInstance = inst), () => categoryChartInstance
  );
  renderCategoryDoughnut(
    "categoryChart2", "categoryLegend2",
    (inst) => (categoryChart2Instance = inst), () => categoryChart2Instance
  );
  renderTrendChart();
  renderTopCategories();
}

/* ---------- 7. MODAL: ADD / EDIT TRANSACTION ---------- */

// Fill the category <select> in the modal based on the currently chosen type.
function populateCategorySelect() {
  const select = document.getElementById("txCategory");
  const list = CATEGORIES[currentModalType];
  select.innerHTML = list.map((c) => `<option value="${c.name}">${c.icon} ${c.name}</option>`).join("");
}

// Open the modal in "add" mode (blank form) or "edit" mode (pre-filled with a transaction).
function openModal(tx) {
  const overlay = document.getElementById("modalOverlay");
  const form = document.getElementById("txForm");
  const title = document.getElementById("modalTitle");
  form.reset();

  if (tx) {
    title.textContent = "Edit transaction";
    document.getElementById("txId").value = tx.id;
    currentModalType = tx.type;
    populateCategorySelect();
    document.getElementById("txAmount").value = tx.amount;
    document.getElementById("txCategory").value = tx.category;
    document.getElementById("txDescription").value = tx.description;
    document.getElementById("txDate").value = tx.date;
  } else {
    title.textContent = "Add transaction";
    document.getElementById("txId").value = "";
    currentModalType = "expense";
    populateCategorySelect();
    document.getElementById("txDate").value = new Date().toISOString().split("T")[0];
  }

  // Reflect the type toggle buttons
  document.querySelectorAll(".type-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.type === currentModalType);
  });

  overlay.classList.add("open");
}

function closeModal() {
  document.getElementById("modalOverlay").classList.remove("open");
}

// Handle the Add/Edit form submission: create a new transaction or update an existing one.
function handleFormSubmit(e) {
  e.preventDefault();

  const id = document.getElementById("txId").value;
  const amount = parseFloat(document.getElementById("txAmount").value);
  const category = document.getElementById("txCategory").value;
  const description = document.getElementById("txDescription").value.trim();
  const date = document.getElementById("txDate").value;

  if (!amount || amount <= 0 || !description || !date) {
    showToast("Please fill in every field with a valid value.", "error");
    return;
  }

  if (id) {
    // Editing an existing transaction
    const tx = transactions.find((t) => t.id === id);
    Object.assign(tx, { type: currentModalType, amount, category, description, date });
    showToast("Transaction updated.", "success");
  } else {
    // Adding a new transaction
    transactions.push({ id: generateId(), type: currentModalType, amount, category, description, date });
    showToast("Transaction added.", "success");
  }

  saveTransactions();
  closeModal();
  renderEverything();
}

/* ---------- 8. DELETE CONFIRMATION ---------- */

let pendingDeleteId = null;

function openDeleteConfirm(id) {
  pendingDeleteId = id;
  document.getElementById("deleteOverlay").classList.add("open");
}

function closeDeleteConfirm() {
  pendingDeleteId = null;
  document.getElementById("deleteOverlay").classList.remove("open");
}

function confirmDelete() {
  if (pendingDeleteId) {
    transactions = transactions.filter((t) => t.id !== pendingDeleteId);
    saveTransactions();
    renderEverything();
    showToast("Transaction deleted.", "success");
  }
  closeDeleteConfirm();
}

/* ---------- 9. SEARCH, FILTER, SORT ---------- */

// Fill the "All categories" filter dropdown with every category currently in use.
function populateCategoryFilter() {
  const select = document.getElementById("filterCategory");
  const allNames = [...new Set([...CATEGORIES.expense, ...CATEGORIES.income].map((c) => c.name))];
  const current = select.value;
  select.innerHTML = `<option value="all">All categories</option>` + allNames.map((n) => `<option value="${n}">${n}</option>`).join("");
  select.value = current || "all";
}

// Apply the search box, type filter, category filter, and sort order together.
function getFilteredTransactions() {
  const query = document.getElementById("searchInput").value.trim().toLowerCase();
  const type = document.getElementById("filterType").value;
  const category = document.getElementById("filterCategory").value;
  const sort = document.getElementById("sortBy").value;

  let result = transactions.filter((tx) => {
    const matchesQuery = !query || tx.description.toLowerCase().includes(query) || tx.category.toLowerCase().includes(query);
    const matchesType = type === "all" || tx.type === type;
    const matchesCategory = category === "all" || tx.category === category;
    return matchesQuery && matchesType && matchesCategory;
  });

  result.sort((a, b) => {
    if (sort === "date-desc") return new Date(b.date) - new Date(a.date);
    if (sort === "date-asc") return new Date(a.date) - new Date(b.date);
    if (sort === "amount-desc") return b.amount - a.amount;
    if (sort === "amount-asc") return a.amount - b.amount;
    return 0;
  });

  return result;
}

/* ---------- 10. THEME TOGGLE (DARK / LIGHT) ---------- */

function applyTheme(theme) {
  document.body.classList.toggle("light-mode", theme === "light");
  localStorage.setItem(THEME_KEY, theme);
}

function toggleTheme() {
  const isLight = document.body.classList.contains("light-mode");
  applyTheme(isLight ? "dark" : "light");
  renderAllCharts(); // charts need fresh colors for the new theme
}

function loadTheme() {
  const saved = localStorage.getItem(THEME_KEY) || "dark";
  applyTheme(saved);
}

/* ---------- 11. VIEW SWITCHING ---------- */

function switchView(viewName) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById("view-" + viewName).classList.add("active");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });

  // Close the mobile sidebar after navigating
  document.getElementById("sidebar").classList.remove("open");

  // Charts need a re-render whenever their container becomes visible,
  // otherwise Chart.js can size them incorrectly (canvas was hidden at 0 width).
  if (viewName === "dashboard" || viewName === "analytics") {
    renderAllCharts();
  }
}

/* ---------- 12. TOAST NOTIFICATIONS ---------- */

let toastTimeout = null;

function showToast(message, type) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = "toast show " + (type || "success");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 2800);
}

/* ---------- 13. EVENT WIRING & INIT ---------- */

// Re-render every part of the UI. Called after any data mutation.
function renderEverything() {
  renderDashboardStats();
  renderRecentList();
  renderFullList();
  populateCategoryFilter();
  renderAllCharts();
}

function initEventListeners() {
  // Sidebar navigation
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  document.querySelectorAll("[data-goto]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.goto));
  });

  // Mobile menu + theme toggles
  document.getElementById("menuToggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
  });
  document.getElementById("themeToggle").addEventListener("click", toggleTheme);
  document.getElementById("themeToggleMobile").addEventListener("click", toggleTheme);

  // Add transaction buttons (hero + transactions view)
  document.getElementById("addTxBtnHero").addEventListener("click", () => openModal(null));
  document.getElementById("addTxBtn").addEventListener("click", () => openModal(null));

  // Modal close controls
  document.getElementById("closeModal").addEventListener("click", closeModal);
  document.getElementById("cancelBtn").addEventListener("click", closeModal);
  document.getElementById("modalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "modalOverlay") closeModal();
  });

  // Type toggle buttons inside the modal
  document.querySelectorAll(".type-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentModalType = btn.dataset.type;
      document.querySelectorAll(".type-btn").forEach((b) => b.classList.toggle("active", b === btn));
      populateCategorySelect();
    });
  });

  // Form submit
  document.getElementById("txForm").addEventListener("submit", handleFormSubmit);

  // Delegate edit/delete clicks from both transaction lists
  document.body.addEventListener("click", (e) => {
    const editBtn = e.target.closest(".edit-btn");
    const deleteBtn = e.target.closest(".delete-btn");
    if (editBtn) {
      const tx = transactions.find((t) => t.id === editBtn.dataset.id);
      if (tx) openModal(tx);
    }
    if (deleteBtn) {
      openDeleteConfirm(deleteBtn.dataset.id);
    }
  });

  // Delete confirmation modal
  document.getElementById("cancelDelete").addEventListener("click", closeDeleteConfirm);
  document.getElementById("confirmDelete").addEventListener("click", confirmDelete);
  document.getElementById("deleteOverlay").addEventListener("click", (e) => {
    if (e.target.id === "deleteOverlay") closeDeleteConfirm();
  });

  // Search / filter / sort controls on the Transactions view
  document.getElementById("searchInput").addEventListener("input", renderFullList);
  document.getElementById("filterType").addEventListener("change", renderFullList);
  document.getElementById("filterCategory").addEventListener("change", renderFullList);
  document.getElementById("sortBy").addEventListener("change", renderFullList);

  // Escape key closes any open modal
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      closeDeleteConfirm();
    }
  });
}

// App entry point
function init() {
  loadTheme();
  loadTransactions();
  populateCategorySelect();
  populateCategoryFilter();
  initEventListeners();
  renderEverything();
}

document.addEventListener("DOMContentLoaded", init);