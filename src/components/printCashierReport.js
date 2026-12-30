import html2pdf from 'html2pdf.js';
import logoImg from '../assets/Blue cove hiriketiya (1).png';
import { getCashierTransactionFields } from '../utils/cashierReport.js';
import { formatCurrency } from '../utils/dateHelpers.js';
import { showToast } from '../utils/toast.js';

const PAPER_WIDTH = 80;
const MAX_PAGE_HEIGHT = 200;

export function openPrintCashierReport(groups, totals, range) {
  document.getElementById('print-bill-overlay')?.remove();
  document.getElementById('dynamic-page-print-style')?.remove();

  const dateRange = range.startDate === range.endDate ? range.startDate : `${range.startDate} to ${range.endDate}`;
  const filename = `cashier-${dateRange.replaceAll(' ', '-')}.pdf`;
  document.body.insertAdjacentHTML('beforeend', `
    <div id="print-bill-overlay" class="modal-overlay mode-thermal cashier-print-overlay">
      <div class="modal print-bill-modal" role="dialog" aria-modal="true" aria-labelledby="cashier-print-title">
        <div class="modal-header no-print print-modal-toolbar">
          <h2 class="modal-title" id="cashier-print-title">Cashier Report · 80mm Thermal</h2>
          <div class="flex gap-2 items-center">
            <button class="btn btn-outline btn-sm" id="cashier-pdf-save" type="button">Download PDF</button>
            <button class="btn btn-primary btn-sm" id="cashier-print" type="button">Print</button>
            <button class="modal-close" id="cashier-print-close" type="button" aria-label="Close report">✕</button>
          </div>
        </div>
        <div class="modal-body print-modal-scroll">
          <div class="print-preview-stage">${renderReceipt(groups, totals, dateRange)}</div>
        </div>
      </div>
    </div>`);

  const overlay = document.getElementById('print-bill-overlay');
  const receipt = overlay.querySelector('#thermal-receipt-view');
  const save = overlay.querySelector('#cashier-pdf-save');
  const style = document.createElement('style');
  style.id = 'dynamic-page-print-style';
  document.head.append(style);

  const receiptHeightMm = () => Math.ceil(receipt.getBoundingClientRect().height * 25.4 / 96);
  const pageHeight = () => Math.min(MAX_PAGE_HEIGHT, Math.max(80, receiptHeightMm() + 8));
  const updatePageSize = () => {
    style.textContent = `@page { size: ${PAPER_WIDTH}mm ${pageHeight()}mm; margin: 3mm 0; }`;
  };
  updatePageSize();

  overlay.querySelector('#cashier-print').addEventListener('click', async () => {
    await readyToPrint(receipt);
    if (!overlay.isConnected) return;
    updatePageSize();
    window.print();
  });

  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      await readyToPrint(receipt);
      if (!overlay.isConnected) return;
      await html2pdf().set({
        filename,
        margin: [3, 4, 3, 4],
        pagebreak: { mode: ['css'], avoid: '.cashier-receipt-entry' },
        image: { type: 'png' },
        html2canvas: { scale: 1.5, backgroundColor: '#fff', logging: false },
        jsPDF: { unit: 'mm', format: [PAPER_WIDTH, pageHeight()], orientation: 'portrait' }
      }).from(receipt).save();
    } catch (error) {
      console.error('Cashier PDF generation failed:', error);
      showToast('Could not generate the Cashier PDF.', 'error');
    } finally {
      save.disabled = false;
    }
  });

  function close() {
    overlay.remove();
    style.remove();
  }

  overlay.querySelector('#cashier-print-close').addEventListener('click', close);
  overlay.addEventListener('click', event => {
    if (event.target === overlay) close();
  });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
  save.focus();
}

async function readyToPrint(receipt) {
  await Promise.all([document.fonts.ready, receipt.querySelector('img').decode().catch(() => {})]);
}

function renderReceipt(groups, totals, dateRange) {
  return `
    <div class="thermal-receipt cashier-thermal-receipt" id="thermal-receipt-view">
      <div class="thermal-header">
        <img src="${logoImg}" alt="Blue Cove Hiriketiya" class="thermal-logo" />
        <div class="thermal-hotel-title">BLUE COVE HIRIKETIYA</div>
        <div class="thermal-hotel-sub">Hiriketiya Beach Road, Dikwella</div>
        <div class="thermal-hotel-contact">Tel: +94 77 440 3905 / (041) 224 7368</div>
      </div>
      <div class="thermal-divider-dashed"></div>
      <div class="thermal-doc-title">CASHIER REPORT</div>
      <div class="thermal-header">${escapeHtml(dateRange)}<br>Sri Lanka time</div>
      <div class="thermal-divider-dashed"></div>
      <div class="cashier-receipt-entry">
        ${renderAmount('Cash income', totals.cashPayments)}
        ${renderAmount('Card income', totals.cardPayments)}
        ${renderAmount('Cheque income', totals.chequePayments)}
        ${renderAmount('Total income', totals.cashPayments + totals.cardPayments + totals.chequePayments)}
        ${renderAmount('Cash expenses', totals.expenses)}
      </div>
      ${groups.map(group => `
        <div class="thermal-divider-dashed"></div>
        <h3 class="cashier-receipt-heading">${group.label}</h3>
        ${group.categories.some(category => category.entries.length)
          ? group.categories.filter(category => category.entries.length).map(renderCategory).join('')
          : '<p>No transactions</p>'}
      `).join('')}
      <div class="cashier-receipt-entry">
        <div class="thermal-divider-double"></div>
        ${renderAmount('Cash income', totals.cashPayments)}
        ${renderAmount('Less cash expenses', totals.expenses)}
        ${renderAmount('Net cash', totals.cashBalance)}
      </div>
    </div>`;
}

function renderCategory(category) {
  return `
    <div class="cashier-receipt-heading">
      ${renderAmount(category.label, category.totalCents)}
    </div>
    ${category.entries.map(entry => {
      const [date, , method, customer, room, description] = getCashierTransactionFields(entry);
      const guest = room ? `${customer} · Room ${room}` : customer;
      const detail = entry.type === 'expense' ? description : entry.paymentKind === 'advance' ? `Advance · ${guest}` : guest;
      return `
        <div class="cashier-receipt-entry cashier-receipt-transaction">
          <div>${escapeHtml(date)} · ${method}</div>
          ${renderAmount(detail, entry.amountCents)}
        </div>`;
    }).join('')}`;
}

function renderAmount(label, cents) {
  return `<div class="cashier-receipt-row"><span>${escapeHtml(label)}</span><strong>${formatCurrency(cents / 100)}</strong></div>`;
}

function escapeHtml(value) {
  const element = document.createElement('span');
  element.textContent = value;
  return element.innerHTML;
}
