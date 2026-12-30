// src/services/laundryService.js — Firestore operations for Laundry service & income
import {
  collection, doc, runTransaction, writeBatch,
  getDocs, onSnapshot, query, orderBy, serverTimestamp
} from 'firebase/firestore';
import { db, auth } from '../firebase.js';

import { deleteCashierLinkedExpense, linkedExpenseId } from './cashierService.js';

const COLLECTION_NAME = 'laundryOrders';

/**
 * Add a new laundry order / transaction
 * @param {Object} data - { customerType, guestName, roomNumber, price, date, bookingId, bookingNumber, items, paymentStatus, status, notes }
 */
export async function addLaundryOrder(data) {
  try {
    const user = auth.currentUser;
    const isPaid = data.paymentStatus !== 'unpaid'; // default paid if not specified
    const orderDate = data.date || new Date().toISOString().split('T')[0];

    const payload = {
      customerType: data.customerType || 'existing', // 'existing' | 'new'
      guestName: (data.guestName || '').trim(),
      roomNumber: data.roomNumber !== undefined && data.roomNumber !== null ? String(data.roomNumber).trim() : '',
      price: Number(data.price || 0),
      date: orderDate,
      bookingId: data.bookingId || '',
      bookingNumber: data.bookingNumber || '',
      items: (data.items || '').trim(),
      paymentStatus: isPaid ? 'paid' : 'unpaid',
      status: data.status || 'completed', // 'pending' | 'in_progress' | 'completed' | 'delivered'
      paymentMethod: data.paymentMethod || null,
      notes: (data.notes || '').trim(),
      createdAt: serverTimestamp(),
      createdBy: user?.uid || 'unknown',
      createdByName: user?.email?.split('@')[0] || 'Staff',
      paidAt: isPaid ? serverTimestamp() : null
    };

    const docRef = doc(collection(db, COLLECTION_NAME));
    const batch = writeBatch(db);
    const payment = preparePayment(payload);
    batch.set(docRef, payment);
    syncCashierPayment(batch, docRef, payment, false);
    await batch.commit();
    return docRef.id;
  } catch (error) {
    console.error('Error adding laundry order:', error);
    throw error;
  }
}

/**
 * Update an existing laundry order
 */
export function updateLaundryOrder(id, data) {
  const orderRef = doc(db, COLLECTION_NAME, id);
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(orderRef);
    if (!snapshot.exists()) throw new Error('Laundry order no longer exists.');

    const previous = snapshot.data();
    const changes = { ...data, updatedAt: serverTimestamp() };
    if (!('paymentStatus' in data) && !('price' in data) && !('paymentMethod' in data)) {
      transaction.update(orderRef, changes);
      return;
    }

    const wasLinked = previous.cashierAmountCents > 0;
    const payment = preparePayment({ ...previous, ...changes }, wasLinked ? previous.paidAt : null);
    transaction.set(orderRef, payment);
    syncCashierPayment(transaction, orderRef, payment, wasLinked);
  });
}

export function deleteLaundryOrder(id) {
  return deleteCashierLinkedExpense(COLLECTION_NAME, id);
}

function preparePayment(order, previousPaidAt = null) {
  const paid = order.paymentStatus === 'paid';
  const amountCents = Math.round(order.price * 100);
  if (order.price < 0 || !Number.isSafeInteger(amountCents)) {
    throw new Error('Enter a valid laundry price.');
  }
  if (paid && !['cash', 'card', 'cheque'].includes(order.paymentMethod)) {
    throw new Error('Select Cash, Card or Cheque for this laundry payment.');
  }

  return {
    ...order,
    price: amountCents / 100,
    paymentMethod: paid ? order.paymentMethod : null,
    cashierAmountCents: paid ? amountCents : 0,
    paidAt: paid ? previousPaidAt ?? serverTimestamp() : null
  };
}

function syncCashierPayment(write, orderRef, order, wasLinked) {
  const entry = doc(db, 'cashierEntries', linkedExpenseId(orderRef));
  if (order.cashierAmountCents > 0) {
    write.set(entry, {
      type: 'payment',
      method: order.paymentMethod,
      amountCents: order.cashierAmountCents,
      guestName: order.guestName,
      roomNumber: order.roomNumber,
      sourceCollection: COLLECTION_NAME,
      sourceId: orderRef.id,
      createdBy: auth.currentUser.uid,
      createdAt: order.paidAt
    });
  } else if (wasLinked) {
    write.delete(entry);
  }
}

/**
 * Subscribe to laundry orders in real-time
 */
export function subscribeLaundryOrders(callback, onError) {
  const q = query(collection(db, COLLECTION_NAME));

  return onSnapshot(q, (snapshot) => {
    const orders = [];
    snapshot.forEach((d) => {
      orders.push({ id: d.id, ...d.data() });
    });
    // In-memory sort by date descending (and createdAt as fallback)
    orders.sort((a, b) => {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      const aTs = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
      const bTs = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
      return bTs - aTs;
    });
    callback(orders);
  }, (error) => {
    console.error('Error listening to laundry orders:', error);
    if (onError) onError(error);
  });
}

/**
 * One-off fetch of all laundry orders
 */
export async function getAllLaundryOrders() {
  try {
    const q = query(collection(db, COLLECTION_NAME));
    const snapshot = await getDocs(q);
    const orders = [];
    snapshot.forEach(d => {
      orders.push({ id: d.id, ...d.data() });
    });
    orders.sort((a, b) => {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return 0;
    });
    return orders;
  } catch (error) {
    console.error('Error fetching laundry orders:', error);
    return [];
  }
}
