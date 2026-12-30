import { jsPDF } from 'jspdf';
import { getPaymentMethodLabel } from '../utils/cashierReport.js';
import { formatReportMonth, getMonthlyEntryDetail, MONTHLY_REPORT_NOTE } from '../utils/monthlyReport.js';

const amount = new Intl.NumberFormat('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = cents => amount.format(cents / 100);

export function createMonthlyPdf(report) {
  const pdf = new jsPDF({ format: 'a4', unit: 'mm' });
  const left = 15;
  const right = 195;
  const bottom = 275;
  const month = formatReportMonth(report.month);
  let y;
  pdf.setProperties({ title: `Blue Cove Monthly Report - ${month}` });
  startPage();

  heading('Summary');
  row(['Total income', money(report.income)], [128, 52]);
  row(['Total expenses', money(report.expenses)], [128, 52]);
  row(['Net income', money(report.net)], [128, 52]);
  table('Payment methods', ['Method', 'Income (LKR)', 'Expenses (LKR)'], [88, 46, 46],
    report.methods.map(method => [method.label, money(method.income), money(method.expenses)]));

  for (const group of report.groups) {
    table(`${group.label} by category`, ['Category', 'Transactions', 'Total (LKR)'], [96, 40, 44],
      group.categories.map(category => [category.label, category.entries.length, money(category.totalCents)]));
  }
  for (const group of report.groups) {
    for (const category of group.categories.filter(item => item.entries.length)) {
      table(`${group.label} / ${category.label}`, ['Date', 'Details', 'Method', 'Amount (LKR)'], [29, 84, 29, 38],
        category.entries.map(entry => [entry.date, getMonthlyEntryDetail(entry), getPaymentMethodLabel(entry.method), money(entry.amountCents)]));
    }
  }

  const pages = pdf.getNumberOfPages();
  for (let index = 1; index <= pages; index++) {
    pdf.setPage(index);
    pdf.setFont('helvetica', 'normal').setFontSize(8).setTextColor('#526071');
    pdf.text(`Page ${index} of ${pages}`, right, 286, { align: 'right' });
  }
  return pdf;

  function startPage(continued = false) {
    if (continued) pdf.addPage();
    pdf.setTextColor('#0f2942').setFont('helvetica', 'bold').setFontSize(18);
    pdf.text('Blue Cove Hiriketiya', left, 19);
    pdf.setFont('helvetica', 'normal').setFontSize(11);
    pdf.text(`Monthly financial report | ${month} | LKR`, left, 27);
    y = 36;
    if (!continued) {
      pdf.setFontSize(9);
      const lines = pdf.splitTextToSize(MONTHLY_REPORT_NOTE, right - left);
      pdf.text(lines, left, y, { lineHeightFactor: 1.25 });
      y += lines.length * 4 + 2;
    }
  }

  function heading(label) {
    pdf.setFont('helvetica', 'bold').setFontSize(11).setTextColor('#0f2942');
    pdf.text(label, left, y + 4);
    y += 8;
  }

  function table(title, columns, widths, rows) {
    y += 5;
    if (y + 25 > bottom) startPage(true);
    heading(title);
    row(columns, widths, true);
    for (const values of rows) {
      pdf.setFont('helvetica', 'normal').setFontSize(9);
      const wrapped = values.map((value, index) => pdf.splitTextToSize(String(value ?? ''), widths[index] - 5));
      const lineCount = Math.max(...wrapped.map(lines => lines.length));
      if (y + Math.min(lineCount, 4) * 4 + 3 > bottom) continuation();
      let line = 0;
      while (line < lineCount) {
        const capacity = Math.floor((bottom - y - 3) / 4);
        if (capacity < 1) {
          continuation();
          continue;
        }
        const take = Math.min(capacity, lineCount - line);
        row(wrapped.map(lines => lines.slice(line, line + take)), widths);
        line += take;
      }
    }

    function continuation() {
      startPage(true);
      heading(`${title} (continued)`);
      row(columns, widths, true);
    }
  }

  function row(values, widths, header = false) {
    pdf.setFont('helvetica', header ? 'bold' : 'normal').setFontSize(9).setTextColor('#172a3a');
    const lines = values.map((value, index) => Array.isArray(value) ? value :
      pdf.splitTextToSize(String(value), widths[index] - 5));
    const height = Math.max(...lines.map(cell => cell.length)) * 4 + 3;
    if (header) pdf.setFillColor('#e9f1f7').rect(left, y, right - left, height, 'F');
    let x = left;
    lines.forEach((cell, index) => {
      const isLast = index === widths.length - 1;
      cell.forEach((line, lineIndex) => {
        pdf.text(line, isLast ? x + widths[index] - 2 : x + 2, y + 4 + lineIndex * 4, { align: isLast ? 'right' : 'left' });
      });
      x += widths[index];
    });
    y += height;
    pdf.setDrawColor('#d7e0e8').setLineWidth(0.2).line(left, y, right, y);
  }
}
