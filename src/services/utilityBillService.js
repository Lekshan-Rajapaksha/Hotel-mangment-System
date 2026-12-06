import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { db } from '../firebase.js';

import { deleteCashierLinkedExpense, recordCashierLinkedExpense } from './cashierService.js';

const COLLECTION_NAME = 'utilityBills';

export async function addUtilityBill(billData) {
  const detail = billData.description ? ` · ${billData.description}` : '';
  return recordCashierLinkedExpense(
    COLLECTION_NAME, billData, 'amount', `Utility bill · ${billData.type}${detail}`
  );
}

export function subscribeUtilityBills(callback) {
  const q = query(collection(db, COLLECTION_NAME), orderBy('createdAt', 'desc'));
  
  return onSnapshot(q, (snapshot) => {
    const bills = [];
    snapshot.forEach((doc) => {
      bills.push({ id: doc.id, ...doc.data() });
    });
    callback(bills);
  }, (error) => {
    console.error('Error listening to utility bills: ', error);
  });
}

export async function deleteUtilityBill(billId) {
  return deleteCashierLinkedExpense(COLLECTION_NAME, billId);
}
