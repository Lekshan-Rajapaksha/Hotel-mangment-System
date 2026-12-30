import { addDoc, collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import { getBookingBalanceCents } from '../utils/billingHelpers.js';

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
      onEntries(snapshot.docs.filter(entry => !entry.metadata.hasPendingWrites)
        .map(entry => ({ ...entry.data(), id: entry.id })));
    },
    onError
  );
}

export function recordCashierPayment(booking, method, amount, kind = 'payment') {
  if (!booking?.id) throw new Error('Select a booking.');
  const amountCents = parsePaymentCents(amount);
  const bookingRef = doc(db, 'bookings', booking.id);
  const entry = doc(entries);
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(bookingRef);
    const current = snapshot.data();
    if (current?.status !== 'active') throw new Error('This booking is no longer active.');
    const update = linkBookingPayment(transaction, bookingRef, current, method, amountCents, kind, entry);
    transaction.update(bookingRef, update);
    return { ...current, ...update };
  });
}

export function linkBookingPayment(write, bookingRef, booking, method, amountCents, kind, entry = doc(entries)) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to record a payment.');
  if (!['cash', 'card', 'cheque'].includes(method)) throw new Error('Select Cash, Card or Cheque.');
  if (!['advance', 'payment'].includes(kind)) throw new Error('Select a payment type.');

  const due = getBookingBalanceCents(booking);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > due) {
    throw new Error('Enter an amount greater than zero and within the current booking balance.');
  }
  write.set(entry, {
    type: 'payment', paymentKind: kind, method, amountCents,
    bookingId: bookingRef.id, guestName: booking.guestName, roomNumber: booking.roomNumber,
    createdBy: user.uid, createdAt: serverTimestamp()
  });
  return {
    cashierPaidCents: (booking.cashierPaidCents || 0) + amountCents,
    lastCashierPaymentId: entry.id,
    remaining: (due - amountCents) / 100
  };
}

export function recordCashierExpense(description, amount) {
  const trimmed = description.trim();
  if (!trimmed || trimmed.length > 300) {
    throw new Error('Enter a description of up to 300 characters.');
  }

  return addCashierEntry({ type: 'expense', method: 'cash', description: trimmed }, amount);
}

export function deleteCashierPayment(id) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to delete a payment.');
  const entryRef = doc(entries, id);
  return runTransaction(db, async transaction => {
    const profile = await transaction.get(doc(db, 'users', user.uid));
    if (profile.data()?.role !== 'admin') throw new Error('Only admins can delete Cashier payments.');
    const snapshot = await transaction.get(entryRef);
    if (!snapshot.exists()) return;
    const entry = snapshot.data();
    if (entry.type !== 'payment') throw new Error('Select a Cashier payment.');

    if (entry.sourceCollection === 'laundryOrders') {
      const orderRef = doc(db, 'laundryOrders', entry.sourceId);
      const order = await transaction.get(orderRef);
      if (order.exists()) {
        transaction.update(orderRef, {
          paymentStatus: 'unpaid',
          paymentMethod: null,
          cashierAmountCents: 0,
          paidAt: null,
          updatedAt: serverTimestamp()
        });
      }
    } else if (entry.paymentKind) {
      const bookingRef = doc(db, 'bookings', entry.bookingId);
      const booking = (await transaction.get(bookingRef)).data();
      if (booking) {
        const cashierPaidCents = booking.cashierPaidCents - entry.amountCents;
        if (!Number.isSafeInteger(cashierPaidCents) || cashierPaidCents < 0) {
          throw new Error('The payment does not match the current booking balance.');
        }
        transaction.update(bookingRef, {
          cashierPaidCents,
          lastRemovedCashierPaymentId: id,
          remaining: getBookingBalanceCents({ ...booking, cashierPaidCents }) / 100
        });
      }
    }
    transaction.delete(entryRef);
  });
}

export function parsePaymentCents(amount) {
  const value = amount.trim();
  const [whole, fraction = ''] = value.split('.');
  const amountCents = Number(whole + fraction.padEnd(2, '0'));
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) ||
      !Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error('Enter a positive amount with up to two decimal places.');
  }

  return amountCents;
}

function addCashierEntry(entry, amount) {
  const amountCents = parsePaymentCents(amount);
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
