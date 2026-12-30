const HOTEL_TIME_ZONE = 'Asia/Colombo';
const HOTEL_OFFSET = '+05:30';
const DAY_MS = 24 * 60 * 60 * 1000;

const hotelDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: HOTEL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const transactionTime = new Intl.DateTimeFormat('en-LK', {
  timeZone: HOTEL_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short'
});

export function getCashierDate(now = new Date()) {
  const parts = Object.fromEntries(hotelDate.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getCashierRange(period, date) {
  const day = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;

  const startDay = new Date(day);
  const endDay = new Date(day);
  if (period === 'weekly') {
    startDay.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
    endDay.setTime(startDay.getTime() + 7 * DAY_MS);
  } else if (period === 'monthly') {
    startDay.setUTCDate(1);
    endDay.setUTCMonth(day.getUTCMonth() + 1, 1);
  } else {
    endDay.setTime(day.getTime() + DAY_MS);
  }

  const startDate = startDay.toISOString().slice(0, 10);
  const endDate = new Date(endDay.getTime() - DAY_MS).toISOString().slice(0, 10);
  return {
    start: new Date(`${startDate}T00:00:00${HOTEL_OFFSET}`),
    end: new Date(`${endDay.toISOString().slice(0, 10)}T00:00:00${HOTEL_OFFSET}`),
    startDate,
    endDate
  };
}

export function summarizeCashierEntries(entries) {
  const totals = { cashPayments: 0, cardPayments: 0, chequePayments: 0, expenses: 0 };
  for (const entry of entries) {
    if (entry.type === 'expense') totals.expenses += entry.amountCents;
    else if (entry.method === 'cash') totals.cashPayments += entry.amountCents;
    else if (entry.method === 'card') totals.cardPayments += entry.amountCents;
    else if (entry.method === 'cheque') totals.chequePayments += entry.amountCents;
  }
  return { ...totals, cashBalance: totals.cashPayments - totals.expenses };
}

export function getCashierTransactionFields(entry) {
  const expenseTypes = { employeeSalaryPayments: 'Employee payment', utilityBills: 'Utility payment' };
  return [
    transactionTime.format(entry.createdAt.toDate()),
    entry.type === 'expense' ? (expenseTypes[entry.sourceCollection] ?? 'Bill payment') : 'Customer payment',
    getPaymentMethodLabel(entry.method),
    entry.guestName ?? '',
    entry.roomNumber ?? '',
    entry.description ?? ''
  ];
}

export function groupCashierEntries(entries) {
  const room = { label: 'Room income', entries: [], totalCents: 0 };
  const laundry = { label: 'Laundry income', entries: [], totalCents: 0 };
  const employee = { label: 'Employee payments', entries: [], totalCents: 0 };
  const utility = { label: 'Utility payments', entries: [], totalCents: 0 };
  const commission = { label: 'Commissions', entries: [], totalCents: 0 };
  const other = { label: 'Other cash expenses', entries: [], totalCents: 0 };

  for (const entry of entries) {
    let category = room;
    if (entry.type === 'expense') {
      if (entry.sourceCollection === 'employeeSalaryPayments') category = employee;
      else if (entry.sourceCollection === 'utilityBills') category = utility;
      else if (entry.sourceCollection === 'commissions') category = commission;
      else category = other;
    } else if (entry.sourceCollection === 'laundryOrders') {
      category = laundry;
    }
    category.entries.push(entry);
    category.totalCents += entry.amountCents;
  }

  return [
    { label: 'Income', categories: [room, laundry] },
    { label: 'Expenses', categories: [employee, utility, commission, other] }
  ];
}

export function getPaymentMethodLabel(method) {
  return { cash: 'Cash', card: 'Card', cheque: 'Cheque' }[method] || 'Unspecified';
}
