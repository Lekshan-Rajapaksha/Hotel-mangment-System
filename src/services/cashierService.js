import { addDoc, collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase.js';

const entries = collection(db, 'cashierEntries');

export function subscribeCashierEntries({ start, end }, onEntries, onError) {
  let confirmed = false;
  return onSnapshot(
    query(
      entries,
      where('createdAt', '>=', start),
      where('createdAt', '<', end),
      orderBy('createdAt', 'desc')
    ),
    { includeMetadataChanges: true },
    snapshot => {
      if (!snapshot.metadata.fromCache) confirmed = true;
      if (!confirmed) return;
      onEntries(snapshot.docs.filter(entry => !entry.metadata.hasPendingWrites).map(entry => entry.data()));
    },
    onError
  );
}

export function recordCashierPayment(booking, method, amount) {
  if (!booking || !['cash', 'card'].includes(method)) {
    throw new Error('Select a customer and payment method.');
  }

  return addCashierEntry({
    type: 'payment',
    method,
    bookingId: booking.id,
    guestName: booking.guestName,
    roomNumber: booking.roomNumber
  }, amount);
}

export function recordCashierExpense(description, amount) {
  const trimmed = description.trim();
  if (!trimmed || trimmed.length > 300) {
    throw new Error('Enter a description of up to 300 characters.');
  }

  return addCashierEntry({ type: 'expense', method: 'cash', description: trimmed }, amount);
}

function addCashierEntry(entry, amount) {
  const value = amount.trim();
  const [whole, fraction = ''] = value.split('.');
  const amountCents = Number(whole + fraction.padEnd(2, '0'));
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) ||
      !Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error('Enter a positive amount with up to two decimal places.');
  }

  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to record a cashier transaction.');

  return addDoc(entries, {
    ...entry,
    amountCents,
    createdBy: user.uid,
    createdAt: serverTimestamp()
  });
}

// Source records and their cash expenses share the same Firestore commit.
export async function recordCashierLinkedExpense(collectionName, data, amountField, description) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to record a payment.');

  const amountCents = Math.round(data[amountField] * 100);
  if (!Number.isSafeInteger(amountCents) || data[amountField] < 0 ||
      (amountCents === 0 && (collectionName !== 'utilityBills' || data[amountField] !== 0))) {
    throw new Error('Enter a valid payment amount.');
  }

  const source = doc(collection(db, collectionName));
  const batch = writeBatch(db);
  batch.set(source, {
    ...data,
    [amountField]: amountCents / 100,
    cashierAmountCents: amountCents,
    createdAt: serverTimestamp()
  });
  if (amountCents > 0) {
    batch.set(doc(entries, linkedExpenseId(source)), {
      type: 'expense',
      method: 'cash',
      amountCents,
      description: description.slice(0, 300),
      sourceCollection: collectionName,
      sourceId: source.id,
      createdBy: user.uid,
      createdAt: serverTimestamp()
    });
  }

  await batch.commit();
  return source.id;
}

export function deleteCashierLinkedExpense(collectionName, sourceId) {
  const source = doc(db, collectionName, sourceId);
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(source);
    if (!snapshot.exists()) return;
    if (snapshot.data().cashierAmountCents > 0) {
      transaction.delete(doc(entries, linkedExpenseId(source)));
    }
    transaction.delete(source);
  });
}

export function linkedExpenseId(source) {
  return `${source.parent.id}_${source.id}`;
}
