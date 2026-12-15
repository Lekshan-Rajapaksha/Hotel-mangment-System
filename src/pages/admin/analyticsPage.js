import { getBookingPaid } from '../../utils/billingHelpers.js';
// src/pages/admin/analyticsPage.js — Admin analytics with profit, income, expenses & payroll summary
import { subscribeAllBookings } from '../../services/bookingService.js';
import { subscribeUtilityBills } from '../../services/utilityBillService.js';
import { subscribeAllSalaryPayments, subscribeEmployees, deleteSalaryPayment } from '../../services/employeeService.js';
import { subscribeCommissions } from '../../services/commissionService.js';
import { subscribeLaundryOrders } from '../../services/laundryService.js';
import { openPrintSalaryBill } from '../../components/printSalaryBill.js';
import { formatCurrency, formatDate, nightCount, MONTHS, toDateStr } from '../../utils/dateHelpers.js';
import { showToast } from '../../utils/toast.js';
import { icon } from '../../components/icons.js';
import Chart from 'chart.js/auto';

let charts = {};
let unsubBookings = null;
let unsubBills = null;
let unsubSalaries = null;
let unsubEmployees = null;
let unsubCommissions = null;
let unsubLaundry = null;

let allBookings = [];
let allUtilityBills = [];
let allSalaryPayments = [];
let allEmployees = [];
let allCommissions = [];
let allLaundryOrders = [];

let activeExpenseTab = 'payroll'; // 'payroll' | 'bills' | 'all'
let currentDateFilter = null; // null for Month/Year, or 'YYYY-MM-DD'
let dateRangeFilter = null;   // { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } or null

function getRecordDateStr(obj) {
  if (!obj) return '';
  const raw = obj.date || obj.paidAt || obj.createdAt;
  if (!raw) return '';
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  const d = raw?.toDate ? raw.toDate() : new Date(raw);
  return isNaN(d.getTime()) ? '' : toDateStr(d);
}

function getBookingCiCoStr(b) {
  let ciStr = '';
  let coStr = '';
  if (b.checkIn) {
    if (typeof b.checkIn === 'string' && /^\d{4}-\d{2}-\d{2}/.test(b.checkIn)) {
      ciStr = b.checkIn.slice(0, 10);
    } else {
      const d = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
      if (!isNaN(d.getTime())) ciStr = toDateStr(d);
    }
  }
  if (b.checkOut) {
    if (typeof b.checkOut === 'string' && /^\d{4}-\d{2}-\d{2}/.test(b.checkOut)) {
      coStr = b.checkOut.slice(0, 10);
    } else {
      const d = b.checkOut?.toDate ? b.checkOut.toDate() : new Date(b.checkOut);
      if (!isNaN(d.getTime())) coStr = toDateStr(d);
    }
  }
  return { ciStr, coStr };
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderAnalyticsPage(container) {
  const currentYear = new Date().getFullYear();

  container.innerHTML = `
    <div class="page-header" style="flex-wrap:wrap; gap:12px">
      <div>
        <h1 class="page-title">${icon('analytics', { size: 26 })} Analytics & Financial Overview</h1>
        <div style="font-size:0.82rem; color:var(--clr-text-muted); margin-top:2px">
          Business insights, income, expenses, net profit, payroll breakdown, and hotel performance metrics
        </div>
      </div>
      <div class="flex gap-2 items-center" style="flex-wrap:wrap">
        <!-- Quick Day & Specific Date Filter -->
        <div class="flex gap-1 items-center" style="background:var(--clr-surface); border:1.5px solid var(--clr-border); border-radius:var(--radius); padding:3px 8px; flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-ghost analytics-quick-btn" id="btn-filter-today" style="padding:4px 10px; font-size:0.8rem; font-weight:600; border-radius:6px" title="Filter Today">Today</button>
          <button type="button" class="btn btn-sm btn-ghost analytics-quick-btn" id="btn-filter-yesterday" style="padding:4px 10px; font-size:0.8rem; font-weight:600; border-radius:6px" title="Filter Yesterday">Yesterday</button>
          <div style="width:1px; height:18px; background:var(--clr-border); margin:0 4px"></div>
          <span style="color:var(--clr-text-muted); display:inline-flex; align-items:center" title="Select Specific Date">${icon('calendar', { size: 15 })}</span>
          <input type="date" id="analytics-date-picker" style="border:none; background:transparent; padding:4px 6px; font-size:0.82rem; color:var(--clr-text); font-family:var(--font); outline:none; cursor:pointer" title="Pick any selected date" />
          <button type="button" class="btn btn-sm btn-ghost" id="btn-clear-date" style="display:none; padding:3px 7px; font-size:0.75rem; color:var(--clr-danger); border:1px solid rgba(239,68,68,0.25); border-radius:4px" title="Clear Date Filter (Switch to Monthly)">✕</button>
        </div>

        <!-- Date Range Filter (From → To) -->
        <div class="flex gap-1 items-center" id="analytics-range-group" style="background:var(--clr-surface); border:1.5px solid var(--clr-border); border-radius:var(--radius); padding:3px 8px; flex-wrap:wrap; margin-left:8px">
          <button type="button" class="btn btn-sm btn-ghost analytics-quick-btn" id="btn-range-last7" style="padding:4px 10px; font-size:0.78rem; font-weight:600; border-radius:6px" title="Last 7 Days">Last 7 Days</button>
          <button type="button" class="btn btn-sm btn-ghost analytics-quick-btn" id="btn-range-last30" style="padding:4px 10px; font-size:0.78rem; font-weight:600; border-radius:6px" title="Last 30 Days">Last 30 Days</button>
          <div style="width:1px; height:18px; background:var(--clr-border); margin:0 6px"></div>
          <span style="color:var(--clr-text-muted); font-size:0.72rem; display:inline-flex; align-items:center; gap:4px">${icon('calendar', { size: 14 })} From</span>
          <input type="date" id="analytics-range-from" style="border:none; background:transparent; padding:4px 6px; font-size:0.82rem; color:var(--clr-text); font-family:var(--font); outline:none; cursor:pointer" />
          <span style="color:var(--clr-text-muted); font-size:0.72rem; margin:0 4px">to</span>
          <input type="date" id="analytics-range-to" style="border:none; background:transparent; padding:4px 6px; font-size:0.82rem; color:var(--clr-text); font-family:var(--font); outline:none; cursor:pointer" />
          <button type="button" class="btn btn-sm btn-ghost" id="btn-apply-range" style="padding:3px 9px; font-size:0.78rem; font-weight:700; border-radius:6px">Apply</button>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-clear-range" style="display:none; padding:3px 7px; font-size:0.75rem; color:var(--clr-danger); border:1px solid rgba(239,68,68,0.25); border-radius:4px" title="Clear Range Filter (Switch to Monthly)">✕</button>
        </div>

        <!-- Month & Year Controls -->
        <div class="flex gap-2 items-center" id="analytics-month-year-group">
          <select class="form-control" id="analytics-month" style="width:150px">
            <option value="all" selected>All Months (${currentYear})</option>
            ${MONTHS.map((m, idx) => `<option value="${idx}">${m}</option>`).join('')}
          </select>
          <select class="form-control" id="analytics-year" style="width:100px">
            ${[0, 1, 2].map(i => {
              const y = currentYear - i;
              return `<option value="${y}" ${i === 0 ? 'selected' : ''}>${y}</option>`;
            }).join('')}
          </select>
        </div>

        <button id="btn-download-pdf" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px; font-size:0.85rem; padding:7px 14px; white-space:nowrap;">
          ${icon('download', { size: 16 })} Download PDF
        </button>
      </div>
    </div>
    <div class="page-body">

      <!-- Active Single-Date Filter Banner -->
      <div id="analytics-active-date-banner" style="display:none; margin-bottom:18px; background:linear-gradient(135deg, rgba(79,114,245,0.08), rgba(99,102,241,0.05)); border:1.5px solid rgba(79,114,245,0.25); border-radius:var(--radius); padding:10px 16px; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <div style="display:inline-flex; align-items:center; gap:8px">
          <span style="color:var(--clr-primary); display:inline-flex; align-items:center">${icon('calendar', { size: 18 })}</span>
          <span id="analytics-active-date-text" style="font-size:0.88rem; font-weight:700; color:var(--clr-text)"></span>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="btn-banner-reset-date" style="padding:4px 12px; font-size:0.78rem; font-weight:600; border:1px solid var(--clr-border);">
          Switch to Monthly / Year View
        </button>
      </div>

      <!-- Active Date Range Filter Banner -->
      <div id="analytics-active-range-banner" style="display:none; margin-bottom:18px; background:linear-gradient(135deg, rgba(16,185,129,0.08), rgba(34,197,94,0.05)); border:1.5px solid rgba(16,185,129,0.25); border-radius:var(--radius); padding:10px 16px; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
        <div style="display:inline-flex; align-items:center; gap:8px">
          <span style="color:var(--clr-success); display:inline-flex; align-items:center">${icon('calendar', { size: 18 })}</span>
          <span id="analytics-active-range-text" style="font-size:0.88rem; font-weight:700; color:var(--clr-text)"></span>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="btn-banner-reset-range" style="padding:4px 12px; font-size:0.78rem; font-weight:600; border:1px solid var(--clr-border);">
          Switch to Monthly / Year View
        </button>
      </div>

      <!-- Hero Financial KPI Cards -->
      <div class="financial-hero-grid">
        <!-- Income Card -->
        <div class="stat-card" id="card-fin-income">
          <div class="stat-icon green">${icon('dollar-sign', { size: 26 })}</div>
          <div style="flex:1">
            <div style="display:flex; justify-content:space-between; align-items:center">
              <div class="stat-label" id="label-fin-income">Total Income (Bookings)</div>
              <span class="badge badge-success" id="badge-fin-income" style="font-size:0.65rem">Revenue</span>
            </div>
            <div class="stat-value" id="fin-income" style="color:var(--clr-success)">—</div>
            <div class="stat-sub" id="fin-income-sub" style="color:var(--clr-text-muted)">Loading bookings...</div>
          </div>
        </div>

        <!-- Expenses Card -->
        <div class="stat-card" id="card-fin-expenses">
          <div class="stat-icon red">${icon('trending-down', { size: 26 })}</div>
          <div style="flex:1">
            <div style="display:flex; justify-content:space-between; align-items:center">
              <div class="stat-label" id="label-fin-expenses">Total Expenses</div>
              <span class="badge badge-danger" style="font-size:0.65rem">Outflow</span>
            </div>
            <div class="stat-value" id="fin-expenses" style="color:var(--clr-danger)">—</div>
            <div class="stat-sub" id="fin-expenses-sub" style="color:var(--clr-text-muted)">Loading expenses...</div>
          </div>
        </div>

        <!-- Profit Card -->
        <div class="stat-card profit-positive" id="card-fin-profit">
          <div class="stat-icon teal" id="fin-profit-icon">${icon('award', { size: 26 })}</div>
          <div style="flex:1">
            <div style="display:flex; justify-content:space-between; align-items:center">
              <div class="stat-label" id="label-fin-profit">Net Profit</div>
              <span class="badge badge-primary" id="fin-profit-badge" style="font-size:0.65rem">Profit</span>
            </div>
            <div class="stat-value" id="fin-profit" style="color:var(--clr-primary)">—</div>
            <div class="stat-sub" id="fin-profit-sub">Margin: —</div>
          </div>
        </div>
      </div>

      <!-- Secondary Breakdown & Operations Stats -->
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-icon amber">${icon('zap', { size: 24 })}</div>
          <div>
            <div class="stat-label">Utility Bills</div>
            <div class="stat-value" id="stat-bills">—</div>
            <div class="stat-sub" id="stat-bills-sub" style="color:var(--clr-text-muted)">0 bills</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon purple">${icon('users', { size: 24 })}</div>
          <div>
            <div class="stat-label">Salaries Paid</div>
            <div class="stat-value" id="stat-salaries">—</div>
            <div class="stat-sub" id="stat-salaries-sub" style="color:var(--clr-text-muted)">0 payments</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon blue">${icon('ticket', { size: 24 })}</div>
          <div>
            <div class="stat-label">Total Bookings</div>
            <div class="stat-value" id="stat-bookings">—</div>
            <div class="stat-sub" id="stat-bookings-sub" style="color:var(--clr-text-muted)">0 active</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon green">${icon('bed', { size: 24 })}</div>
          <div>
            <div class="stat-label">Occupancy Rate</div>
            <div class="stat-value" id="stat-occ">—</div>
            <div class="stat-sub" id="stat-occ-sub" style="color:var(--clr-text-muted)">Across 7 rooms</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon blue">${icon('laundry', { size: 24 })}</div>
          <div>
            <div class="stat-label">Laundry Income</div>
            <div class="stat-value" id="stat-laundry-inc" style="color:var(--clr-primary)">—</div>
            <div class="stat-sub" id="stat-laundry-inc-sub" style="color:var(--clr-text-muted)">0 orders</div>
          </div>
        </div>
      </div>

      <!-- Charts Row 1: Income/Expenses/Profit & Expense Breakdown -->
      <div class="charts-grid">
        <div class="chart-card">
          <div class="chart-card-title">📊 Monthly Financial Performance (Income vs Expenses vs Profit)</div>
          <div style="height: 300px; position:relative">
            <canvas id="chart-finance"></canvas>
          </div>
        </div>
        <div class="chart-card">
          <div class="chart-card-title">💸 Expense Breakdown (Bills & Salaries)</div>
          <div style="height: 300px; position:relative">
            <canvas id="chart-expense-breakdown"></canvas>
          </div>
        </div>
      </div>

      <!-- Detailed Expense Summary & Payroll Disbursal Section -->
      <div class="card" style="margin-bottom:28px" id="section-expense-summary">
        <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px">
          <div>
            <div class="card-title">🧾 Expense Summary & Payroll Disbursals</div>
            <div style="font-size:0.75rem; color:var(--clr-text-muted)">
              Audit who got paid, salary amounts, and utility operational costs for the selected period
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap">
            <button class="tab-pill ${activeExpenseTab === 'payroll' ? 'active' : ''}" id="btn-tab-payroll">
              👥 Who Got Paid (<span id="count-payroll-badge">0</span>)
            </button>
            <button class="tab-pill ${activeExpenseTab === 'bills' ? 'active' : ''}" id="btn-tab-bills">
              ⚡ Utility Bills (<span id="count-bills-badge">0</span>)
            </button>
            <button class="tab-pill ${activeExpenseTab === 'all' ? 'active' : ''}" id="btn-tab-all">
              📋 All Outflows (<span id="count-all-badge">0</span>)
            </button>
          </div>
        </div>

        <div style="padding:4px 0">
          <!-- Tab 1: Staff Payroll Summary (Who got paid how much) -->
          <div id="view-tab-payroll" style="display:${activeExpenseTab === 'payroll' ? 'block' : 'none'}">
            <div id="payroll-summary-content">Loading payroll records...</div>
          </div>

          <!-- Tab 2: Utility Bills Breakdown -->
          <div id="view-tab-bills" style="display:${activeExpenseTab === 'bills' ? 'block' : 'none'}">
            <div id="bills-summary-content">Loading utility bills...</div>
          </div>

          <!-- Tab 3: Unified Outflows -->
          <div id="view-tab-all" style="display:${activeExpenseTab === 'all' ? 'block' : 'none'}">
            <div id="all-outflows-content">Loading expense transactions...</div>
          </div>
        </div>
      </div>

      <!-- Charts Row 2: Occupancy & Room Popularity -->
      <div class="charts-grid">
        <div class="chart-card">
          <div class="chart-card-title">🛏️ Occupancy Rate (%)</div>
          <div style="height: 300px; position:relative">
            <canvas id="chart-occupancy"></canvas>
          </div>
        </div>
        <div class="chart-card">
          <div class="chart-card-title">🚪 Room Popularity</div>
          <div style="height: 300px; position:relative">
            <canvas id="chart-rooms"></canvas>
          </div>
        </div>
      </div>

      <!-- Charts Row 3: Meal Plan & Booking Sources -->
      <div class="charts-grid">
        <div class="chart-card">
          <div class="chart-card-title">🍽️ Meal Plan Distribution</div>
          <div style="height: 280px; position:relative">
            <canvas id="chart-meals"></canvas>
          </div>
        </div>
        <div class="chart-card">
          <div class="chart-card-title">📡 Booking Sources</div>
          <div style="height: 280px; position:relative">
            <canvas id="chart-sources"></canvas>
          </div>
        </div>
      </div>

      <!-- Weekly Trends & Cash Flow Summary -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:24px; margin-bottom:28px" class="desktop-split-grid">
        <div class="chart-card">
          <div class="chart-card-title">📈 Weekly Inflow Trends (This Month)</div>
          <div style="height: 260px; position:relative">
            <canvas id="chart-weekly"></canvas>
          </div>
        </div>
        <div class="card" style="margin-bottom:0; display:flex; flex-direction:column; justify-content:space-between">
          <div class="card-header" style="margin-bottom:12px">
            <div class="card-title">💡 Cash Flow & Receivables Summary</div>
          </div>
          <div id="cashflow-summary-content" style="padding:4px 0">
            <!-- Populated dynamically -->
          </div>
        </div>
      </div>

      <!-- Monthly Financial Statement Table -->
      <div class="card" style="margin-bottom:28px">
        <div class="card-header" style="display:flex; justify-content:space-between; align-items:center">
          <div class="card-title">📑 Monthly Financial Statement (<span id="statement-year-label">${currentYear}</span>)</div>
          <div style="font-size:0.75rem; color:var(--clr-text-muted)">Detailed breakdown of revenue, expenses & margins</div>
        </div>
        <div id="financial-statement-container" style="overflow-x:auto">
          <!-- Populated dynamically -->
        </div>
      </div>

      <!-- Recent Bookings Summary -->
      <div class="card" style="margin-bottom:28px">
        <div class="card-header">
          <div class="card-title">👥 Recent Bookings Summary</div>
        </div>
        <div id="recent-summary">Loading…</div>
      </div>

    </div>
  `;

  // Bind filter change listeners
  const yearSelect = document.getElementById('analytics-year');
  const monthSelect = document.getElementById('analytics-month');
  const datePicker = document.getElementById('analytics-date-picker');

  yearSelect?.addEventListener('change', () => {
    currentDateFilter = null;
    if (datePicker) datePicker.value = '';
    updateFilterControls();
    const y = yearSelect.value;
    const optAll = monthSelect?.querySelector('option[value="all"]');
    if (optAll) optAll.textContent = `All Months (${y})`;
    const yrLabel = document.getElementById('statement-year-label');
    if (yrLabel) yrLabel.textContent = y;
    refreshData();
  });

  monthSelect?.addEventListener('change', () => {
    currentDateFilter = null;
    if (datePicker) datePicker.value = '';
    updateFilterControls();
    refreshData();
  });

  // Quick buttons: Today & Yesterday
  function clearDateMode() {
    currentDateFilter = null;
    dateRangeFilter = null;
    if (datePicker) datePicker.value = '';
    const rangeFrom = document.getElementById('analytics-range-from');
    const rangeTo = document.getElementById('analytics-range-to');
    if (rangeFrom) rangeFrom.value = '';
    if (rangeTo)   rangeTo.value   = '';
  }

  document.getElementById('btn-filter-today')?.addEventListener('click', () => {
    const todayStr = toDateStr(new Date());
    clearDateMode();
    currentDateFilter = todayStr;
    if (datePicker) datePicker.value = todayStr;
    updateFilterControls();
    refreshData();
  });

  document.getElementById('btn-filter-yesterday')?.addEventListener('click', () => {
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yestStr = toDateStr(yest);
    clearDateMode();
    currentDateFilter = yestStr;
    if (datePicker) datePicker.value = yestStr;
    updateFilterControls();
    refreshData();
  });

  // Date picker input
  const handleDateChange = () => {
    clearDateMode();
    if (datePicker && datePicker.value) {
      currentDateFilter = datePicker.value;
    }
    updateFilterControls();
    refreshData();
  };
  datePicker?.addEventListener('change', handleDateChange);
  datePicker?.addEventListener('input', handleDateChange);

  // Clear date button
  document.getElementById('btn-clear-date')?.addEventListener('click', () => {
    clearDateMode();
    updateFilterControls();
    refreshData();
  });

  // ── Date Range Controls ──
  const rangeGroup   = document.getElementById('analytics-range-group');
  const rangeFrom    = document.getElementById('analytics-range-from');
  const rangeTo      = document.getElementById('analytics-range-to');
  const btnApplyRng  = document.getElementById('btn-apply-range');
  const btnClearRng  = document.getElementById('btn-clear-range');
  const btnLast7     = document.getElementById('btn-range-last7');
  const btnLast30    = document.getElementById('btn-range-last30');

  function setRange(fromStr, toStr, apply = true) {
    if (rangeFrom) rangeFrom.value = fromStr;
    if (rangeTo)   rangeTo.value   = toStr;
    dateRangeFilter = { from: fromStr, to: toStr };
    currentDateFilter = null;
    if (datePicker) datePicker.value = '';
    if (apply) {
      updateFilterControls();
      refreshData();
    }
  }

  // Last 7 Days preset
  btnLast7?.addEventListener('click', () => {
    const today = new Date();
    const from = new Date(today);
    from.setDate(today.getDate() - 6);
    setRange(toDateStr(from), toDateStr(today));
  });

  // Last 30 Days preset
  btnLast30?.addEventListener('click', () => {
    const today = new Date();
    const from = new Date(today);
    from.setDate(today.getDate() - 29);
    setRange(toDateStr(from), toDateStr(today));
  });

  // Apply range from the manual inputs
  btnApplyRng?.addEventListener('click', () => {
    const f = rangeFrom ? rangeFrom.value : '';
    const t = rangeTo ? rangeTo.value : '';
    if (!f || !t) {
      showToast('Please select both From and To dates.', 'error');
      return;
    }
    if (f > t) {
      showToast('From date cannot be after To date.', 'error');
      return;
    }
    setRange(f, t);
  });

  // Auto-apply when both inputs are filled
  [rangeFrom, rangeTo].forEach(el => {
    el?.addEventListener('change', () => {
      if (rangeFrom?.value && rangeTo?.value) setRange(rangeFrom.value, rangeTo.value);
    });
  });

  // Clear range button
  btnClearRng?.addEventListener('click', () => {
    dateRangeFilter = null;
    if (rangeFrom) rangeFrom.value = '';
    if (rangeTo)   rangeTo.value   = '';
    updateFilterControls();
    refreshData();
  });

  // Banner reset button (range)
  document.getElementById('btn-banner-reset-range')?.addEventListener('click', () => {
    dateRangeFilter = null;
    if (rangeFrom) rangeFrom.value = '';
    if (rangeTo)   rangeTo.value   = '';
    updateFilterControls();
    refreshData();
  });

  // Banner reset button (date)
  document.getElementById('btn-banner-reset-date')?.addEventListener('click', () => {
    currentDateFilter = null;
    if (datePicker) datePicker.value = '';
    updateFilterControls();
    refreshData();
  });

  // Bind Download PDF button
  document.getElementById('btn-download-pdf')?.addEventListener('click', () => {
    downloadFinancialPDF();
  });

  // Bind tab switching
  setupExpenseTabs();

  startSubscriptions();
}

function updateFilterControls() {
  const todayStr = toDateStr(new Date());
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  const yestStr = toDateStr(yest);

  const btnToday = document.getElementById('btn-filter-today');
  const btnYesterday = document.getElementById('btn-filter-yesterday');
  const btnClearDate = document.getElementById('btn-clear-date');
  const banner = document.getElementById('analytics-active-date-banner');
  const bannerText = document.getElementById('analytics-active-date-text');

  // Range controls
  const rangeGroup = document.getElementById('analytics-range-group');
  const rangeFrom = document.getElementById('analytics-range-from');
  const rangeTo = document.getElementById('analytics-range-to');
  const btnApplyRng = document.getElementById('btn-apply-range');
  const btnClearRng = document.getElementById('btn-clear-range');
  const btnLast7 = document.getElementById('btn-range-last7');
  const btnLast30 = document.getElementById('btn-range-last30');
  const rangeBanner = document.getElementById('analytics-active-range-banner');
  const rangeBannerText = document.getElementById('analytics-active-range-text');
  const yearSelect = document.getElementById('analytics-year');
  const monthSelect = document.getElementById('analytics-month');

  const hasRange = Boolean(dateRangeFilter);

  // Active state on quick buttons (today / yesterday)
  if (btnToday) {
    const isToday = currentDateFilter === todayStr;
    btnToday.style.background = isToday ? 'var(--clr-primary)' : '';
    btnToday.style.color = isToday ? '#ffffff' : '';
  }
  if (btnYesterday) {
    const isYest = currentDateFilter === yestStr;
    btnYesterday.style.background = isYest ? 'var(--clr-primary)' : '';
    btnYesterday.style.color = isYest ? '#ffffff' : '';
  }

  // Range preset buttons active state
  if (hasRange) {
    const rf = dateRangeFilter.from;
    const rt = dateRangeFilter.to;
    if (btnLast7) {
      const t = new Date();
      const f = new Date(t); f.setDate(t.getDate() - 6);
      const isLast7 = rf === toDateStr(f) && rt === toDateStr(t);
      btnLast7.style.background = isLast7 ? 'var(--clr-primary)' : '';
      btnLast7.style.color = isLast7 ? '#ffffff' : '';
    }
    if (btnLast30) {
      const t = new Date();
      const f = new Date(t); f.setDate(t.getDate() - 29);
      const isLast30 = rf === toDateStr(f) && rt === toDateStr(t);
      btnLast30.style.background = isLast30 ? 'var(--clr-primary)' : '';
      btnLast30.style.color = isLast30 ? '#ffffff' : '';
    }
  } else {
    if (btnLast7) { btnLast7.style.background = ''; btnLast7.style.color = ''; }
    if (btnLast30) { btnLast30.style.background = ''; btnLast30.style.color = ''; }
  }

  // Toggle range group / apply / clear
  if (rangeGroup) rangeGroup.style.display = hasRange ? 'flex' : 'flex';
  // Always keep range inputs visible so user can set a new range; clear only hides when inactive
  if (btnClearRng) btnClearRng.style.display = hasRange ? 'inline-flex' : 'none';
  if (btnApplyRng) btnApplyRng.style.display = hasRange ? 'inline-flex' : 'inline-flex';

  // When a range is active, disable month/year selectors (range takes precedence)
  const yearDisabled = hasRange || currentDateFilter !== null;
  if (yearSelect) yearSelect.disabled = yearDisabled;
  if (monthSelect) monthSelect.disabled = yearDisabled;

  // Single-date clear button + banner
  if (currentDateFilter) {
    if (btnClearDate) btnClearDate.style.display = 'inline-flex';
    if (banner && bannerText) {
      banner.style.display = 'flex';
      let tag = 'Selected Date';
      if (currentDateFilter === todayStr) tag = 'Today';
      else if (currentDateFilter === yestStr) tag = 'Yesterday';
      const [y, m, d] = currentDateFilter.split('-').map(Number);
      const formatted = formatDate(new Date(y, m - 1, d), true);
      bannerText.innerHTML = `Showing Financial Overview for: <strong style="color:var(--clr-primary)">${tag} (${formatted})</strong>`;
    }
  } else {
    if (btnClearDate) btnClearDate.style.display = 'none';
    if (banner) banner.style.display = 'none';
  }

  // Date range banner
  if (hasRange && rangeBanner && rangeBannerText) {
    const f = new Date(dateRangeFilter.from);
    const t = new Date(dateRangeFilter.to);
    rangeBanner.style.display = 'flex';
    rangeBannerText.innerHTML = `Date Range: <strong style="color:var(--clr-success)">${formatDate(f, true)} → ${formatDate(t, true)}</strong>`;
  } else if (rangeBanner) {
    rangeBanner.style.display = 'none';
  }
}

function setupExpenseTabs() {
  const tabPayroll = document.getElementById('btn-tab-payroll');
  const tabBills = document.getElementById('btn-tab-bills');
  const tabAll = document.getElementById('btn-tab-all');

  const viewPayroll = document.getElementById('view-tab-payroll');
  const viewBills = document.getElementById('view-tab-bills');
  const viewAll = document.getElementById('view-tab-all');

  function setTab(tab) {
    activeExpenseTab = tab;
    [tabPayroll, tabBills, tabAll].forEach(b => b?.classList.remove('active'));
    if (tab === 'payroll') {
      tabPayroll?.classList.add('active');
      if (viewPayroll) viewPayroll.style.display = 'block';
      if (viewBills) viewBills.style.display = 'none';
      if (viewAll) viewAll.style.display = 'none';
    } else if (tab === 'bills') {
      tabBills?.classList.add('active');
      if (viewPayroll) viewPayroll.style.display = 'none';
      if (viewBills) viewBills.style.display = 'block';
      if (viewAll) viewAll.style.display = 'none';
    } else {
      tabAll?.classList.add('active');
      if (viewPayroll) viewPayroll.style.display = 'none';
      if (viewBills) viewBills.style.display = 'none';
      if (viewAll) viewAll.style.display = 'block';
    }
  }

  tabPayroll?.addEventListener('click', () => setTab('payroll'));
  tabBills?.addEventListener('click', () => setTab('bills'));
  tabAll?.addEventListener('click', () => setTab('all'));
}

function startSubscriptions() {
  destroyAnalyticsPage();

  // 1. Subscribe to Bookings
  unsubBookings = subscribeAllBookings((bookings) => {
    allBookings = bookings || [];
    refreshData();
  });

  // 2. Subscribe to Utility Bills
  unsubBills = subscribeUtilityBills((bills) => {
    allUtilityBills = bills || [];
    refreshData();
  });

  // 3. Subscribe to Salary Payments
  unsubSalaries = subscribeAllSalaryPayments((salaries) => {
    allSalaryPayments = salaries || [];
    refreshData();
  });

  // 4. Subscribe to Employees (to resolve names, roles, etc.)
  unsubEmployees = subscribeEmployees((employees) => {
    allEmployees = employees || [];
    refreshData();
  });

  // 5. Subscribe to Commissions (paid commissions are accounted as system expenses)
  unsubCommissions = subscribeCommissions((commissions) => {
    allCommissions = commissions || [];
    refreshData();
  });

  // 6. Subscribe to Laundry Orders (paid laundry is accounted as system income)
  unsubLaundry = subscribeLaundryOrders((orders) => {
    allLaundryOrders = orders || [];
    refreshData();
  });
}

function refreshData() {
  const yearSelect = document.getElementById('analytics-year');
  const monthSelect = document.getElementById('analytics-month');
  if (!yearSelect) return;

  const year = parseInt(yearSelect.value || new Date().getFullYear());
  const monthFilter = monthSelect ? monthSelect.value : 'all'; // 'all' or '0'..'11'

  // Map employee IDs to employee records
  const empMap = {};
  allEmployees.forEach(e => { if (e && e.id) empMap[e.id] = e; });

  // 1. Filter Bookings
  const yearActiveBookings = allBookings.filter(b => {
    if (b.status !== 'active') return false;
    const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
    return !isNaN(ci.getTime()) && ci.getFullYear() === year;
  });

  // 2. Filter Utility Bills
  const yearBills = allUtilityBills.filter(b => {
    let d = null;
    if (b.date) {
      d = new Date(b.date);
      if (isNaN(d.getTime()) && typeof b.date === 'string') {
        const parts = b.date.split('-');
        if (parts.length >= 2) d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2] || '1'));
      }
    }
    if ((!d || isNaN(d.getTime())) && b.createdAt) {
      d = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
    }
    return d && !isNaN(d.getTime()) && d.getFullYear() === year;
  });

  // 3. Filter Salary Payments
  const yearSalaries = allSalaryPayments.filter(p => {
    let y = p.year ? parseInt(p.year) : null;
    if (y === null || isNaN(y)) {
      const d = p.date ? new Date(p.date) : (p.createdAt?.toDate ? p.createdAt.toDate() : (p.createdAt ? new Date(p.createdAt) : null));
      if (d && !isNaN(d.getTime())) y = d.getFullYear();
    }
    return y === year;
  });

  // 4. Filter Paid Commissions (Considered as System Expenses)
  const yearPaidCommissions = allCommissions.filter(c => {
    if (c.status !== 'paid') return false;
    let d = null;
    if (c.paidAt) {
      d = c.paidAt?.toDate ? c.paidAt.toDate() : new Date(c.paidAt);
    }
    if ((!d || isNaN(d.getTime())) && c.date) {
      d = new Date(c.date);
      if (isNaN(d.getTime()) && typeof c.date === 'string') {
        const parts = c.date.split('-');
        if (parts.length >= 2) d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2] || '1'));
      }
    }
    if ((!d || isNaN(d.getTime())) && c.createdAt) {
      d = c.createdAt?.toDate ? c.createdAt.toDate() : new Date(c.createdAt);
    }
    return d && !isNaN(d.getTime()) && d.getFullYear() === year;
  });

  // 5. Filter Paid Laundry Orders (Considered as Hotel Income)
  const yearPaidLaundry = allLaundryOrders.filter(o => {
    if (o.paymentStatus !== 'paid') return false;
    let d = null;
    if (o.date) {
      d = new Date(o.date + 'T00:00:00');
    }
    if ((!d || isNaN(d.getTime())) && o.createdAt) {
      d = o.createdAt?.toDate ? o.createdAt.toDate() : new Date(o.createdAt);
    }
    return d && !isNaN(d.getTime()) && d.getFullYear() === year;
  });

  // Compute 12-month arrays
  const monthlyRoomIncome = Array(12).fill(0);
  const monthlyLaundryIncome = Array(12).fill(0);
  const monthlyIncome = Array(12).fill(0);
  const monthlyBills = Array(12).fill(0);
  const monthlySalaries = Array(12).fill(0);
  const monthlyCommissions = Array(12).fill(0);

  yearActiveBookings.forEach(b => {
    const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
    const m = ci.getMonth();
    monthlyRoomIncome[m] += Number(b.fullPrice || 0);
  });

  yearPaidLaundry.forEach(o => {
    let d = null;
    if (o.date) d = new Date(o.date + 'T00:00:00');
    if ((!d || isNaN(d.getTime())) && o.createdAt) {
      d = o.createdAt?.toDate ? o.createdAt.toDate() : new Date(o.createdAt);
    }
    if (d && !isNaN(d.getTime())) {
      const m = d.getMonth();
      monthlyLaundryIncome[m] += Number(o.price || 0);
    }
  });

  for (let i = 0; i < 12; i++) {
    monthlyIncome[i] = monthlyRoomIncome[i] + monthlyLaundryIncome[i];
  }

  yearBills.forEach(b => {
    let d = null;
    if (b.date) {
      d = new Date(b.date);
      if (isNaN(d.getTime()) && typeof b.date === 'string') {
        const parts = b.date.split('-');
        if (parts.length >= 2) d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2] || '1'));
      }
    }
    if ((!d || isNaN(d.getTime())) && b.createdAt) {
      d = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
    }
    if (d && !isNaN(d.getTime())) {
      const m = d.getMonth();
      monthlyBills[m] += Number(b.amount || 0);
    }
  });

  yearSalaries.forEach(p => {
    let m = p.month !== undefined && p.month !== null ? (parseInt(p.month) - 1) : null;
    if (m === null || isNaN(m) || m < 0 || m > 11) {
      const d = p.date ? new Date(p.date) : (p.createdAt?.toDate ? p.createdAt.toDate() : (p.createdAt ? new Date(p.createdAt) : null));
      if (d && !isNaN(d.getTime())) m = d.getMonth();
    }
    if (m !== null && !isNaN(m) && m >= 0 && m <= 11) {
      monthlySalaries[m] += Number(p.totalPaid || p.amount || 0);
    }
  });

  yearPaidCommissions.forEach(c => {
    let d = null;
    if (c.paidAt) {
      d = c.paidAt?.toDate ? c.paidAt.toDate() : new Date(c.paidAt);
    }
    if ((!d || isNaN(d.getTime())) && c.date) {
      d = new Date(c.date);
      if (isNaN(d.getTime()) && typeof c.date === 'string') {
        const parts = c.date.split('-');
        if (parts.length >= 2) d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2] || '1'));
      }
    }
    if ((!d || isNaN(d.getTime())) && c.createdAt) {
      d = c.createdAt?.toDate ? c.createdAt.toDate() : new Date(c.createdAt);
    }
    if (d && !isNaN(d.getTime())) {
      const m = d.getMonth();
      monthlyCommissions[m] += Number(c.amount || 0);
    }
  });

  const monthlyExpenses = monthlyBills.map((b, i) => b + monthlySalaries[i] + monthlyCommissions[i]);
  const monthlyProfit = monthlyIncome.map((inc, i) => inc - monthlyExpenses[i]);

  // Selected period totals (Daily Date Filter, Year or specific month)
  let periodIncome = 0;
  let periodRoomIncome = 0;
  let periodLaundryIncome = 0;
  let periodLaundryList = [];
  let periodBills = 0;
  let periodSalaries = 0;
  let periodCommissions = 0;
  let periodExpenses = 0;
  let periodProfit = 0;
  let periodBookings = [];
  let periodBillsList = [];
  let periodSalariesList = [];
  let periodCommissionsList = [];

  let checkInBookingsCount = 0;
  let occupiedRoomsCount = 0;
  let targetDateLabel = '';

  if (dateRangeFilter) {
    const rangeFrom = dateRangeFilter.from;
    const rangeTo = dateRangeFilter.to;
    const fObj = new Date(rangeFrom + 'T00:00:00');
    const tObj = new Date(rangeTo + 'T00:00:00');
    tObj.setHours(23, 59, 59, 999);
    targetDateLabel = `${formatDate(fObj, true)} → ${formatDate(tObj, true)}`;

    // Bookings checking in within the range -> room revenue for the period
    const checkInRangeBookings = allBookings.filter(b => {
      if (b.status !== 'active') return false;
      const { ciStr } = getBookingCiCoStr(b);
      return ciStr && ciStr >= rangeFrom && ciStr <= rangeTo;
    });

    // In-house bookings overlapping the range at any point (for occupancy)
    const activeInHouseBookings = allBookings.filter(b => {
      if (b.status !== 'active') return false;
      const { ciStr, coStr } = getBookingCiCoStr(b);
      return ciStr && coStr && ciStr <= rangeTo && coStr >= rangeFrom;
    });

    const occupiedRooms = new Set();
    activeInHouseBookings.forEach(b => {
      if (b.roomNumber) occupiedRooms.add(String(b.roomNumber));
    });

    checkInBookingsCount = checkInRangeBookings.length;
    occupiedRoomsCount = occupiedRooms.size;

    const rangeRoomIncome = checkInRangeBookings.reduce((s, b) => s + Number(b.fullPrice || 0), 0);
    periodLaundryList = allLaundryOrders.filter(o => {
      if (o.paymentStatus !== 'paid') return false;
      const ds = getRecordDateStr(o);
      return Boolean(ds && ds >= rangeFrom && ds <= rangeTo);
    });
    const rangeLaundryIncome = periodLaundryList.reduce((s, o) => s + Number(o.price || 0), 0);

    periodRoomIncome = rangeRoomIncome;
    periodLaundryIncome = rangeLaundryIncome;
    periodIncome = rangeRoomIncome + rangeLaundryIncome;

    // Period bookings for listing: bookings active or checking in during the range
    periodBookings = activeInHouseBookings.length > 0 ? activeInHouseBookings : checkInRangeBookings;

    // Utility bills within range
    periodBillsList = allUtilityBills.filter(b => {
      const ds = getRecordDateStr(b);
      return Boolean(ds && ds >= rangeFrom && ds <= rangeTo);
    });
    periodBills = periodBillsList.reduce((s, b) => s + Number(b.amount || 0), 0);

    // Salary payments within range
    periodSalariesList = allSalaryPayments.filter(p => {
      const ds = getRecordDateStr(p);
      return Boolean(ds && ds >= rangeFrom && ds <= rangeTo);
    });
    periodSalaries = periodSalariesList.reduce((s, p) => s + Number(p.totalPaid || p.amount || 0), 0);

    // Commissions paid within range
    periodCommissionsList = allCommissions.filter(c => {
      if (c.status !== 'paid') return false;
      const ds = getRecordDateStr(c);
      return Boolean(ds && ds >= rangeFrom && ds <= rangeTo);
    });
    periodCommissions = periodCommissionsList.reduce((s, c) => s + Number(c.amount || 0), 0);

    periodExpenses = periodBills + periodSalaries + periodCommissions;
    periodProfit = periodIncome - periodExpenses;
  } else if (currentDateFilter) {
    const targetDate = currentDateFilter;
    const [tY, tM, tD] = targetDate.split('-').map(Number);
    const dateObj = new Date(tY, tM - 1, tD);
    targetDateLabel = formatDate(dateObj, true);

    // Bookings checking in on targetDate (generates room revenue for the day)
    const checkInBookings = allBookings.filter(b => {
      if (b.status !== 'active') return false;
      const { ciStr } = getBookingCiCoStr(b);
      return ciStr === targetDate;
    });

    // In-house bookings active on targetDate
    const activeInHouseBookings = allBookings.filter(b => {
      if (b.status !== 'active') return false;
      const { ciStr, coStr } = getBookingCiCoStr(b);
      return ciStr && coStr && ciStr <= targetDate && coStr >= targetDate;
    });

    const occupiedRooms = new Set();
    activeInHouseBookings.forEach(b => {
      if (b.roomNumber) occupiedRooms.add(String(b.roomNumber));
    });

    checkInBookingsCount = checkInBookings.length;
    occupiedRoomsCount = occupiedRooms.size;

    const dayRoomIncome = checkInBookings.reduce((s, b) => s + Number(b.fullPrice || 0), 0);
    periodLaundryList = allLaundryOrders.filter(o => o.paymentStatus === 'paid' && getRecordDateStr(o) === targetDate);
    const dayLaundryIncome = periodLaundryList.reduce((s, o) => s + Number(o.price || 0), 0);

    periodRoomIncome = dayRoomIncome;
    periodLaundryIncome = dayLaundryIncome;
    periodIncome = dayRoomIncome + dayLaundryIncome;

    // Period bookings for listing: all bookings active or checking in on this date
    periodBookings = activeInHouseBookings.length > 0 ? activeInHouseBookings : checkInBookings;

    // Utility bills on targetDate
    periodBillsList = allUtilityBills.filter(b => getRecordDateStr(b) === targetDate);
    periodBills = periodBillsList.reduce((s, b) => s + Number(b.amount || 0), 0);

    // Salary payments on targetDate
    periodSalariesList = allSalaryPayments.filter(p => getRecordDateStr(p) === targetDate);
    periodSalaries = periodSalariesList.reduce((s, p) => s + Number(p.totalPaid || p.amount || 0), 0);

    // Commissions on targetDate
    periodCommissionsList = allCommissions.filter(c => c.status === 'paid' && getRecordDateStr(c) === targetDate);
    periodCommissions = periodCommissionsList.reduce((s, c) => s + Number(c.amount || 0), 0);

    periodExpenses = periodBills + periodSalaries + periodCommissions;
    periodProfit = periodIncome - periodExpenses;
  } else if (monthFilter === 'all') {
    periodRoomIncome = monthlyRoomIncome.reduce((s, v) => s + v, 0);
    periodLaundryIncome = monthlyLaundryIncome.reduce((s, v) => s + v, 0);
    periodIncome = periodRoomIncome + periodLaundryIncome;
    periodLaundryList = yearPaidLaundry;
    periodBills = monthlyBills.reduce((s, v) => s + v, 0);
    periodSalaries = monthlySalaries.reduce((s, v) => s + v, 0);
    periodCommissions = monthlyCommissions.reduce((s, v) => s + v, 0);
    periodExpenses = periodBills + periodSalaries + periodCommissions;
    periodProfit = periodIncome - periodExpenses;
    periodBookings = yearActiveBookings;
    periodBillsList = yearBills;
    periodSalariesList = yearSalaries;
    periodCommissionsList = yearPaidCommissions;
  } else {
    const m = parseInt(monthFilter);
    periodRoomIncome = monthlyRoomIncome[m];
    periodLaundryIncome = monthlyLaundryIncome[m];
    periodIncome = periodRoomIncome + periodLaundryIncome;
    periodLaundryList = yearPaidLaundry.filter(o => {
      let d = null;
      if (o.date) d = new Date(o.date + 'T00:00:00');
      if ((!d || isNaN(d.getTime())) && o.createdAt) {
        d = o.createdAt?.toDate ? o.createdAt.toDate() : new Date(o.createdAt);
      }
      return d && !isNaN(d.getTime()) && d.getMonth() === m;
    });
    periodBills = monthlyBills[m];
    periodSalaries = monthlySalaries[m];
    periodCommissions = monthlyCommissions[m];
    periodExpenses = monthlyExpenses[m];
    periodProfit = periodIncome - periodExpenses;

    periodBookings = yearActiveBookings.filter(b => {
      const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
      return ci.getMonth() === m;
    });

    periodBillsList = yearBills.filter(b => {
      let d = null;
      if (b.date) {
        d = new Date(b.date);
        if (isNaN(d.getTime()) && typeof b.date === 'string') {
          const parts = b.date.split('-');
          if (parts.length >= 2) d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2] || '1'));
        }
      }
      if ((!d || isNaN(d.getTime())) && b.createdAt) {
        d = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
      }
      return d && d.getMonth() === m;
    });

    periodSalariesList = yearSalaries.filter(p => {
      let pm = p.month !== undefined && p.month !== null ? (parseInt(p.month) - 1) : null;
      if (pm === null || isNaN(pm) || pm < 0 || pm > 11) {
        const d = p.date ? new Date(p.date) : (p.createdAt?.toDate ? p.createdAt.toDate() : (p.createdAt ? new Date(p.createdAt) : null));
        if (d && !isNaN(d.getTime())) pm = d.getMonth();
      }
      return pm === m;
    });

    periodCommissionsList = yearPaidCommissions.filter(c => {
      let d = null;
      if (c.paidAt) {
        d = c.paidAt?.toDate ? c.paidAt.toDate() : new Date(c.paidAt);
      }
      if ((!d || isNaN(d.getTime())) && c.date) {
        d = new Date(c.date);
        if (isNaN(d.getTime()) && typeof c.date === 'string') {
          const parts = c.date.split('-');
          if (parts.length >= 2) d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2] || '1'));
        }
      }
      if ((!d || isNaN(d.getTime())) && c.createdAt) {
        d = c.createdAt?.toDate ? c.createdAt.toDate() : new Date(c.createdAt);
      }
      return d && !isNaN(d.getTime()) && d.getMonth() === m;
    });
  }

  // Update DOM Cards
  updateFinancialCards({
    income: periodIncome,
    roomIncome: periodRoomIncome,
    laundryIncome: periodLaundryIncome,
    laundryCount: periodLaundryList.length,
    expenses: periodExpenses,
    profit: periodProfit,
    bills: periodBills,
    salaries: periodSalaries,
    commissions: periodCommissions,
    bookingsCount: periodBookings.length,
    billsCount: periodBillsList.length,
    salariesCount: periodSalariesList.length,
    commissionsCount: periodCommissionsList.length,
    bookings: periodBookings,
    year,
    monthFilter,
    currentDateFilter,
    dateRangeFilter,
    checkInBookingsCount,
    occupiedRoomsCount,
    targetDateLabel
  });

  // Update Expense Summary Section (Who got paid how much, utility bills, commissions, combined)
  renderExpenseSummarySection({
    salaries: periodSalariesList,
    bills: periodBillsList,
    commissions: periodCommissionsList,
    totalSalaries: periodSalaries,
    totalBills: periodBills,
    totalCommissions: periodCommissions,
    totalExpenses: periodExpenses,
    empMap,
    year,
    monthFilter
  });

  // Update Cash Flow Summary Box
  updateCashFlowSummary(periodBookings, periodBills, periodSalaries, periodCommissions, periodProfit);

  // Render Charts
  renderFinanceChart(monthlyIncome, monthlyExpenses, monthlyProfit);
  renderExpenseBreakdownChart(periodSalaries, periodBillsList, periodCommissions);
  renderOccupancyChart(yearActiveBookings, year);
  renderRoomChart(periodBookings);
  renderMealChart(periodBookings);
  renderSourceChart(periodBookings);
  renderWeeklyChart(periodBookings);

  // Render Statement & Bookings Tables
  renderFinancialStatementTable(year, monthlyIncome, monthlyBills, monthlySalaries, monthlyCommissions, monthlyExpenses, monthlyProfit, monthFilter, monthlyLaundryIncome);
  renderRecentSummary(periodBookings);
}

function updateFinancialCards({
  income,
  roomIncome = 0,
  laundryIncome = 0,
  laundryCount = 0,
  expenses,
  profit,
  bills,
  salaries,
  commissions,
  bookingsCount,
  billsCount,
  salariesCount,
  commissionsCount,
  bookings,
  year,
  monthFilter,
  currentDateFilter,
  dateRangeFilter,
  checkInBookingsCount = 0,
  occupiedRoomsCount = 0,
  targetDateLabel = ''
}) {
  const marginPct = income > 0 ? ((profit / income) * 100).toFixed(1) : (expenses > 0 ? '-100.0' : '0.0');
  const isProfit = profit >= 0;

  // Dynamic labels based on whether a specific day is selected
  const lblIncome = document.getElementById('label-fin-income');
  const lblExpenses = document.getElementById('label-fin-expenses');
  const lblProfit = document.getElementById('label-fin-profit');
  const badgeIncome = document.getElementById('badge-fin-income');

  if (dateRangeFilter) {
    const f = new Date(dateRangeFilter.from);
    const t = new Date(dateRangeFilter.to);
    const rangeTag = ` (${formatDate(f, true)} → ${formatDate(t, true)})`;
    if (lblIncome) lblIncome.textContent = `Total Income${rangeTag}`;
    if (lblExpenses) lblExpenses.textContent = `Total Expenses${rangeTag}`;
    if (lblProfit) lblProfit.textContent = `Net Profit${rangeTag}`;
    if (badgeIncome) badgeIncome.textContent = 'Range Inflow';
  } else if (currentDateFilter) {
    const todayStr = toDateStr(new Date());
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yestStr = toDateStr(yest);
    let tag = '';
    if (currentDateFilter === todayStr) tag = ' (Today)';
    else if (currentDateFilter === yestStr) tag = ' (Yesterday)';

    if (lblIncome) lblIncome.textContent = `Total Income${tag}`;
    if (lblExpenses) lblExpenses.textContent = `Total Expenses${tag}`;
    if (lblProfit) lblProfit.textContent = `Net Profit${tag}`;
    if (badgeIncome) badgeIncome.textContent = 'Daily Inflow';
  } else {
    if (lblIncome) lblIncome.textContent = 'Total Revenue (Rooms + Laundry)';
    if (lblExpenses) lblExpenses.textContent = 'Total Expenses';
    if (lblProfit) lblProfit.textContent = 'Net Profit';
    if (badgeIncome) badgeIncome.textContent = 'Revenue';
  }

  // 1. Income Card
  const incEl = document.getElementById('fin-income');
  const incSub = document.getElementById('fin-income-sub');
  if (incEl) incEl.textContent = formatCurrency(income);
  if (incSub) {
    if (dateRangeFilter || currentDateFilter) {
      incSub.textContent = `Rooms: ${formatCurrency(roomIncome)} (${checkInBookingsCount} check-in) · Laundry: ${formatCurrency(laundryIncome)} (${laundryCount} orders)`;
    } else {
      incSub.textContent = `Rooms: ${formatCurrency(roomIncome)} (${bookingsCount} bks) · Laundry: ${formatCurrency(laundryIncome)} (${laundryCount} orders)`;
    }
  }

  // 2. Expenses Card
  const expEl = document.getElementById('fin-expenses');
  const expSub = document.getElementById('fin-expenses-sub');
  if (expEl) expEl.textContent = formatCurrency(expenses);
  if (expSub) {
    if (dateRangeFilter || currentDateFilter) {
      expSub.textContent = `Bills: ${formatCurrency(bills)} · Salaries: ${formatCurrency(salaries)} · Comms: ${formatCurrency(commissions || 0)}`;
    } else {
      expSub.textContent = `Bills: ${formatCurrency(bills)} · Salaries: ${formatCurrency(salaries)}`;
    }
  }

  // 3. Profit Card
  const profitEl = document.getElementById('fin-profit');
  const profitSub = document.getElementById('fin-profit-sub');
  const profitCard = document.getElementById('card-fin-profit');
  const profitIcon = document.getElementById('fin-profit-icon');
  const profitBadge = document.getElementById('fin-profit-badge');

  if (profitEl) {
    profitEl.textContent = (profit < 0 ? '- ' : '') + formatCurrency(Math.abs(profit));
    profitEl.style.color = isProfit ? 'var(--clr-success)' : 'var(--clr-danger)';
  }
  if (profitSub) {
    profitSub.textContent = `Net Margin: ${marginPct}% · (${formatCurrency(income)} − ${formatCurrency(expenses)})`;
    profitSub.style.color = isProfit ? 'var(--clr-success)' : 'var(--clr-danger)';
  }
  if (profitCard) {
    profitCard.className = `stat-card ${isProfit ? 'profit-positive' : 'profit-negative'}`;
  }
  if (profitIcon) {
    profitIcon.innerHTML = isProfit ? icon('award', { size: 26 }) : icon('alert-circle', { size: 26 });
    profitIcon.className = `stat-icon ${isProfit ? 'green' : 'red'}`;
  }
  if (profitBadge) {
    profitBadge.textContent = isProfit ? 'Net Profit' : 'Net Deficit';
    profitBadge.className = `badge ${isProfit ? 'badge-success' : 'badge-danger'}`;
  }

  // 4. Secondary cards
  const billsEl = document.getElementById('stat-bills');
  const billsSub = document.getElementById('stat-bills-sub');
  if (billsEl) billsEl.textContent = formatCurrency(bills);
  if (billsSub) billsSub.textContent = `${billsCount} utility bills ${currentDateFilter ? 'on this date' : 'recorded'}`;

  const salsEl = document.getElementById('stat-salaries');
  const salsSub = document.getElementById('stat-salaries-sub');
  if (salsEl) salsEl.textContent = formatCurrency(salaries);
  if (salsSub) salsSub.textContent = `${salariesCount} payroll payouts ${currentDateFilter ? 'on this date' : 'recorded'}`;

  const bksEl = document.getElementById('stat-bookings');
  const bksSub = document.getElementById('stat-bookings-sub');
  if (bksEl) bksEl.textContent = currentDateFilter ? checkInBookingsCount : bookingsCount;
  if (bksSub) {
    if (currentDateFilter) {
      bksSub.textContent = `${checkInBookingsCount} check-in(s) · ${occupiedRoomsCount} room(s) in-house`;
    } else {
      const paidCount = bookings.filter(b => Math.max(0, (Number(b.fullPrice)||0) - (Number(b.discountAmount)||0) - getBookingPaid(b)) <= 0).length;
      bksSub.textContent = `${paidCount} fully paid · ${bookingsCount - paidCount} with balance`;
    }
  }

  // Occupancy rate calculation
  const occEl = document.getElementById('stat-occ');
  const occSub = document.getElementById('stat-occ-sub');
  
  if (currentDateFilter) {
    const occPct = ((occupiedRoomsCount / 7) * 100).toFixed(1);
    if (occEl) occEl.textContent = `${occPct}%`;
    if (occSub) occSub.textContent = `${occupiedRoomsCount} of 7 rooms occupied on this date`;
  } else {
    const totalNights = bookings.reduce((s, b) => s + nightCount(b.checkIn, b.checkOut), 0);
    let daysInPeriod = 365;
    if (monthFilter !== 'all') {
      const m = parseInt(monthFilter);
      daysInPeriod = new Date(year, m + 1, 0).getDate();
    }
    const maxNights = 7 * daysInPeriod;
    const occPct = maxNights > 0 ? ((totalNights / maxNights) * 100).toFixed(1) : 0;

    if (occEl) occEl.textContent = `${occPct}%`;
    if (occSub) occSub.textContent = `${totalNights} room-nights booked of ${maxNights}`;
  }

  // Laundry income card
  const laundryEl = document.getElementById('stat-laundry-inc');
  const laundrySub = document.getElementById('stat-laundry-inc-sub');
  if (laundryEl) laundryEl.textContent = formatCurrency(laundryIncome);
  if (laundrySub) {
    laundrySub.textContent = `${laundryCount} paid order(s) ${currentDateFilter ? 'today' : 'recorded'}`;
  }
}

function renderExpenseSummarySection({
  salaries,
  bills,
  commissions = [],
  totalSalaries,
  totalBills,
  totalCommissions = 0,
  totalExpenses,
  empMap,
  year,
  monthFilter
}) {
  // Update badge counts on tab buttons
  const countPayrollBadge = document.getElementById('count-payroll-badge');
  const countBillsBadge = document.getElementById('count-bills-badge');
  const countAllBadge = document.getElementById('count-all-badge');
  if (countPayrollBadge) countPayrollBadge.textContent = salaries.length;
  if (countBillsBadge) countBillsBadge.textContent = bills.length;
  if (countAllBadge) countAllBadge.textContent = salaries.length + bills.length + commissions.length;

  // 1. Group salaries by employee ("Who got paid how much")
  const employeePayments = {};
  salaries.forEach(p => {
    const empId = p.employeeId || 'unknown';
    const emp = empMap[empId] || { name: p.employeeName || 'Staff Member', role: 'Staff' };
    if (!employeePayments[empId]) {
      employeePayments[empId] = {
        empId,
        name: emp.name || 'Staff Member',
        role: emp.role || 'Staff',
        basicSalary: emp.basicSalary || p.basic || 0,
        phone: emp.phone || '',
        totalPaid: 0,
        count: 0,
        payments: []
      };
    }
    employeePayments[empId].totalPaid += Number(p.totalPaid || p.amount || 0);
    employeePayments[empId].count += 1;
    employeePayments[empId].payments.push(p);
  });

  const empList = Object.values(employeePayments).sort((a, b) => b.totalPaid - a.totalPaid);

  // --- RENDER TAB 1: WHO GOT PAID HOW MUCH ---
  const payrollContainer = document.getElementById('payroll-summary-content');
  if (payrollContainer) {
    if (empList.length === 0) {
      payrollContainer.innerHTML = `
        <div style="padding:32px 16px; text-align:center; color:var(--clr-text-muted)">
          <div style="font-size:2rem; margin-bottom:8px">👥</div>
          <div style="font-weight:600">No salary payments recorded for this period</div>
          <div style="font-size:0.8rem; margin-top:4px">Disbursed employee payments will automatically appear here with exact breakdown and print vouchers.</div>
        </div>
      `;
    } else {
      let empRowsHtml = '';
      empList.forEach((item, i) => {
        const pct = totalSalaries > 0 ? ((item.totalPaid / totalSalaries) * 100).toFixed(1) : 0;
        const initials = item.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'ST';

        empRowsHtml += `
          <tr>
            <td data-label="Staff Member">
              <div style="display:flex; align-items:center; gap:10px">
                <div style="width:36px; height:36px; border-radius:50%; background:var(--clr-primary-dim); color:var(--clr-primary); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.85rem; flex-shrink:0">
                  ${initials}
                </div>
                <div>
                  <div style="font-weight:600; color:var(--clr-text)">${item.name}</div>
                  <div style="font-size:0.75rem; color:var(--clr-text-muted)">${item.phone || item.role}</div>
                </div>
              </div>
            </td>
            <td data-label="Designation">
              <span class="badge badge-primary">${item.role}</span>
            </td>
            <td data-label="Basic Salary">
              ${item.basicSalary ? formatCurrency(item.basicSalary) : '—'}
            </td>
            <td data-label="Disbursals">
              <span style="font-weight:600">${item.count} payment${item.count > 1 ? 's' : ''}</span>
            </td>
            <td data-label="Total Paid" style="font-weight:700; color:var(--clr-primary); font-size:1rem">
              ${formatCurrency(item.totalPaid)}
            </td>
            <td data-label="% of Payroll">
              <div style="display:flex; align-items:center; gap:8px">
                <div style="flex:1; max-width:80px; height:6px; background:var(--clr-border); border-radius:999px; overflow:hidden">
                  <div style="width:${pct}%; height:100%; background:var(--clr-primary); border-radius:999px"></div>
                </div>
                <span style="font-size:0.8rem; font-weight:600; color:var(--clr-text-muted)">${pct}%</span>
              </div>
            </td>
          </tr>
        `;
      });

      // Individual payment slips in this period
      let paymentSlipsHtml = '';
      const sortedPayments = [...salaries].sort((a, b) => {
        const dA = new Date(a.date || a.createdAt || 0).getTime();
        const dB = new Date(b.date || b.createdAt || 0).getTime();
        return dB - dA;
      });

      sortedPayments.forEach((p, idx) => {
        const emp = empMap[p.employeeId] || { name: p.employeeName || 'Staff Member', role: 'Staff' };
        const voucherNo = `SAL-${String(p.id || idx).slice(-6).toUpperCase()}`;
        const amount = Number(p.totalPaid || p.amount || 0);
        const mIdx = p.month !== undefined && p.month !== null ? parseInt(p.month, 10) - 1 : null;
        const periodLabel = mIdx !== null && mIdx >= 0 && mIdx < 12 ? `${MONTHS[mIdx]} ${p.year || ''}` : `${p.year || ''}`;

        paymentSlipsHtml += `
          <tr>
            <td data-label="Voucher #" style="font-family:monospace; font-size:0.8rem; color:var(--clr-text-muted)">${voucherNo}</td>
            <td data-label="Date">${formatDate(p.date || p.createdAt, true)}</td>
            <td data-label="Employee">
              <strong>${emp.name}</strong> <span style="font-size:0.75rem; color:var(--clr-text-muted)">(${emp.role})</span>
            </td>
            <td data-label="Period">${periodLabel}</td>
            <td data-label="Payment Type">
              <span class="badge ${p.paymentType?.includes('Advance') ? 'badge-accent' : 'badge-success'}">
                ${p.paymentType || 'Salary Settlement'}
              </span>
              ${(p.note || p.description) ? `<div style="font-size:0.75rem; color:var(--clr-text-muted); margin-top:3px; font-style:italic">💬 ${escapeHtml(p.note || p.description)}</div>` : ''}
            </td>
            <td data-label="Amount Paid" style="font-weight:700; color:var(--clr-success)">
              ${formatCurrency(amount)}
            </td>
            <td data-label="Actions" style="white-space: nowrap;">
              <button class="btn btn-secondary btn-sm print-salary-btn" data-pay-id="${p.id}" title="Print Slip" style="display:inline-flex; align-items:center; gap:4px; padding:3px 8px; font-size:0.75rem; margin-right: 4px;">
                🖨️ Slip
              </button>
              <button class="btn btn-danger btn-sm del-salary-btn" data-pay-id="${p.id}" title="Delete Payment Record" style="display:inline-flex; align-items:center; gap:4px; padding:3px 8px; font-size:0.75rem; background:#fee2e2; color:#dc2626; border:1px solid #fca5a5; font-weight:600;">
                🗑️ Delete
              </button>
            </td>
          </tr>
        `;
      });

      payrollContainer.innerHTML = `
        <!-- Aggregate Highlights -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-bottom:18px">
          <div style="background:var(--clr-surface-2); padding:12px 16px; border-radius:8px; border:1px solid var(--clr-border)">
            <div style="font-size:0.75rem; color:var(--clr-text-muted); font-weight:600; text-transform:uppercase">Total Payroll Disbursed</div>
            <div style="font-size:1.35rem; font-weight:800; color:var(--clr-primary); margin-top:2px">${formatCurrency(totalSalaries)}</div>
          </div>
          <div style="background:var(--clr-surface-2); padding:12px 16px; border-radius:8px; border:1px solid var(--clr-border)">
            <div style="font-size:0.75rem; color:var(--clr-text-muted); font-weight:600; text-transform:uppercase">Staff Members Paid</div>
            <div style="font-size:1.35rem; font-weight:800; color:var(--clr-text); margin-top:2px">${empList.length} employee${empList.length > 1 ? 's' : ''}</div>
          </div>
          <div style="background:var(--clr-surface-2); padding:12px 16px; border-radius:8px; border:1px solid var(--clr-border)">
            <div style="font-size:0.75rem; color:var(--clr-text-muted); font-weight:600; text-transform:uppercase">Total Salary Transactions</div>
            <div style="font-size:1.35rem; font-weight:800; color:var(--clr-text); margin-top:2px">${salaries.length} payout${salaries.length > 1 ? 's' : ''}</div>
          </div>
        </div>

        <!-- Who Got Paid Summary Table -->
        <div style="margin-bottom:20px">
          <div style="font-weight:700; font-size:0.9rem; margin-bottom:8px; color:var(--clr-text)">
            👥 Staff Earnings Summary (Who got paid how much)
          </div>
          <div style="overflow-x:auto">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Role</th>
                  <th>Basic Salary</th>
                  <th>Disbursals</th>
                  <th>Total Amount Paid</th>
                  <th>Share of Payroll</th>
                </tr>
              </thead>
              <tbody>
                ${empRowsHtml}
              </tbody>
              <tfoot style="background:var(--clr-surface-2); font-weight:700; border-top:2px solid var(--clr-border)">
                <tr>
                  <td colspan="4">Total Staff Payroll</td>
                  <td style="color:var(--clr-primary); font-size:1.05rem">${formatCurrency(totalSalaries)}</td>
                  <td>100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <!-- Detailed Salary Payouts Log -->
        <div>
          <div style="font-weight:700; font-size:0.9rem; margin-bottom:8px; color:var(--clr-text)">
            🧾 Salary Payouts & Slips Log
          </div>
          <div style="overflow-x:auto">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Voucher #</th>
                  <th>Payment Date</th>
                  <th>Staff Member</th>
                  <th>Month / Period</th>
                  <th>Type</th>
                  <th>Amount Paid</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${paymentSlipsHtml}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }
  }

  // --- RENDER TAB 2: UTILITY BILLS BREAKDOWN ---
  const billsContainer = document.getElementById('bills-summary-content');
  if (billsContainer) {
    if (bills.length === 0) {
      billsContainer.innerHTML = `
        <div style="padding:32px 16px; text-align:center; color:var(--clr-text-muted)">
          <div style="font-size:2rem; margin-bottom:8px">⚡</div>
          <div style="font-weight:600">No utility bills recorded for this period</div>
          <div style="font-size:0.8rem; margin-top:4px">Logged operational bills (Light, Water, Internet, Gas, etc.) will appear here.</div>
        </div>
      `;
    } else {
      const typeMap = {
        'Light': { total: 0, count: 0, icon: icon('zap', { size: 15 }) },
        'Water': { total: 0, count: 0, icon: icon('droplet', { size: 15 }) },
        'Internet': { total: 0, count: 0, icon: icon('utility', { size: 15 }) },
        'Gas': { total: 0, count: 0, icon: icon('zap', { size: 15 }) },
        'Maintenance': { total: 0, count: 0, icon: icon('receipt', { size: 15 }) },
        'Other': { total: 0, count: 0, icon: icon('receipt', { size: 15 }) }
      };

      bills.forEach(b => {
        const t = b.type || 'Other';
        if (!typeMap[t]) typeMap[t] = { total: 0, count: 0, icon: icon('receipt', { size: 15 }) };
        typeMap[t].total += Number(b.amount || 0);
        typeMap[t].count += 1;
      });

      const billCardsHtml = Object.entries(typeMap)
        .filter(([_, data]) => data.total > 0 || data.count > 0)
        .map(([type, data]) => `
          <div style="background:var(--clr-surface-2); padding:12px 16px; border-radius:8px; border:1px solid var(--clr-border)">
            <div style="display:flex; justify-content:space-between; align-items:center">
              <span style="font-size:0.8rem; font-weight:700">${data.icon} ${type}</span>
              <span style="font-size:0.72rem; color:var(--clr-text-muted)">${data.count} bill${data.count > 1 ? 's' : ''}</span>
            </div>
            <div style="font-size:1.15rem; font-weight:800; color:var(--clr-accent); margin-top:4px">${formatCurrency(data.total)}</div>
          </div>
        `).join('');

      let billRowsHtml = '';
      const sortedBills = [...bills].sort((a, b) => {
        const dA = new Date(a.date || a.createdAt || 0).getTime();
        const dB = new Date(b.date || b.createdAt || 0).getTime();
        return dB - dA;
      });

      sortedBills.forEach(b => {
        let typeEmoji = '🧾';
        if (b.type === 'Light') typeEmoji = '⚡';
        if (b.type === 'Water') typeEmoji = '💧';
        if (b.type === 'Internet') typeEmoji = '🌐';
        if (b.type === 'Gas') typeEmoji = '🔥';
        if (b.type === 'Maintenance') typeEmoji = '🛠️';

        billRowsHtml += `
          <tr>
            <td data-label="Date">${formatDate(b.date || b.createdAt, true)}</td>
            <td data-label="Type">
              <span style="font-weight:600">${typeEmoji} ${b.type || 'Other'}</span>
            </td>
            <td data-label="Description">${b.description || '—'}</td>
            <td data-label="Amount" style="font-weight:700; color:var(--clr-accent)">
              ${formatCurrency(b.amount || 0)}
            </td>
          </tr>
        `;
      });

      billsContainer.innerHTML = `
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:12px; margin-bottom:18px">
          ${billCardsHtml}
        </div>

        <div style="overflow-x:auto">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Description</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${billRowsHtml}
            </tbody>
            <tfoot style="background:var(--clr-surface-2); font-weight:700; border-top:2px solid var(--clr-border)">
              <tr>
                <td colspan="3">Total Utility Bills</td>
                <td style="color:var(--clr-accent); font-size:1.05rem">${formatCurrency(totalBills)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;
    }
  }

  // --- RENDER TAB 3: ALL OUTFLOWS COMBINED ---
  const allContainer = document.getElementById('all-outflows-content');
  if (allContainer) {
    const combinedOutflows = [
      ...salaries.map(s => {
        const emp = empMap[s.employeeId] || { name: s.employeeName || 'Staff Member', role: 'Staff' };
        return {
          type: 'Salary',
          categoryBadge: 'badge-primary',
          title: `👥 Payroll: ${emp.name}`,
          desc: `${s.paymentType || 'Salary'} · ${emp.role}`,
          amount: Number(s.totalPaid || s.amount || 0),
          date: s.date || s.createdAt,
          raw: s,
          isSalary: true,
          emp
        };
      }),
      ...bills.map(b => ({
        type: 'Utility Bill',
        categoryBadge: 'badge-accent',
        title: `⚡ Bill: ${b.type || 'Operational Expense'}`,
        desc: b.description || 'Hotel Operational Expense',
        amount: Number(b.amount || 0),
        date: b.date || b.createdAt,
        raw: b,
        isSalary: false
      })),
      ...commissions.map(c => {
        const isMultiple = (c.bookingNumbers && c.bookingNumbers.length > 1) || String(c.bookingNumber || '').includes(',');
        return {
          type: 'Commission',
          categoryBadge: 'badge-primary',
          title: `💼 Commission: Booking${isMultiple ? 's' : ''} #${c.bookingNumber || '—'}`,
          desc: c.details || (c.guestName ? `Guest: ${c.guestName}` : 'Booking commission payout'),
          amount: Number(c.amount || 0),
          date: c.paidAt || c.date || c.createdAt,
          raw: c,
          isSalary: false
        };
      })
    ].sort((a, b) => {
      const dA = new Date(a.date || 0).getTime();
      const dB = new Date(b.date || 0).getTime();
      return dB - dA;
    });

    if (combinedOutflows.length === 0) {
      allContainer.innerHTML = `
        <div style="padding:32px 16px; text-align:center; color:var(--clr-text-muted)">
          <div style="font-size:2rem; margin-bottom:8px">📋</div>
          <div style="font-weight:600">No expense records logged for this period</div>
        </div>
      `;
    } else {
      let combinedRowsHtml = '';
      combinedOutflows.forEach(item => {
        combinedRowsHtml += `
          <tr>
            <td data-label="Date">${formatDate(item.date, true)}</td>
            <td data-label="Type">
              <span class="badge ${item.categoryBadge}">${item.type}</span>
            </td>
            <td data-label="Beneficiary / Item" style="font-weight:600">${item.title}</td>
            <td data-label="Description" style="color:var(--clr-text-muted)">${item.desc}</td>
            <td data-label="Outflow Amount" style="font-weight:700; color:var(--clr-danger)">
              ${formatCurrency(item.amount)}
            </td>
          </tr>
        `;
      });

      allContainer.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding:10px 16px; background:var(--clr-danger-dim); border-radius:8px; border:1px solid rgba(239,68,68,0.2)">
          <div>
            <span style="font-weight:700; color:var(--clr-text)">Total Cash Outflow:</span>
            <span style="font-size:0.8rem; color:var(--clr-text-muted); margin-left:8px">(${salaries.length} payroll + ${bills.length} bills)</span>
          </div>
          <strong style="font-size:1.15rem; color:var(--clr-danger)">${formatCurrency(totalExpenses)}</strong>
        </div>

        <div style="overflow-x:auto">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Payee / Item</th>
                <th>Details</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${combinedRowsHtml}
            </tbody>
          </table>
        </div>
      `;
    }
  }

  // Bind print voucher buttons in the salary log
  document.querySelectorAll('.print-salary-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const payId = btn.dataset.payId;
      const payment = salaries.find(p => p.id === payId);
      if (!payment) return;
      const emp = empMap[payment.employeeId] || {
        name: payment.employeeName || 'Staff Member',
        role: 'Staff'
      };
      openPrintSalaryBill(payment, emp);
    });
  });

  // Bind delete voucher buttons in the salary log
  document.querySelectorAll('.del-salary-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const payId = btn.dataset.payId;
      const payment = salaries.find(p => p.id === payId);
      if (!payment) return;
      const emp = empMap[payment.employeeId] || {
        name: payment.employeeName || 'Staff Member',
        role: 'Staff'
      };
      const amount = Number(payment.totalPaid || payment.amount || 0);
      const period = payment.month && payment.year ? ` (${payment.month}/${payment.year})` : '';

      if (confirm(`Are you sure you want to delete this salary payment of Rs ${amount.toLocaleString()}${period} for ${emp.name}? This will reverse the payment and restore their pending balance.`)) {
        try {
          btn.disabled = true;
          await deleteSalaryPayment(payId);
          allSalaryPayments = allSalaryPayments.filter(p => p.id !== payId);
          showToast('Salary payment deleted. Payroll recalculated.', 'info');
          refreshData();
        } catch (err) {
          console.error('Error deleting salary payment:', err);
          showToast('Failed to delete salary payment.', 'error');
          btn.disabled = false;
        }
      }
    });
  });
}

function updateCashFlowSummary(bookings, bills, salaries, commissions = 0, profit) {
  const container = document.getElementById('cashflow-summary-content');
  if (!container) return;

  const totalAdvance = bookings.reduce((s, b) => s + getBookingPaid(b), 0);
  const totalRemaining = bookings.reduce((s, b) => {
    const rem = Math.max(0, Number(b.fullPrice || 0) - Number(b.discountAmount || 0) - getBookingPaid(b));
    return s + rem;
  }, 0);

  container.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:12px; font-size:0.86rem">
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:var(--clr-surface-2); border-radius:8px">
        <span style="color:var(--clr-text-muted)">💵 Advance Collected:</span>
        <strong style="color:var(--clr-success)">${formatCurrency(totalAdvance)}</strong>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:var(--clr-surface-2); border-radius:8px">
        <span style="color:var(--clr-text-muted)">⏳ Pending Receivables:</span>
        <strong style="color:var(--clr-accent)">${formatCurrency(totalRemaining)}</strong>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:var(--clr-surface-2); border-radius:8px">
        <span style="color:var(--clr-text-muted)">⚡ Operational Expenses (Bills):</span>
        <strong style="color:var(--clr-danger)">${formatCurrency(bills)}</strong>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:var(--clr-surface-2); border-radius:8px">
        <span style="color:var(--clr-text-muted)">👥 Payroll Outflow (Salaries):</span>
        <strong style="color:var(--clr-danger)">${formatCurrency(salaries)}</strong>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:var(--clr-surface-2); border-radius:8px">
        <span style="color:var(--clr-text-muted)">💼 Commissions Paid:</span>
        <strong style="color:var(--clr-danger)">${formatCurrency(commissions)}</strong>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; background:${profit >= 0 ? 'var(--clr-success-dim)' : 'var(--clr-danger-dim)'}; border-radius:8px; border:1px solid ${profit >= 0 ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}">
        <span style="font-weight:700; color:var(--clr-text)">Net Financial Result:</span>
        <strong style="font-size:1.05rem; color:${profit >= 0 ? 'var(--clr-success)' : 'var(--clr-danger)'}">
          ${profit < 0 ? '-' : '+'}${formatCurrency(Math.abs(profit))}
        </strong>
      </div>
    </div>
  `;
}

const CHART_COLORS = {
  primary:     'rgba(79,114,245,0.85)',
  primaryLine: '#4f72f5',
  accent:      'rgba(245,105,42,0.85)',
  success:     'rgba(34,197,94,0.85)',
  successLine: '#22c55e',
  danger:      'rgba(239,68,68,0.85)',
  dangerLine:  '#ef4444',
  purple:      'rgba(124,92,246,0.85)',
  pink:        'rgba(244,114,182,0.85)',
  teal:        'rgba(20,184,166,0.85)',
  yellow:      'rgba(245,158,11,0.85)',
};

const chartDefaults = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { labels: { color: '#64748b', font: { family: 'Inter', size: 12 } } }
  },
  scales: {
    x: { ticks: { color: '#64748b' }, grid: { color: 'rgba(30,45,78,0.06)' } },
    y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(30,45,78,0.08)' } }
  }
};

function renderFinanceChart(income, expenses, profit) {
  const canvas = document.getElementById('chart-finance');
  if (!canvas) return;
  charts.finance?.destroy();

  charts.finance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: MONTHS.map(m => m.slice(0, 3)),
      datasets: [
        {
          type: 'bar',
          label: 'Income (LKR)',
          data: income,
          backgroundColor: CHART_COLORS.primary,
          borderRadius: 4,
          borderSkipped: false,
        },
        {
          type: 'bar',
          label: 'Expenses (LKR)',
          data: expenses,
          backgroundColor: CHART_COLORS.danger,
          borderRadius: 4,
          borderSkipped: false,
        },
        {
          type: 'line',
          label: 'Net Profit (LKR)',
          data: profit,
          borderColor: CHART_COLORS.successLine,
          backgroundColor: 'rgba(34,197,94,0.1)',
          tension: 0.35,
          borderWidth: 2.5,
          pointBackgroundColor: CHART_COLORS.successLine,
          pointRadius: 4,
          fill: false,
        }
      ]
    },
    options: {
      ...chartDefaults,
      plugins: {
        ...chartDefaults.plugins,
        tooltip: {
          callbacks: {
            label: (ctx) => `  ${ctx.dataset.label}: ${formatCurrency(ctx.raw)}`
          }
        }
      }
    }
  });
}

function renderExpenseBreakdownChart(salariesTotal, bills, commissionsTotal = 0) {
  const canvas = document.getElementById('chart-expense-breakdown');
  if (!canvas) return;
  charts.expenseBreakdown?.destroy();

  // Categorize bills
  const typeMap = {
    'Light': 0,
    'Water': 0,
    'Internet': 0,
    'Gas': 0,
    'Maintenance': 0,
    'Other': 0
  };

  bills.forEach(b => {
    const t = b.type || 'Other';
    if (typeMap[t] !== undefined) typeMap[t] += Number(b.amount || 0);
    else typeMap['Other'] += Number(b.amount || 0);
  });

  const categories = [
    { label: 'Staff Salaries', amount: salariesTotal, color: CHART_COLORS.purple },
    { label: 'Commissions', amount: commissionsTotal, color: '#38bdf8' },
    { label: 'Electricity (Light)', amount: typeMap.Light, color: CHART_COLORS.yellow },
    { label: 'Water', amount: typeMap.Water, color: CHART_COLORS.teal },
    { label: 'Internet', amount: typeMap.Internet, color: CHART_COLORS.primary },
    { label: 'Gas', amount: typeMap.Gas, color: CHART_COLORS.accent },
    { label: 'Maintenance', amount: typeMap.Maintenance, color: CHART_COLORS.danger },
    { label: 'Other Expenses', amount: typeMap.Other, color: CHART_COLORS.pink },
  ].filter(c => c.amount > 0);

  if (categories.length === 0) {
    categories.push({ label: 'No Expenses Recorded', amount: 1, color: 'rgba(148,163,184,0.3)' });
  }

  charts.expenseBreakdown = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: categories.map(c => c.label),
      datasets: [{
        data: categories.map(c => c.amount),
        backgroundColor: categories.map(c => c.color),
        borderWidth: 2,
        borderColor: '#ffffff',
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: { color: '#64748b', font: { family: 'Inter', size: 11 }, boxWidth: 12 }
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              if (categories[0].label === 'No Expenses Recorded') return ' No expenses recorded';
              return ` ${ctx.label}: ${formatCurrency(ctx.raw)}`;
            }
          }
        }
      }
    }
  });
}

function renderOccupancyChart(bookings, year) {
  const canvas = document.getElementById('chart-occupancy');
  if (!canvas) return;
  charts.occupancy?.destroy();

  const monthlyNights = Array(12).fill(0);
  bookings.forEach(b => {
    const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
    monthlyNights[ci.getMonth()] += nightCount(b.checkIn, b.checkOut);
  });

  const maxPerMonth = MONTHS.map((_, i) => {
    const days = new Date(year, i + 1, 0).getDate();
    return days * 7;
  });

  charts.occupancy = new Chart(canvas, {
    type: 'line',
    data: {
      labels: MONTHS.map(m => m.slice(0, 3)),
      datasets: [{
        label: 'Occupancy %',
        data: monthlyNights.map((n, i) => +((n / maxPerMonth[i] * 100).toFixed(1))),
        borderColor: CHART_COLORS.primaryLine,
        backgroundColor: 'rgba(108,138,255,0.1)',
        tension: 0.4,
        fill: true,
        pointBackgroundColor: CHART_COLORS.primaryLine,
        pointRadius: 4,
      }]
    },
    options: { ...chartDefaults }
  });
}

function renderRoomChart(bookings) {
  const canvas = document.getElementById('chart-rooms');
  if (!canvas) return;
  charts.rooms?.destroy();

  const roomCounts = Array(7).fill(0);
  bookings.forEach(b => {
    if (b.roomNumber >= 100 && b.roomNumber <= 106) {
      roomCounts[b.roomNumber - 100]++;
    }
  });

  charts.rooms = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: [100, 101, 102, 103, 104, 105, 106].map(n => `Room ${n}`),
      datasets: [{
        data: roomCounts,
        backgroundColor: [
          CHART_COLORS.primary, CHART_COLORS.accent, CHART_COLORS.success,
          CHART_COLORS.purple, CHART_COLORS.pink, CHART_COLORS.teal, CHART_COLORS.yellow
        ],
        borderWidth: 2,
        borderColor: '#ffffff',
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#94a3b8', font: { family: 'Inter' } }, position: 'right' }
      }
    }
  });
}

function renderMealChart(bookings) {
  const canvas = document.getElementById('chart-meals');
  if (!canvas) return;
  charts.meals?.destroy();

  const meals = { BB: 0, HB: 0, FB: 0, None: 0 };
  bookings.forEach(b => { meals[b.meals] = (meals[b.meals] || 0) + 1; });

  charts.meals = new Chart(canvas, {
    type: 'pie',
    data: {
      labels: ['Bed & Breakfast', 'Half Board', 'Full Board', 'Room Only'],
      datasets: [{
        data: [meals.BB, meals.HB, meals.FB, meals.None],
        backgroundColor: [CHART_COLORS.primary, CHART_COLORS.accent, CHART_COLORS.success, CHART_COLORS.purple],
        borderWidth: 2,
        borderColor: '#ffffff',
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#94a3b8', font: { family: 'Inter' } }, position: 'right' }
      }
    }
  });
}

function renderSourceChart(bookings) {
  const canvas = document.getElementById('chart-sources');
  if (!canvas) return;
  charts.sources?.destroy();

  const sources = {};
  bookings.forEach(b => {
    const s = b.source || 'Direct';
    sources[s] = (sources[s] || 0) + 1;
  });

  const labels = Object.keys(sources);
  const data = Object.values(sources);
  const colors = [
    CHART_COLORS.primary, CHART_COLORS.accent, CHART_COLORS.success,
    CHART_COLORS.purple, CHART_COLORS.pink, CHART_COLORS.teal
  ];

  charts.sources = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Bookings',
        data,
        backgroundColor: colors.slice(0, labels.length),
        borderRadius: 6,
        borderSkipped: false
      }]
    },
    options: {
      ...chartDefaults,
      plugins: { ...chartDefaults.plugins, legend: { display: false } }
    }
  });
}

function renderWeeklyChart(bookings) {
  const canvas = document.getElementById('chart-weekly');
  if (!canvas) return;
  charts.weekly?.destroy();

  const now = new Date();
  const weeks = ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5'];
  const weekRevenue = Array(5).fill(0);

  bookings.forEach(b => {
    const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
    if (ci.getMonth() === now.getMonth() && ci.getFullYear() === now.getFullYear()) {
      const week = Math.min(4, Math.floor((ci.getDate() - 1) / 7));
      weekRevenue[week] += Number(b.fullPrice || 0);
    }
  });

  charts.weekly = new Chart(canvas, {
    type: 'line',
    data: {
      labels: weeks,
      datasets: [{
        label: 'Revenue (LKR)',
        data: weekRevenue,
        borderColor: CHART_COLORS.accent,
        backgroundColor: 'rgba(255,123,79,0.1)',
        tension: 0.4,
        fill: true,
        pointBackgroundColor: CHART_COLORS.accent,
        pointRadius: 5,
      }]
    },
    options: { ...chartDefaults }
  });
}

function renderFinancialStatementTable(year, monthlyIncome, monthlyBills, monthlySalaries, monthlyCommissions = Array(12).fill(0), monthlyExpenses, monthlyProfit, activeMonth, monthlyLaundry = Array(12).fill(0)) {
  const container = document.getElementById('financial-statement-container');
  if (!container) return;

  const totalInc = monthlyIncome.reduce((s, v) => s + v, 0);
  const totalLaundry = monthlyLaundry.reduce((s, v) => s + v, 0);
  const totalB = monthlyBills.reduce((s, v) => s + v, 0);
  const totalS = monthlySalaries.reduce((s, v) => s + v, 0);
  const totalComm = monthlyCommissions.reduce((s, v) => s + v, 0);
  const totalExp = monthlyExpenses.reduce((s, v) => s + v, 0);
  const totalProf = monthlyProfit.reduce((s, v) => s + v, 0);
  const totalMargin = totalInc > 0 ? ((totalProf / totalInc) * 100).toFixed(1) : '0.0';

  let rowsHtml = '';
  MONTHS.forEach((mName, i) => {
    const inc = monthlyIncome[i];
    const lnd = monthlyLaundry[i] || 0;
    const b = monthlyBills[i];
    const s = monthlySalaries[i];
    const comm = monthlyCommissions[i] || 0;
    const exp = monthlyExpenses[i];
    const prof = monthlyProfit[i];
    const margin = inc > 0 ? ((prof / inc) * 100).toFixed(1) : (exp > 0 ? '-100.0' : '0.0');
    const isSelected = activeMonth !== 'all' && parseInt(activeMonth) === i;

    rowsHtml += `
      <tr style="${isSelected ? 'background:rgba(79,114,245,0.08); font-weight:600' : ''}">
        <td data-label="Month" style="font-weight:600">
          ${isSelected ? '👉 ' : ''}${mName}
        </td>
        <td data-label="Total Income" style="color:var(--clr-success); font-weight:600">
          ${formatCurrency(inc)}
        </td>
        <td data-label="Laundry Income" style="color:var(--clr-primary); font-weight:500">
          ${formatCurrency(lnd)}
        </td>
        <td data-label="Utility Bills" style="color:var(--clr-text-muted)">
          ${formatCurrency(b)}
        </td>
        <td data-label="Salaries" style="color:var(--clr-text-muted)">
          ${formatCurrency(s)}
        </td>
        <td data-label="Commissions" style="color:var(--clr-text-muted)">
          ${formatCurrency(comm)}
        </td>
        <td data-label="Total Expenses" style="color:var(--clr-danger); font-weight:600">
          ${formatCurrency(exp)}
        </td>
        <td data-label="Net Profit" style="color:${prof >= 0 ? 'var(--clr-success)' : 'var(--clr-danger)'}; font-weight:700">
          ${prof < 0 ? '-' : ''}${formatCurrency(Math.abs(prof))}
        </td>
        <td data-label="Margin" style="font-weight:600">
          <span class="badge ${prof >= 0 ? 'badge-success' : 'badge-danger'}">${margin}%</span>
        </td>
      </tr>
    `;
  });

  container.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>Month</th>
          <th>Total Income</th>
          <th>Laundry Income</th>
          <th>Utility Bills</th>
          <th>Salaries Paid</th>
          <th>Commissions</th>
          <th>Total Expenses</th>
          <th>Net Profit / Loss</th>
          <th>Margin (%)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot style="background:var(--clr-surface-2); font-weight:700; border-top:2px solid var(--clr-border)">
        <tr>
          <td>Total ${year}</td>
          <td style="color:var(--clr-success)">${formatCurrency(totalInc)}</td>
          <td style="color:var(--clr-primary)">${formatCurrency(totalLaundry)}</td>
          <td>${formatCurrency(totalB)}</td>
          <td>${formatCurrency(totalS)}</td>
          <td>${formatCurrency(totalComm)}</td>
          <td style="color:var(--clr-danger)">${formatCurrency(totalExp)}</td>
          <td style="color:${totalProf >= 0 ? 'var(--clr-success)' : 'var(--clr-danger)'}">
            ${totalProf < 0 ? '-' : ''}${formatCurrency(Math.abs(totalProf))}
          </td>
          <td>
            <span class="badge ${totalProf >= 0 ? 'badge-success' : 'badge-danger'}">${totalMargin}%</span>
          </td>
        </tr>
      </tfoot>
    </table>
  `;
}

function renderRecentSummary(bookings) {
  const el = document.getElementById('recent-summary');
  if (!el) return;

  const recent = bookings.slice(0, 8);

  if (!recent.length) {
    el.innerHTML = `<div style="padding:20px; color:var(--clr-text-muted); text-align:center">No bookings for this period</div>`;
    return;
  }

  el.innerHTML = `
    <div style="overflow-x:auto">
      <table class="data-table">
        <thead>
          <tr>
            <th>Guest</th>
            <th>Room</th>
            <th>Check-In</th>
            <th>Nights</th>
            <th>Source</th>
            <th>Revenue</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${recent.map(b => {
            const nights = nightCount(b.checkIn, b.checkOut);
            const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
            const co = b.checkOut?.toDate ? b.checkOut.toDate() : new Date(b.checkOut);
            const now = new Date();
            const isPast = co < now;
            const isCurrent = ci <= now && co >= now;
            const statusLabel = isPast ? '✅ Done' : isCurrent ? '🟢 Active' : '🔵 Upcoming';
            const statusColor = isPast ? 'var(--clr-text-muted)' : isCurrent ? 'var(--clr-success)' : 'var(--clr-primary)';
            return `
              <tr>
                <td data-label="Guest">
                  <div style="font-weight:600">${b.guestName || 'Guest'}</div>
                  <div style="font-size:0.75rem;color:var(--clr-text-muted)">${b.phone || ''}</div>
                </td>
                <td data-label="Room"><span style="font-weight:700;color:var(--clr-primary)">Room ${b.roomNumber}</span></td>
                <td data-label="Check-In">${formatDate(b.checkIn, true)}</td>
                <td data-label="Nights">${nights}</td>
                <td data-label="Source"><span class="badge badge-primary">${b.source || 'Direct'}</span></td>
                <td data-label="Revenue" style="font-weight:700">${formatCurrency(b.fullPrice)}</td>
                <td data-label="Status" style="color:${statusColor};font-weight:600;font-size:0.82rem">${statusLabel}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// ─── PDF / Print Report ──────────────────────────────────────────────────────

/** Called from the print window's dropdowns via window.opener.generateReport(year, monthFilter, singleDate) */
function generateReport(year, monthFilter, singleDate = null, dateRange = null) {
  year        = parseInt(year);
  monthFilter = String(monthFilter);
  const isSingleDate = Boolean(singleDate);
  const isDateRange  = Boolean(dateRange && dateRange.from && dateRange.to);
  const isAllMonths  = !isSingleDate && !isDateRange && monthFilter === 'all';
  const monthIdx     = (!isSingleDate && !isDateRange && !isAllMonths) ? parseInt(monthFilter) : null;

  let periodLabel = '';
  if (isSingleDate) {
    const [sy, sm, sd] = singleDate.split('-').map(Number);
    const sDateObj = new Date(sy, sm - 1, sd);
    const todayStr = toDateStr(new Date());
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yestStr = toDateStr(yest);
    let tag = '';
    if (singleDate === todayStr) tag = 'Today — ';
    else if (singleDate === yestStr) tag = 'Yesterday — ';
    periodLabel = `Daily Report: ${tag}${formatDate(sDateObj, true)}`;
  } else if (isDateRange) {
    const [rfy, rfm, rfd] = dateRange.from.split('-').map(Number);
    const [rty, rtm, rtd] = dateRange.to.split('-').map(Number);
    periodLabel = `Date Range: ${formatDate(new Date(rfy, rfm - 1, rfd), true)} → ${formatDate(new Date(rty, rtm - 1, rtd), true)}`;
  } else if (isAllMonths) {
    periodLabel = `Full Year ${year}`;
  } else {
    periodLabel = `${MONTHS[monthIdx]} ${year}`;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const empMap = {};
  allEmployees.forEach(e => { if (e && e.id) empMap[e.id] = e; });

  function resolveDate(obj) {
    const raw = obj.paidAt || obj.date || obj.createdAt;
    if (!raw) return null;
    const d = raw?.toDate ? raw.toDate() : new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  }

  function fmtD(raw) {
    if (!raw) return '—';
    const d = raw?.toDate ? raw.toDate() : new Date(raw);
    if (isNaN(d.getTime())) return '—';
    return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0,3)} ${d.getFullYear()}`;
  }

  // ── Year-level data ───────────────────────────────────────────────────────────
  const yearBookings = allBookings.filter(b => {
    if (b.status !== 'active') return false;
    const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
    return !isNaN(ci.getTime()) && ci.getFullYear() === year;
  });
  const yearBills = allUtilityBills.filter(b => {
    const d = resolveDate(b); return d && d.getFullYear() === year;
  });
  const yearSalaries = allSalaryPayments.filter(p => {
    let y = p.year ? parseInt(p.year) : null;
    if (!y) { const d = resolveDate(p); if (d) y = d.getFullYear(); }
    return y === year;
  });
  const yearCommissions = allCommissions.filter(c => {
    if (c.status !== 'paid') return false;
    const d = resolveDate(c); return d && d.getFullYear() === year;
  });
  const yearLaundry = allLaundryOrders.filter(o => {
    if (o.paymentStatus !== 'paid') return false;
    const d = resolveDate(o); return d && d.getFullYear() === year;
  });

  // ── Period-level filter ───────────────────────────────────────────────────────
  function inMonth(rec) {
    if (isAllMonths) return true;
    const d = resolveDate(rec);
    return d && d.getMonth() === monthIdx;
  }
  function salaryInMonth(p) {
    let m = (p.month !== undefined && p.month !== null) ? parseInt(p.month) - 1 : null;
    if (m === null || isNaN(m)) { const d = resolveDate(p); if (d) m = d.getMonth(); }
    return isAllMonths ? true : m === monthIdx;
  }

  const books = isDateRange
    ? allBookings.filter(b => {
        if (b.status !== 'active') return false;
        const { ciStr, coStr } = getBookingCiCoStr(b);
        return ciStr && coStr && ciStr <= dateRange.to && coStr >= dateRange.from;
      })
    : isSingleDate
    ? allBookings.filter(b => {
        if (b.status !== 'active') return false;
        const { ciStr, coStr } = getBookingCiCoStr(b);
        return ciStr === singleDate || (ciStr && coStr && ciStr <= singleDate && coStr >= singleDate);
      })
    : (isAllMonths ? yearBookings : yearBookings.filter(b => {
        const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
        return ci.getMonth() === monthIdx;
      }));

  const bills = isDateRange
    ? allUtilityBills.filter(b => {
        const ds = getRecordDateStr(b);
        return Boolean(ds && ds >= dateRange.from && ds <= dateRange.to);
      })
    : isSingleDate
    ? allUtilityBills.filter(b => getRecordDateStr(b) === singleDate)
    : (isAllMonths ? yearBills : yearBills.filter(inMonth));

  const sals = isDateRange
    ? allSalaryPayments.filter(p => {
        const ds = getRecordDateStr(p);
        return Boolean(ds && ds >= dateRange.from && ds <= dateRange.to);
      })
    : isSingleDate
    ? allSalaryPayments.filter(p => getRecordDateStr(p) === singleDate)
    : (isAllMonths ? yearSalaries : yearSalaries.filter(salaryInMonth));

  const comms = isDateRange
    ? allCommissions.filter(c => {
        if (c.status !== 'paid') return false;
        const ds = getRecordDateStr(c);
        return Boolean(ds && ds >= dateRange.from && ds <= dateRange.to);
      })
    : isSingleDate
    ? allCommissions.filter(c => c.status === 'paid' && getRecordDateStr(c) === singleDate)
    : (isAllMonths ? yearCommissions : yearCommissions.filter(inMonth));

  const laundries = isDateRange
    ? allLaundryOrders.filter(o => {
        if (o.paymentStatus !== 'paid') return false;
        const ds = getRecordDateStr(o);
        return Boolean(ds && ds >= dateRange.from && ds <= dateRange.to);
      })
    : isSingleDate
    ? allLaundryOrders.filter(o => o.paymentStatus === 'paid' && getRecordDateStr(o) === singleDate)
    : (isAllMonths ? yearLaundry : yearLaundry.filter(inMonth));

  // ── Period totals ─────────────────────────────────────────────────────────────
  const totalRoomIncome = isDateRange
    ? allBookings.filter(b => {
        if (b.status !== 'active') return false;
        const { ciStr } = getBookingCiCoStr(b);
        return ciStr && ciStr >= dateRange.from && ciStr <= dateRange.to;
      }).reduce((s, b) => s + Number(b.fullPrice || 0), 0)
    : isSingleDate
    ? books.filter(b => {
        const { ciStr } = getBookingCiCoStr(b);
        return ciStr === singleDate;
      }).reduce((s, b) => s + Number(b.fullPrice || 0), 0)
    : books.reduce((s, b) => s + Number(b.fullPrice || 0), 0);

  const totalLaundryIncome = laundries.reduce((s, o) => s + Number(o.price || 0), 0);
  const totalIncome        = totalRoomIncome + totalLaundryIncome;

  const totalBills       = bills.reduce((s, b) => s + Number(b.amount || 0), 0);
  const totalSalaries    = sals.reduce((s, p) => s + Number(p.totalPaid || p.amount || 0), 0);
  const totalCommissions = comms.reduce((s, c) => s + Number(c.amount || 0), 0);
  const totalExpenses    = totalBills + totalSalaries + totalCommissions;
  const netProfit        = totalIncome - totalExpenses;
  const margin           = totalIncome > 0 ? ((netProfit / totalIncome) * 100).toFixed(1) : '0.0';
  const isProfit         = netProfit >= 0;

  // ── 12-month arrays ───────────────────────────────────────────────────────────
  const mInc  = Array(12).fill(0);
  const mBill = Array(12).fill(0);
  const mSal  = Array(12).fill(0);
  const mComm = Array(12).fill(0);

  yearBookings.forEach(b => {
    const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
    mInc[ci.getMonth()] += Number(b.fullPrice || 0);
  });
  yearLaundry.forEach(o => {
    const d = resolveDate(o); if (d) mInc[d.getMonth()] += Number(o.price || 0);
  });
  yearBills.forEach(b => {
    const d = resolveDate(b); if (d) mBill[d.getMonth()] += Number(b.amount || 0);
  });
  yearSalaries.forEach(p => {
    let m = (p.month !== undefined && p.month !== null) ? parseInt(p.month) - 1 : null;
    if (m === null || isNaN(m)) { const d = resolveDate(p); if (d) m = d.getMonth(); }
    if (m !== null && m >= 0 && m <= 11) mSal[m] += Number(p.totalPaid || p.amount || 0);
  });
  yearCommissions.forEach(c => {
    const d = resolveDate(c); if (d) mComm[d.getMonth()] += Number(c.amount || 0);
  });

  const totYrInc  = mInc.reduce((s,v)=>s+v,0);
  const totYrBill = mBill.reduce((s,v)=>s+v,0);
  const totYrSal  = mSal.reduce((s,v)=>s+v,0);
  const totYrComm = mComm.reduce((s,v)=>s+v,0);
  const totYrExp  = totYrBill + totYrSal + totYrComm;
  const totYrProf = totYrInc - totYrExp;

  const now = new Date();
  const generatedAt = fmtD(now) + ', ' + now.toLocaleTimeString('en-LK', { hour:'2-digit', minute:'2-digit' });

  // ── HTML Sections ─────────────────────────────────────────────────────────────

  const monthlyRowsHtml = MONTHS.map((name, i) => {
    const inc  = mInc[i];
    const exp  = mBill[i] + mSal[i] + mComm[i];
    const prof = inc - exp;
    const isSelected = !isAllMonths && i === monthIdx;
    const rowCls = isSelected ? 'row-selected' : (i % 2 === 0 ? 'row-even' : '');
    const dimCls = (!isAllMonths && !isSelected) ? 'dim' : '';
    return `<tr class="${rowCls}">
      <td class="col-month ${dimCls}">${isSelected ? '▶ ' : ''}${name}</td>
      <td class="col-num income ${dimCls}">${formatCurrency(inc)}</td>
      <td class="col-num ${dimCls}">${formatCurrency(mBill[i])}</td>
      <td class="col-num ${dimCls}">${formatCurrency(mSal[i])}</td>
      <td class="col-num ${dimCls}">${formatCurrency(mComm[i])}</td>
      <td class="col-num expense ${dimCls}">${formatCurrency(exp)}</td>
      <td class="col-num ${prof >= 0 ? 'profit' : 'loss'} ${dimCls}">${prof < 0 ? '−' : ''}${formatCurrency(Math.abs(prof))}</td>
    </tr>`;
  }).join('');

  const sortedBooks = [...books].sort((a, b) => {
    const da = a.checkIn?.toDate ? a.checkIn.toDate() : new Date(a.checkIn);
    const db = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
    return db - da;
  });
  const incomeDetailHtml = sortedBooks.map((b, idx) => {
    const nights  = nightCount(b.checkIn, b.checkOut);
    const advance = getBookingPaid(b);
    const balance = Math.max(0, Number(b.fullPrice || 0) - Number(b.discountAmount || 0) - advance);
    return `<tr class="${idx % 2 === 0 ? 'row-even' : ''}">
      <td>${fmtD(b.checkIn)}</td>
      <td><strong>${escapeHtml(b.guestName || 'Guest')}</strong></td>
      <td>Room ${b.roomNumber || '—'}</td>
      <td>${nights} night${nights !== 1 ? 's' : ''}</td>
      <td>${escapeHtml(b.meals || '—')}</td>
      <td>${escapeHtml(b.source || 'Direct')}</td>
      <td class="col-num">${formatCurrency(advance)}</td>
      <td class="col-num ${balance > 0 ? 'expense' : 'profit'}">${formatCurrency(balance)}</td>
      <td class="col-num income">${formatCurrency(b.fullPrice || 0)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="9" class="empty">No bookings for this period.</td></tr>';

  const sortedSals = [...sals].sort((a, b) => (resolveDate(b)?.getTime()||0) - (resolveDate(a)?.getTime()||0));
  const salaryDetailHtml = sortedSals.map((p, idx) => {
    const emp = empMap[p.employeeId] || { name: p.employeeName || 'Staff Member', role: 'Staff' };
    const pMIdx = p.month !== undefined && p.month !== null ? parseInt(p.month) - 1 : null;
    const period = (pMIdx !== null && pMIdx >= 0 && pMIdx < 12)
      ? `${MONTHS[pMIdx].slice(0,3)} ${p.year || year}`
      : (p.year || year);
    return `<tr class="${idx % 2 === 0 ? 'row-even' : ''}">
      <td>${fmtD(p.date || p.createdAt)}</td>
      <td><strong>${escapeHtml(emp.name)}</strong></td>
      <td>${escapeHtml(emp.role || 'Staff')}</td>
      <td>${period}</td>
      <td>${escapeHtml(p.paymentType || 'Salary Settlement')}</td>
      <td class="col-num expense">${formatCurrency(Number(p.totalPaid || p.amount || 0))}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" class="empty">No salary payments for this period.</td></tr>';

  const sortedBills = [...bills].sort((a, b) => (resolveDate(b)?.getTime()||0) - (resolveDate(a)?.getTime()||0));
  const billTypeIcon = { Light:'⚡', Water:'💧', Internet:'🌐', Gas:'🔥', Maintenance:'🛠️' };
  const billDetailHtml = sortedBills.map((b, idx) => {
    const icon = billTypeIcon[b.type] || '🧾';
    return `<tr class="${idx % 2 === 0 ? 'row-even' : ''}">
      <td>${fmtD(b.date || b.createdAt)}</td>
      <td>${icon} ${escapeHtml(b.type || 'Other')}</td>
      <td>${escapeHtml(b.description || '—')}</td>
      <td class="col-num expense">${formatCurrency(b.amount || 0)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="empty">No utility bills for this period.</td></tr>';

  const sortedComms = [...comms].sort((a, b) => (resolveDate(b)?.getTime()||0) - (resolveDate(a)?.getTime()||0));
  const commDetailHtml = sortedComms.map((c, idx) => {
    return `<tr class="${idx % 2 === 0 ? 'row-even' : ''}">
      <td>${fmtD(c.paidAt || c.date || c.createdAt)}</td>
      <td>Booking #${escapeHtml(String(c.bookingNumber || '—'))}</td>
      <td>${escapeHtml(c.guestName || c.details || '—')}</td>
      <td class="col-num expense">${formatCurrency(c.amount || 0)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="empty">No commissions for this period.</td></tr>';

  const sortedLaundries = [...laundries].sort((a, b) => (resolveDate(b)?.getTime()||0) - (resolveDate(a)?.getTime()||0));
  const laundryDetailHtml = sortedLaundries.map((l, idx) => {
    return `<tr class="${idx % 2 === 0 ? 'row-even' : ''}">
      <td>${fmtD(l.date || l.createdAt)}</td>
      <td><strong>${escapeHtml(l.guestName || 'Customer')}</strong></td>
      <td>${l.roomNumber ? 'Room ' + escapeHtml(l.roomNumber) : 'Walk-in'}</td>
      <td>${escapeHtml(l.items || 'Laundry Service')}</td>
      <td class="col-num income">${formatCurrency(l.price || 0)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="5" class="empty">No laundry records for this period.</td></tr>';

  // ── Return the complete report body HTML ──────────────────────────────────────
  return {
    periodLabel,
    generatedAt,
    year,
    isProfit,
    html: `
    <!-- ── REPORT HEADER ── -->
    <div class="report-header">
      <div class="hotel-name">🏨 Hotel Management System</div>
      <div class="report-title">Financial Income &amp; Expense Report</div>
      <div class="report-title" style="font-size:15px; color:#4f72f5; margin-top:4px;">${periodLabel}</div>
      <div class="report-meta">Generated on ${generatedAt}</div>
    </div>

    <!-- ── SUMMARY KPIs ── -->
    <div class="section-title">📋 Financial Summary</div>
    <div class="kpi-grid">
      <div class="kpi-card income-card">
        <div class="kpi-label">💰 Total Income</div>
        <div class="kpi-value">${formatCurrency(totalIncome)}</div>
        <div class="kpi-sub">Rooms: ${formatCurrency(totalRoomIncome)} · Laundry: ${formatCurrency(totalLaundryIncome)}</div>
      </div>
      <div class="kpi-card expense-card">
        <div class="kpi-label">💸 Total Expenses</div>
        <div class="kpi-value">${formatCurrency(totalExpenses)}</div>
        <div class="kpi-sub">${sals.length} salary · ${bills.length} bills · ${comms.length} commissions</div>
      </div>
      <div class="kpi-card ${isProfit ? 'profit-card' : 'loss-card'}">
        <div class="kpi-label">${isProfit ? '💎 Net Profit' : '⚠️ Net Deficit'}</div>
        <div class="kpi-value">${netProfit < 0 ? '−' : ''}${formatCurrency(Math.abs(netProfit))}</div>
        <div class="kpi-sub">Margin: ${margin}%</div>
      </div>
    </div>

    <!-- ── EXPENSE BREAKDOWN ── -->
    <div class="section-title">📊 Expense Breakdown</div>
    <div class="breakdown-bar" style="margin-bottom:28px;">
      <div class="breakdown-item">
        <span class="breakdown-label">⚡ Utility Bills</span>
        <span class="breakdown-val c-amber">${formatCurrency(totalBills)}</span>
      </div>
      <div class="breakdown-item">
        <span class="breakdown-label">👥 Staff Salaries</span>
        <span class="breakdown-val c-purple">${formatCurrency(totalSalaries)}</span>
      </div>
      <div class="breakdown-item">
        <span class="breakdown-label">💼 Commissions Paid</span>
        <span class="breakdown-val c-blue">${formatCurrency(totalCommissions)}</span>
      </div>
    </div>

    <!-- ── P&L STATEMENT ── -->
    <div class="section-title">🧾 Profit &amp; Loss Statement</div>
    <div class="fin-summary" style="margin-bottom:28px;">
      <div class="fin-row">
        <span>💰 Gross Revenue (Rooms + Laundry)</span>
        <strong style="color:#16a34a">${formatCurrency(totalIncome)}</strong>
      </div>
      <div class="fin-row" style="font-size:12px; color:#4b5563">
        <span>&nbsp;&nbsp;&nbsp;🏨 Room Bookings Revenue (${books.length} bookings)</span>
        <span>${formatCurrency(totalRoomIncome)}</span>
      </div>
      <div class="fin-row" style="font-size:12px; color:#4b5563">
        <span>&nbsp;&nbsp;&nbsp;🧺 Laundry Services Revenue (${laundries.length} orders)</span>
        <span>${formatCurrency(totalLaundryIncome)}</span>
      </div>
      <div class="fin-row">
        <span>&nbsp;&nbsp;&nbsp;⚡ Less: Utility Bills</span>
        <span style="color:#dc2626">(${formatCurrency(totalBills)})</span>
      </div>
      <div class="fin-row">
        <span>&nbsp;&nbsp;&nbsp;👥 Less: Staff Salaries &amp; Payroll</span>
        <span style="color:#dc2626">(${formatCurrency(totalSalaries)})</span>
      </div>
      <div class="fin-row">
        <span>&nbsp;&nbsp;&nbsp;💼 Less: Commissions Paid</span>
        <span style="color:#dc2626">(${formatCurrency(totalCommissions)})</span>
      </div>
      <div class="fin-row">
        <span>💸 Total Expenses</span>
        <strong style="color:#dc2626">${formatCurrency(totalExpenses)}</strong>
      </div>
      <div class="fin-row total-row">
        <span>${isProfit ? '💎 NET PROFIT' : '⚠️ NET DEFICIT'}</span>
        <strong style="color:${isProfit ? '#16a34a' : '#dc2626'}; font-size:16px;">
          ${netProfit < 0 ? '−' : ''}${formatCurrency(Math.abs(netProfit))}
          &nbsp;<small style="font-size:11px; font-weight:400;">(${margin}% margin)</small>
        </strong>
      </div>
    </div>

    <!-- ── MONTHLY BREAKDOWN TABLE ── -->
    <div class="section">
      <div class="section-title">📅 Monthly Breakdown — ${year}</div>
      <table>
        <thead class="monthly-head">
          <tr>
            <th>Month</th>
            <th class="col-num">Booking Income</th>
            <th class="col-num">Utility Bills</th>
            <th class="col-num">Salaries</th>
            <th class="col-num">Commissions</th>
            <th class="col-num">Total Expenses</th>
            <th class="col-num">Net Profit / Loss</th>
          </tr>
        </thead>
        <tbody>${monthlyRowsHtml}</tbody>
        <tfoot class="monthly-foot">
          <tr>
            <td>TOTAL ${year}</td>
            <td class="col-num income">${formatCurrency(totYrInc)}</td>
            <td class="col-num">${formatCurrency(totYrBill)}</td>
            <td class="col-num">${formatCurrency(totYrSal)}</td>
            <td class="col-num">${formatCurrency(totYrComm)}</td>
            <td class="col-num expense">${formatCurrency(totYrExp)}</td>
            <td class="col-num ${totYrProf >= 0 ? 'profit' : 'loss'}">${totYrProf < 0 ? '−' : ''}${formatCurrency(Math.abs(totYrProf))}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <!-- ── INCOME DETAIL TABLE ── -->
    <div class="section">
      <div class="section-title">💰 Income Detail — Booking Revenue (${periodLabel})</div>
      <table>
        <thead class="income-head">
          <tr>
            <th>Check-In Date</th><th>Guest Name</th><th>Room</th><th>Nights</th>
            <th>Meal Plan</th><th>Source</th>
            <th class="col-num">Advance Paid</th>
            <th class="col-num">Balance Due</th>
            <th class="col-num">Full Price</th>
          </tr>
        </thead>
        <tbody>${incomeDetailHtml}</tbody>
        <tfoot class="income-foot">
          <tr>
            <td colspan="8">TOTAL BOOKING INCOME &nbsp;(${books.length} booking${books.length !== 1 ? 's' : ''})</td>
            <td class="col-num">${formatCurrency(totalIncome)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <!-- ── SALARY / PAYROLL TABLE ── -->
    <div class="section">
      <div class="section-title">👥 Salary &amp; Payroll Disbursals (${periodLabel})</div>
      <table>
        <thead class="salary-head">
          <tr>
            <th>Payment Date</th><th>Employee Name</th><th>Role / Designation</th>
            <th>Salary Period</th><th>Payment Type</th>
            <th class="col-num">Amount Paid</th>
          </tr>
        </thead>
        <tbody>${salaryDetailHtml}</tbody>
        <tfoot class="expense-foot">
          <tr>
            <td colspan="5">TOTAL PAYROLL &nbsp;(${sals.length} payment${sals.length !== 1 ? 's' : ''})</td>
            <td class="col-num">${formatCurrency(totalSalaries)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <!-- ── UTILITY BILLS TABLE ── -->
    <div class="section">
      <div class="section-title">⚡ Utility Bills (${periodLabel})</div>
      <table>
        <thead class="bill-head">
          <tr>
            <th>Date</th><th>Category</th><th>Description</th>
            <th class="col-num">Amount</th>
          </tr>
        </thead>
        <tbody>${billDetailHtml}</tbody>
        <tfoot class="expense-foot">
          <tr>
            <td colspan="3">TOTAL UTILITY BILLS &nbsp;(${bills.length} bill${bills.length !== 1 ? 's' : ''})</td>
            <td class="col-num">${formatCurrency(totalBills)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    ${comms.length > 0 ? `
    <!-- ── COMMISSIONS TABLE ── -->
    <div class="section">
      <div class="section-title">💼 Commissions Paid (${periodLabel})</div>
      <table>
        <thead class="comm-head">
          <tr>
            <th>Date Paid</th><th>Booking Ref</th><th>Details</th>
            <th class="col-num">Amount</th>
          </tr>
        </thead>
        <tbody>${commDetailHtml}</tbody>
        <tfoot class="expense-foot">
          <tr>
            <td colspan="3">TOTAL COMMISSIONS &nbsp;(${comms.length} payment${comms.length !== 1 ? 's' : ''})</td>
            <td class="col-num">${formatCurrency(totalCommissions)}</td>
          </tr>
        </tfoot>
      </table>
    </div>` : ''}

    ${laundries.length > 0 ? `
    <!-- ── LAUNDRY SERVICES TABLE ── -->
    <div class="section">
      <div class="section-title">🧺 Laundry Services Revenue (${periodLabel})</div>
      <table>
        <thead class="income-head">
          <tr>
            <th>Date</th><th>Customer</th><th>Room</th><th>Items / Description</th>
            <th class="col-num">Income</th>
          </tr>
        </thead>
        <tbody>${laundryDetailHtml}</tbody>
        <tfoot class="income-foot">
          <tr>
            <td colspan="4">TOTAL LAUNDRY REVENUE &nbsp;(${laundries.length} order${laundries.length !== 1 ? 's' : ''})</td>
            <td class="col-num">${formatCurrency(totalLaundryIncome)}</td>
          </tr>
        </tfoot>
      </table>
    </div>` : ''}

    <!-- ── REPORT FOOTER ── -->
    <div style="border-top:2px solid #e2e8f0; padding-top:14px; margin-top:16px; display:flex; justify-content:space-between; font-size:10px; color:#94a3b8;">
      <div>Hotel Management System &bull; Confidential Financial Report</div>
      <div>Period: ${periodLabel} &bull; Generated: ${generatedAt}</div>
    </div>`
  };
}

// Expose to print window via window object
window._hotelGenerateReport = generateReport;

function downloadFinancialPDF() {
  const yearSelect  = document.getElementById('analytics-year');
  const monthSelect = document.getElementById('analytics-month');
  if (!yearSelect) return;

  const initYear        = yearSelect.value || String(new Date().getFullYear());
  const initMonthFilter = monthSelect ? monthSelect.value : 'all';
  const currentYear     = new Date().getFullYear();

  const printWin = window.open('', '_blank', 'width=1060,height=860,scrollbars=yes');
  if (!printWin) {
    showToast('Please allow popups to generate the report.', 'error');
    return;
  }

  // Build month options HTML
  const monthOptionsHtml = `<option value="all">All Months</option>` +
    MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('');

  // Build year options HTML
  const yearOptionsHtml = [0, 1, 2].map(i => {
    const y = currentYear - i;
    return `<option value="${y}">${y}</option>`;
  }).join('');

  const { html: reportHtml, periodLabel, generatedAt } = generateReport(initYear, initMonthFilter, currentDateFilter, dateRangeFilter);

  printWin.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Financial Report</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 13px;
      color: #1e293b;
      background: #fff;
    }

    /* ── Print toolbar (hidden on print) ── */
    .print-bar {
      position: fixed;
      top: 0; left: 0; right: 0;
      background: #4f72f5;
      color: #fff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 20px;
      z-index: 9999;
      gap: 12px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    }
    .print-bar .pb-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .print-bar .pb-label { font-weight: 700; font-size: 14px; white-space: nowrap; }
    .print-bar select {
      padding: 5px 10px;
      border-radius: 6px;
      border: none;
      font-size: 13px;
      font-weight: 600;
      color: #1e293b;
      cursor: pointer;
      background: #fff;
      min-width: 120px;
    }
    .print-bar button {
      background: #fff;
      color: #4f72f5;
      border: none;
      border-radius: 6px;
      padding: 7px 18px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      white-space: nowrap;
    }
    .print-bar button:hover { background: #e0e7ff; }
    .print-bar .pb-hint { font-size: 11px; opacity: 0.8; white-space: nowrap; }

    /* ── Report wrapper ── */
    .report-wrapper {
      max-width: 960px;
      margin: 76px auto 40px;
      padding: 0 20px;
    }

    /* ── HEADER ── */
    .report-header {
      text-align: center;
      padding: 24px 0 18px;
      border-bottom: 3px solid #4f72f5;
      margin-bottom: 28px;
    }
    .report-header .hotel-name  { font-size: 24px; font-weight: 800; color: #4f72f5; }
    .report-header .report-title { font-size: 17px; font-weight: 700; color: #1e293b; margin-top: 6px; }
    .report-header .report-meta  { font-size: 11px; color: #64748b; margin-top: 5px; }

    /* ── Section titles ── */
    .section-title {
      font-size: 14px; font-weight: 700; color: #1e293b;
      margin-bottom: 12px; padding-bottom: 6px;
      border-bottom: 2px solid #e2e8f0;
    }

    /* ── KPI grid ── */
    .kpi-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; margin-bottom: 28px; }
    .kpi-card { border-radius: 10px; padding: 18px 16px; text-align: center; }
    .kpi-card.income-card  { background: #f0fdf4; border: 1.5px solid #86efac; }
    .kpi-card.expense-card { background: #fff1f2; border: 1.5px solid #fca5a5; }
    .kpi-card.profit-card  { background: #f0fdf4; border: 1.5px solid #86efac; }
    .kpi-card.loss-card    { background: #fff1f2; border: 1.5px solid #fca5a5; }
    .kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 6px; }
    .kpi-card.income-card  .kpi-label, .kpi-card.profit-card .kpi-label { color: #166534; }
    .kpi-card.expense-card .kpi-label, .kpi-card.loss-card   .kpi-label { color: #991b1b; }
    .kpi-value { font-size: 22px; font-weight: 800; margin-bottom: 4px; }
    .kpi-card.income-card  .kpi-value, .kpi-card.profit-card .kpi-value { color: #16a34a; }
    .kpi-card.expense-card .kpi-value, .kpi-card.loss-card   .kpi-value { color: #dc2626; }
    .kpi-sub { font-size: 10px; color: #64748b; }

    /* ── Breakdown bar ── */
    .breakdown-bar {
      display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;
      padding: 14px 18px; margin-bottom: 28px;
    }
    .breakdown-item { display: flex; justify-content: space-between; align-items: center; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; }
    .breakdown-label { font-size: 11px; color: #64748b; }
    .breakdown-val   { font-weight: 700; font-size: 13px; }
    .c-amber  { color: #d97706; }
    .c-purple { color: #7c3aed; }
    .c-blue   { color: #0ea5e9; }

    /* ── P&L box ── */
    .fin-summary { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin-bottom: 28px; }
    .fin-row { display: flex; justify-content: space-between; align-items: center; padding: 7px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
    .fin-row:last-child { border-bottom: none; }
    .fin-row.total-row { font-weight: 700; font-size: 14px; margin-top: 4px; padding-top: 10px; border-top: 2px solid #e2e8f0; border-bottom: none; }

    /* ── Tables ── */
    .section { margin-bottom: 32px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    thead tr { color: #fff; }
    thead.income-head  tr { background: #16a34a; }
    thead.salary-head  tr { background: #7c3aed; }
    thead.bill-head    tr { background: #d97706; }
    thead.comm-head    tr { background: #0284c7; }
    thead.monthly-head tr { background: #4f72f5; }
    th { padding: 9px 10px; text-align: left; font-weight: 600; }
    th.col-num { text-align: right; }
    td { padding: 7px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    td.col-num   { text-align: right; font-variant-numeric: tabular-nums; }
    td.income    { color: #16a34a; font-weight: 600; }
    td.expense   { color: #dc2626; font-weight: 600; }
    td.profit    { color: #16a34a; font-weight: 700; }
    td.loss      { color: #dc2626; font-weight: 700; }
    td.col-month { font-weight: 500; }
    td.dim       { color: #94a3b8; }
    tr.row-even     { background: #f8fafc; }
    tr.row-selected { background: #eef3ff; font-weight: 700; }
    tr.empty td { color: #94a3b8; font-style: italic; padding: 16px 10px; text-align: center; }
    tfoot tr { font-weight: 700; font-size: 13px; }
    tfoot.income-foot  tr { background: #dcfce7; color: #166534; }
    tfoot.expense-foot tr { background: #fee2e2; color: #991b1b; }
    tfoot.monthly-foot tr { background: #e2e8f0; color: #1e293b; }

    /* ── Page footer (print only) ── */
    .page-footer { display: none; }

    /* ══ PRINT STYLES ══ */
    @media print {
      .print-bar { display: none; }
      body { font-size: 11px; }
      .report-wrapper { margin: 0; padding: 8mm 10mm; max-width: 100%; }
      .kpi-grid { gap: 10px; }
      .kpi-card { padding: 12px; }
      .kpi-value { font-size: 17px; }
      .breakdown-bar { padding: 10px 14px; }
      table { font-size: 10px; }
      th, td { padding: 5px 7px; }
      .section { page-break-inside: avoid; }
      .section-title { page-break-after: avoid; }
      thead { display: table-header-group; }
      tfoot { display: table-footer-group; }
      tr { page-break-inside: avoid; }
      .page-footer {
        display: flex; position: fixed; bottom: 5mm; left: 10mm; right: 10mm;
        font-size: 9px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 4px;
        justify-content: space-between;
      }
      @page { size: A4 portrait; margin: 12mm 10mm; }
    }
  </style>
</head>
<body>

  <!-- Print toolbar -->
  <div class="print-bar">
    <div class="pb-left">
      <span class="pb-label">📊 Financial Report</span>
      <select id="rpt-month" onchange="reloadReport()">
        ${monthOptionsHtml}
      </select>
      <select id="rpt-year" onchange="reloadReport()">
        ${yearOptionsHtml}
      </select>
      <span class="pb-hint">← Change period, report updates instantly</span>
    </div>
    <button onclick="window.print()">🖨️ Print / Save PDF</button>
  </div>

  <!-- Report body (re-rendered on dropdown change) -->
  <div class="report-wrapper" id="report-body">
    ${reportHtml}
  </div>

  <div class="page-footer" id="page-footer-el">
    <span>Hotel Management System — Confidential</span>
    <span id="footer-period">${periodLabel}</span>
  </div>

  <script>
    // Pre-select the dropdowns to match what was chosen on the main page
    document.getElementById('rpt-month').value = '${initMonthFilter}';
    document.getElementById('rpt-year').value  = '${initYear}';

    const printDateRange = ${JSON.stringify(dateRangeFilter)};

    function reloadReport() {
      const y = document.getElementById('rpt-year').value;
      const m = document.getElementById('rpt-month').value;

      // Call back into the main window's generateReport function
      try {
        const result = window.opener._hotelGenerateReport(y, m, null, printDateRange);
        document.getElementById('report-body').innerHTML = result.html;
        document.title = 'Financial Report — ' + result.periodLabel;
        const fp = document.getElementById('footer-period');
        if (fp) fp.textContent = result.periodLabel;
      } catch(e) {
        console.error('Report reload failed:', e);
        document.getElementById('report-body').innerHTML =
          '<p style="padding:40px; color:#dc2626; text-align:center;">⚠️ Could not reload report. The main window may have navigated away.</p>';
      }
    }
  </script>

</body>
</html>`);

  printWin.document.close();
  printWin.focus();
}

// ─── Destroy ─────────────────────────────────────────────────────────────────

export function destroyAnalyticsPage() {
  currentDateFilter = null;
  dateRangeFilter = null;
  if (unsubBookings) { unsubBookings(); unsubBookings = null; }
  if (unsubBills) { unsubBills(); unsubBills = null; }
  if (unsubSalaries) { unsubSalaries(); unsubSalaries = null; }
  if (unsubEmployees) { unsubEmployees(); unsubEmployees = null; }
  if (unsubCommissions) { unsubCommissions(); unsubCommissions = null; }
  if (unsubLaundry) { unsubLaundry(); unsubLaundry = null; }
  Object.values(charts).forEach(c => c?.destroy());
  charts = {};
}
