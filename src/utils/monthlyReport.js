import { getCashierDate, getCashierRange, getPaymentMethodLabel, groupCashierEntries } from './cashierReport.js';

export const MONTHLY_REPORT_NOTE = 'Based on recorded receipts and payments. Room income includes payments recorded in Cashier. Unspecified means the payment method was not recorded.';

export function getMonthlyRange(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  return getCashierRange('monthly', month + '-01');
}

function recordDate(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  return Number.isFinite(date.getTime()) ? getCashierDate(date) : null;
}

export function buildMonthlyReport(month, ledger, sources) {
  const entries = ledger.map(entry => ({ ...entry, date: recordDate(entry.createdAt) }));
  const linked = new Set(ledger.map(({ sourceCollection, sourceId }) => `${sourceCollection}/${sourceId}`));
  const legacySources = [
    {
      name: 'laundryOrders', records: sources.laundry.filter(row => row.paymentStatus === 'paid'),
      type: 'payment', amount: row => row.price, date: row => recordDate(row.paidAt) || recordDate(row.date)
    },
    {
      name: 'employeeSalaryPayments', records: sources.salaries,
      type: 'expense', amount: row => row.totalPaid ?? row.amount, date: row => recordDate(row.date),
      description: row => [sources.employees.get(row.employeeId) ?? row.employeeName ?? 'Employee', row.note || row.description].filter(Boolean).join(' · ')
    },
    {
      name: 'utilityBills', records: sources.utilities,
      type: 'expense', amount: row => row.amount, date: row => recordDate(row.date),
      description: row => [row.type, row.description].filter(Boolean).join(' · ')
    },
    {
      name: 'commissions', records: sources.commissions.filter(row => row.status === 'paid'),
      type: 'expense', amount: row => row.amount, date: row => recordDate(row.paidAt) || recordDate(row.date),
      description: row => row.details
    }
  ];

  for (const source of legacySources) {
    for (const row of source.records) {
      if (row.cashierAmountCents > 0 || linked.has(`${source.name}/${row.id}`)) continue;
      const date = source.date(row) || recordDate(row.createdAt);
      const amountCents = Math.round(Number(source.amount(row)) * 100);
      if (date?.slice(0, 7) !== month || !Number.isSafeInteger(amountCents) || amountCents <= 0) continue;
      entries.push({
        date, amountCents, type: source.type, sourceCollection: source.name,
        method: row.paymentMethod || row.method, guestName: row.guestName,
        roomNumber: row.roomNumber, description: source.description?.(row) || row.items
      });
    }
  }

  entries.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const methods = ['Cash', 'Card', 'Cheque', 'Unspecified'].map(label => {
    const matching = entries.filter(entry => getPaymentMethodLabel(entry.method) === label);
    return {
      label,
      income: total(matching.filter(entry => entry.type === 'payment')),
      expenses: total(matching.filter(entry => entry.type === 'expense'))
    };
  });
  const groups = groupCashierEntries(entries).map(group => ({
    ...group, totalCents: group.categories.reduce((sum, category) => sum + category.totalCents, 0)
  }));
  const [income, expenses] = groups.map(group => group.totalCents);
  return { month, groups, methods, income, expenses, net: income - expenses };
}

function total(entries) {
  return entries.reduce((sum, entry) => sum + entry.amountCents, 0);
}

export function getMonthlyEntryDetail(entry) {
  return [
    entry.paymentKind === 'advance' ? 'Advance / Deposit' : '',
    entry.guestName, entry.roomNumber ? `Room ${entry.roomNumber}` : '', entry.description
  ].filter(Boolean).join(' · ') || '—';
}

export function formatReportMonth(month) {
  return new Intl.DateTimeFormat('en-LK', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(month + '-01T00:00:00Z'));
}
