import { collection, getDocsFromServer, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import { getUserRole } from './userService.js';
import { buildMonthlyReport, getMonthlyRange } from '../utils/monthlyReport.js';

export async function loadMonthlyReport(month) {
  const range = getMonthlyRange(month);
  if (!range) throw new Error('Select a valid month.');
  const user = auth.currentUser;
  if (!user || await getUserRole(user.uid) !== 'admin') throw new Error('Admin access is required.');

  const ledgerQuery = query(collection(db, 'cashierEntries'),
    where('createdAt', '>=', range.start), where('createdAt', '<', range.end));
  // Read legacy source records without a date query because old entries use mixed date formats.
  const [ledger, laundry, salaries, utilities, commissions, employeeRecords] = await Promise.all([
    read(ledgerQuery),
    ...['laundryOrders', 'employeeSalaryPayments', 'utilityBills', 'commissions', 'employees']
      .map(name => read(collection(db, name)))
  ]);
  const employees = new Map(employeeRecords.map(employee => [employee.id, employee.name]));
  return buildMonthlyReport(month, ledger, { laundry, salaries, utilities, commissions, employees });
}

async function read(ref) {
  const snapshot = await getDocsFromServer(ref);
  return snapshot.docs.map(row => ({ ...row.data(), id: row.id }));
}
