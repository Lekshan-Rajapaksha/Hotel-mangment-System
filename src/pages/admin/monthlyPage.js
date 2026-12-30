import { icon } from '../../components/icons.js';
import { loadMonthlyReport } from '../../services/monthlyReportService.js';
import { formatCurrency } from '../../utils/dateHelpers.js';
import { getCashierDate, getPaymentMethodLabel } from '../../utils/cashierReport.js';
import { formatReportMonth, getMonthlyEntryDetail, MONTHLY_REPORT_NOTE } from '../../utils/monthlyReport.js';

export function renderMonthlyPage(container) {
  const currentMonth = getCashierDate().slice(0, 7);
  container.innerHTML = `
    <header class="page-header"><h1 class="page-title">${icon('calendar')} Monthly</h1></header>
    <section class="cashier-content">
      <div class="card cashier-report-header">
        <div class="form-group">
          <label class="form-label" for="monthly-period">Report month</label>
          <input class="form-control" type="month" id="monthly-period" value="${currentMonth}" max="${currentMonth}" required>
        </div>
        <button class="btn btn-primary" type="button" id="monthly-pdf" disabled>${icon('download')} Download PDF</button>
      </div>
      <p role="status" id="monthly-status"></p>
      <div class="monthly-results"></div>
    </section>`;

  const picker = container.querySelector('#monthly-period');
  const download = container.querySelector('#monthly-pdf');
  const status = container.querySelector('#monthly-status');
  const results = container.querySelector('.monthly-results');
  let report;
  let request = 0;

  picker.addEventListener('change', refresh);
  download.addEventListener('click', async () => {
    const selectedReport = report;
    if (!selectedReport) return;
    download.disabled = true;
    try {
      const { createMonthlyPdf } = await import('../../components/monthlyPdf.js');
      (await createMonthlyPdf(selectedReport)).save(`blue-cove-monthly-${selectedReport.month}.pdf`);
    } catch (error) {
      console.error('Monthly PDF failed:', error);
      status.textContent = 'Could not download the PDF. Try again.';
    } finally {
      if (report === selectedReport) download.disabled = false;
    }
  });
  refresh();

  async function refresh() {
    const current = ++request;
    report = undefined;
    download.disabled = true;
    results.replaceChildren();
    if (!picker.checkValidity()) {
      status.textContent = 'Select a month up to the current month.';
      return;
    }
    status.textContent = 'Loading monthly transactions…';
    try {
      const data = await loadMonthlyReport(picker.value);
      if (!picker.isConnected || current !== request) return;
      report = data;
      renderReport(results, report);
      status.textContent = '';
      download.disabled = false;
    } catch (error) {
      if (!picker.isConnected || current !== request) return;
      console.error('Monthly report failed:', error);
      status.textContent = 'Could not load the monthly report. Check your connection and select the month again.';
    }
  }
}

function renderReport(container, report) {
  container.innerHTML = `
    <h2>${formatReportMonth(report.month)}</h2>
    <p>${MONTHLY_REPORT_NOTE}</p>
    <div class="cashier-grid">
      ${[['Total income', report.income], ['Total expenses', report.expenses], ['Net income', report.net]]
        .map(([label, value]) => `<div class="card"><div class="stat-card-title">${label}</div><div class="stat-card-value">${money(value)}</div></div>`).join('')}
    </div>
    <div class="card" id="monthly-methods"><h3>Payment methods</h3></div>
    ${report.groups.map(group => `<section class="card" data-flow="${group.label}"><h3>${group.label} by category</h3></section>`).join('')}`;

  container.querySelector('#monthly-methods').append(makeTable(['Method', 'Income', 'Expenses'],
    report.methods.map(method => [method.label, money(method.income), money(method.expenses)])));

  for (const group of report.groups) {
    const section = container.querySelector(`[data-flow="${group.label}"]`);
    section.append(makeTable(['Category', 'Transactions', 'Total'],
      group.categories.map(category => [category.label, category.entries.length, money(category.totalCents)])));
    for (const category of group.categories.filter(item => item.entries.length)) {
      const title = document.createElement('h4');
      title.textContent = category.label;
      section.append(title, makeTable(['Date', 'Details', 'Method', 'Amount'], category.entries.map(entry => [
        entry.date, getMonthlyEntryDetail(entry), getPaymentMethodLabel(entry.method), money(entry.amountCents)
      ])));
    }
  }
}

function money(cents) {
  return formatCurrency(cents / 100);
}

function makeTable(columns, rows) {
  const wrapper = document.createElement('div');
  wrapper.className = 'cashier-report-table';
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const column of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = column;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  wrapper.append(table);
  return wrapper;
}
