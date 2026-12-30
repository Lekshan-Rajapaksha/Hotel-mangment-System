import { icon } from '../components/icons.js';
import { openPrintCashierReport } from '../components/printCashierReport.js';
import { deleteCashierPayment, subscribeCashierEntries } from '../services/cashierService.js';
import { showToast } from '../utils/toast.js';
import {
  getCashierDate, getCashierRange, getCashierTransactionFields, groupCashierEntries, summarizeCashierEntries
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
          ${icon('receipt')} Print / Download PDF
        </button>
      </div>
      <div class="cashier-grid cashier-report-totals" aria-live="polite">
        ${renderTotal('cashBalance', 'Net cash', 'money', 'green')}
        ${renderTotal('cardPayments', 'Card payments', 'credit-card', 'blue')}
        ${renderTotal('chequePayments', 'Cheque payments', 'receipt', 'purple')}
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
      <div id="cashier-transactions" hidden></div>
    </section>`;
}

export function bindCashierReport(container, isAdmin) {
  const periodInput = container.querySelector('#cashier-period');
  const dateField = container.querySelector('#cashier-date-field');
  const dateInput = container.querySelector('#cashier-report-date');
  const download = container.querySelector('#cashier-download');
  const rangeLabel = container.querySelector('#cashier-report-range');
  const status = container.querySelector('#cashier-status');
  const history = container.querySelector('#cashier-transactions');
  const totalLabels = container.querySelectorAll('[data-cashier-total]');
  let today = getCashierDate();
  let range;
  let groups = [];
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
    groups = [];
    totals = undefined;
    history.replaceChildren();
    history.hidden = true;
    download.disabled = true;
    updateTotals('—');
    rangeLabel.textContent = range ? `${range.startDate}${range.endDate === range.startDate ? '' : ` to ${range.endDate}`} · Sri Lanka time` : '';
    status.textContent = range ? 'Loading transactions…' : 'Select a valid report date.';
    if (!range) return;

    unsubscribe = subscribeCashierEntries(range, items => {
      groups = groupCashierEntries(items);
      totals = summarizeCashierEntries(items);
      history.replaceChildren(...groups.map(group => renderTransactionGroup(group, isAdmin)));
      history.hidden = false;
      status.textContent = '';
      download.disabled = false;
      updateTotals();
    }, error => {
      console.error('Could not load cashier transactions:', error);
      history.hidden = true;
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
    openPrintCashierReport(groups, totals, range);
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

function renderTransactionGroup(group, isAdmin) {
  const section = document.createElement('section');
  section.className = 'cashier-transaction-group';
  const heading = document.createElement('h3');
  const totalCents = group.categories.reduce((sum, category) => sum + category.totalCents, 0);
  heading.textContent = `Total ${group.label.toLowerCase()} · ${formatCurrency(totalCents / 100)}`;
  section.append(heading);

  const categories = group.categories.filter(category => category.entries.length);
  if (!categories.length) {
    const empty = document.createElement('p');
    empty.textContent = `No ${group.label.toLowerCase()} for this period.`;
    section.append(empty);
  }

  for (const category of categories) {
    const canDelete = isAdmin && category.entries[0].type === 'payment';
    const wrapper = document.createElement('div');
    wrapper.className = 'cashier-report-table';
    wrapper.innerHTML = `
      <table>
        <caption></caption>
        <thead><tr>
          <th scope="col">Date and time</th><th scope="col">Method</th>
          <th scope="col">Customer</th><th scope="col">Room</th><th scope="col">Description</th>
          <th scope="col">Amount (LKR)</th>
          ${canDelete ? '<th scope="col">Action</th>' : ''}
        </tr></thead>
        <tbody></tbody>
      </table>`;
    wrapper.querySelector('caption').textContent = `${category.label} · ${formatCurrency(category.totalCents / 100)}`;
    const body = wrapper.querySelector('tbody');
    for (const entry of category.entries) {
      const row = body.insertRow();
      const [date, , method, customer, room, description] = getCashierTransactionFields(entry);
      const detail = entry.paymentKind === 'advance' ? 'Advance / Deposit' : description;
      for (const value of [date, method, customer, room, detail, formatCurrency(entry.amountCents / 100)]) {
        row.insertCell().textContent = value;
      }
      if (canDelete) row.insertCell().append(renderDeletePaymentButton(entry, customer));
    }
    section.append(wrapper);
  }
  return section;
}

function renderDeletePaymentButton(entry, customer) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-danger btn-sm';
  button.textContent = 'Delete';
  button.setAttribute('aria-label', `Delete payment for ${customer}`);
  button.addEventListener('click', async () => {
    const amount = formatCurrency(entry.amountCents / 100);
    if (!window.confirm(`Permanently delete the ${amount} payment for ${customer}?`)) return;
    button.disabled = true;
    try {
      await deleteCashierPayment(entry.id);
      showToast('Payment deleted.', 'success');
    } catch (error) {
      showToast(`Could not delete payment. ${error.message}`, 'error');
    } finally {
      button.disabled = false;
    }
  });
  return button;
}
