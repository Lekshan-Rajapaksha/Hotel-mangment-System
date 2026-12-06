import { icon } from '../components/icons.js';
import { subscribeCashierEntries } from '../services/cashierService.js';
import {
  buildCashierCsv, getCashierDate, getCashierRange, getCashierTransactionFields, summarizeCashierEntries
} from '../utils/cashierReport.js';
import { formatCurrency } from '../utils/dateHelpers.js';

export function renderCashierReport(isAdmin) {
  return `
    <section class="card cashier-report" aria-labelledby="cashier-report-title">
      <div class="cashier-report-header">
        <div>
          <h2 id="cashier-report-title">${isAdmin ? 'Transaction report' : 'Today’s transactions'}</h2>
          <p id="cashier-report-range"></p>
        </div>
        ${isAdmin ? `
          <div class="form-group">
            <label class="form-label" for="cashier-period">Report period</label>
            <select class="form-control" id="cashier-period">
              <option value="daily">Daily (today)</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="selected">Selected date</option>
            </select>
          </div>
          <div class="form-group" id="cashier-date-field" hidden>
            <label class="form-label" for="cashier-report-date">Report date</label>
            <input type="date" class="form-control" id="cashier-report-date">
          </div>
        ` : ''}
        <button class="btn btn-primary" type="button" id="cashier-download" disabled>
          ${icon('download')} Download CSV
        </button>
      </div>
      <div class="cashier-grid cashier-report-totals" aria-live="polite">
        ${renderTotal('cashBalance', 'Net cash', 'money', 'green')}
        ${renderTotal('cardPayments', 'Card payments', 'credit-card', 'blue')}
        ${renderTotal('cashPayments', 'Cash payments', 'money', 'teal')}
        ${renderTotal('expenses', 'Cash expenses', 'receipt', 'orange')}
      </div>
    </section>`;
}

export function renderCashierTransactions() {
  return `
    <section class="card cashier-report" aria-labelledby="cashier-transactions-title">
      <h2 id="cashier-transactions-title">Transactions</h2>
      <p id="cashier-status" role="status">Loading transactions…</p>
      <div class="cashier-report-table" id="cashier-report-table" hidden>
        <table>
          <thead><tr>
            <th scope="col">Date and time</th><th scope="col">Type</th><th scope="col">Method</th>
            <th scope="col">Customer</th><th scope="col">Room</th><th scope="col">Description</th>
            <th scope="col">Amount (LKR)</th>
          </tr></thead>
          <tbody id="cashier-transactions"></tbody>
        </table>
      </div>
    </section>`;
}

export function bindCashierReport(container, isAdmin) {
  const periodInput = container.querySelector('#cashier-period');
  const dateField = container.querySelector('#cashier-date-field');
  const dateInput = container.querySelector('#cashier-report-date');
  const download = container.querySelector('#cashier-download');
  const rangeLabel = container.querySelector('#cashier-report-range');
  const status = container.querySelector('#cashier-status');
  const table = container.querySelector('#cashier-report-table');
  const history = container.querySelector('#cashier-transactions');
  const totalLabels = container.querySelectorAll('[data-cashier-total]');
  let today = getCashierDate();
  let range;
  let entries = [];
  let totals;
  let unsubscribe;
  let midnightTimer;
  if (isAdmin) {
    dateInput.value = today;
    dateInput.max = today;
    periodInput.addEventListener('change', loadReport);
    dateInput.addEventListener('change', loadReport);
  }
  download.addEventListener('click', downloadReport);
  loadReport();
  scheduleDayChange();
  document.addEventListener('visibilitychange', refreshToday);

  return () => {
    unsubscribe?.();
    clearTimeout(midnightTimer);
    document.removeEventListener('visibilitychange', refreshToday);
  };

  function loadReport() {
    unsubscribe?.();
    unsubscribe = undefined;
    const period = isAdmin ? periodInput.value : 'daily';
    if (isAdmin) dateField.hidden = period === 'daily';
    range = getCashierRange(period, period === 'daily' ? today : dateInput.value);
    entries = [];
    totals = undefined;
    history.replaceChildren();
    table.hidden = true;
    download.disabled = true;
    updateTotals('—');
    rangeLabel.textContent = range ? `${range.startDate}${range.endDate === range.startDate ? '' : ` to ${range.endDate}`} · Sri Lanka time` : '';
    status.textContent = range ? 'Loading transactions…' : 'Select a valid report date.';
    if (!range) return;

    unsubscribe = subscribeCashierEntries(range, items => {
      entries = items;
      totals = summarizeCashierEntries(entries);
      const rows = document.createDocumentFragment();
      for (const entry of entries) rows.append(renderTransaction(entry));
      history.replaceChildren(rows);
      table.hidden = entries.length === 0;
      status.textContent = entries.length ? '' : 'No transactions for this period.';
      download.disabled = false;
      updateTotals();
    }, error => {
      console.error('Could not load cashier transactions:', error);
      table.hidden = true;
      status.textContent = 'Could not load transactions.';
      download.disabled = true;
      updateTotals('Unavailable');
    });
  }

  function updateTotals(fallback) {
    for (const label of totalLabels) {
      label.textContent = fallback ?? formatCurrency(totals[label.dataset.cashierTotal] / 100);
    }
  }

  function refreshToday() {
    const date = getCashierDate();
    if (date === today) return;
    const previousToday = today;
    today = date;
    if (isAdmin) {
      dateInput.max = today;
      if (periodInput.value === 'daily' && dateInput.value === previousToday) dateInput.value = today;
    }
    if (!isAdmin || periodInput.value === 'daily') loadReport();
    scheduleDayChange();
  }

  function scheduleDayChange() {
    clearTimeout(midnightTimer);
    const { end } = getCashierRange('daily', today);
    midnightTimer = setTimeout(refreshToday, Math.max(end.getTime() - Date.now() + 250, 250));
  }

  function downloadReport() {
    if (!totals) return;
    const csv = new Blob([buildCashierCsv(entries, totals)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(csv);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cashier-${range.startDate}${range.endDate === range.startDate ? '' : `-to-${range.endDate}`}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function renderTotal(id, label, glyph, color) {
  return `
    <div class="stat-card">
      <span class="stat-icon ${color}" aria-hidden="true">${icon(glyph)}</span>
      <div>
        <div class="stat-card-title">${label}</div>
        <div class="stat-card-value" data-cashier-total="${id}">—</div>
      </div>
    </div>`;
}

function renderTransaction(entry) {
  const row = document.createElement('tr');
  const amount = (entry.type === 'expense' ? -entry.amountCents : entry.amountCents) / 100;
  for (const value of [...getCashierTransactionFields(entry), formatCurrency(amount)]) {
    const cell = row.insertCell();
    cell.textContent = value;
  }
  return row;
}
