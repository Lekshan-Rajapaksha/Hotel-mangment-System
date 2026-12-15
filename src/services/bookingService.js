// src/services/bookingService.js — Firestore operations for bookings
import {
  collection, writeBatch, updateDoc, doc,
  getDocs, getDocsFromServer, onSnapshot, query, where, orderBy,
  Timestamp, serverTimestamp, runTransaction
} from 'firebase/firestore';
import { db, auth } from '../firebase.js';

import { linkBookingPayment } from './cashierService.js';
import { getBookingBalanceCents } from '../utils/billingHelpers.js';

const COLLECTION = 'bookings';

/** Format a numeric booking number to 2-digit padded string (01, 02, ... 10, ...) */
export function formatBookingNumber(num) {
  const n = parseInt(num, 10);
  if (isNaN(n) || n <= 0) return '01';
  return String(n).padStart(2, '0');
}

/** Get the next sequential booking number starting from 01 */
export async function getNextBookingNumber() {
  try {
    const q = query(collection(db, COLLECTION));
    const snap = await getDocs(q);
    let maxNo = 0;
    snap.forEach(d => {
      const bData = d.data();
      if (bData.bookingNumber !== undefined && bData.bookingNumber !== null) {
        const val = parseInt(bData.bookingNumber, 10);
        if (!isNaN(val) && val > maxNo) {
          maxNo = val;
        }
      }
    });
    return formatBookingNumber(maxNo + 1);
  } catch (err) {
    console.error('Failed to get next booking number:', err);
    return '01';
  }
}

/** Create a new booking with automatic sequential bookingNumber starting from 01 */
export async function createBooking(data, paymentMethod) {
  const [ref] = await createBookings([data], paymentMethod);
  return ref;
}

export async function createBookings(bookings, paymentMethod) {
  const user = auth.currentUser;
  const batch = writeBatch(db);
  const firstNumber = bookings.some(booking => !booking.bookingNumber) ? Number(await getNextBookingNumber()) : 0;
  const refs = bookings.map((data, index) => {
    const ref = doc(collection(db, COLLECTION));
    const payload = {
      ...data,
      bookingNumber: formatBookingNumber(data.bookingNumber || firstNumber + index),
      checkIn: Timestamp.fromDate(new Date(data.checkIn)),
      checkOut: Timestamp.fromDate(new Date(data.checkOut)),
      createdAt: serverTimestamp(),
      createdBy: user?.uid || 'unknown',
      status: 'active'
    };
    if (paymentMethod && payload.advancePaid > 0) {
      const amountCents = Math.round(payload.advancePaid * 100);
      payload.advancePaid = 0;
      Object.assign(payload, linkBookingPayment(batch, ref, payload, paymentMethod, amountCents, 'advance'));
    }
    batch.set(ref, payload);
    return ref;
  });
  await batch.commit();
  return refs;
}

/** Update an existing booking */
export async function updateBooking(id, data) {
  const payload = { ...data };
  if (data.bookingNumber !== undefined) {
    payload.bookingNumber = formatBookingNumber(data.bookingNumber);
  }
  if (data.checkIn) payload.checkIn = Timestamp.fromDate(new Date(data.checkIn));
  if (data.checkOut) payload.checkOut = Timestamp.fromDate(new Date(data.checkOut));
  payload.updatedAt = serverTimestamp();
  const ref = doc(db, COLLECTION, id);
  if (!['fullPrice', 'discountAmount', 'advancePaid'].some(field => field in payload)) {
    return updateDoc(ref, payload);
  }
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('Booking no longer exists.');
    const remaining = getBookingBalanceCents({ ...snapshot.data(), ...payload }) / 100;
    transaction.update(ref, { ...payload, remaining });
  });
}

/** Soft-delete: mark as cancelled */
export async function cancelBooking(id) {
  return updateDoc(doc(db, COLLECTION, id), {
    status: 'cancelled',
    cancelledAt: serverTimestamp()
  });
}

/** Delete a booking and its Cashier payments together. */
export async function deleteBooking(id) {
  const bookingRef = doc(db, COLLECTION, id);
  const paymentsQuery = query(collection(db, 'cashierEntries'),
    where('bookingId', '==', id), where('type', '==', 'payment'));
  return runTransaction(db, async transaction => {
    // Payment writes also update this booking, so a concurrent payment makes this transaction retry.
    const booking = await transaction.get(bookingRef);
    const payments = await getDocsFromServer(paymentsQuery);
    for (const payment of payments.docs) transaction.delete(payment.ref);
    if (booking.exists()) transaction.delete(bookingRef);
  });
}

/** Get all active bookings once */
export async function getBookings() {
  const q = query(
    collection(db, COLLECTION),
    where('status', '==', 'active')
  );
  const snap = await getDocs(q);
  const bookings = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  return bookings.sort((a, b) => {
    const aTs = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
    const bTs = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
    return bTs - aTs;
  });
}

/** Real-time listener for all active bookings */
export function subscribeBookings(callback, onError) {
  const q = query(
    collection(db, COLLECTION),
    where('status', '==', 'active')
  );
  return onSnapshot(
    q,
    (snap) => {
      const bookings = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      bookings.sort((a, b) => {
        const aTs = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
        const bTs = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
        return bTs - aTs;
      });
      callback(bookings);
    },
    (err) => {
      console.error('[subscribeBookings] Firestore error:', err);
      if (onError) onError(err);
    }
  );
}

/** Get all bookings (including cancelled) for admin */
export function subscribeAllBookings(callback, onError) {
  const q = query(collection(db, COLLECTION));
  return onSnapshot(
    q,
    (snap) => {
      const bookings = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      bookings.sort((a, b) => {
        const aTs = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
        const bTs = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
        return bTs - aTs;
      });
      callback(bookings);
    },
    (err) => {
      console.error('[subscribeAllBookings] Firestore error:', err);
      if (onError) onError(err);
    }
  );
}

/**
 * Auto-assign sequential booking numbers (starting from 01)
 * to existing bookings in the database that don't have one yet.
 */
export async function ensureBookingNumbers() {
  try {
    const snap = await getDocs(query(collection(db, COLLECTION)));
    const allDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    
    // Check if any booking is missing bookingNumber
    const missing = allDocs.filter(d => !d.bookingNumber);
    if (missing.length === 0) return;

    // Find highest existing bookingNumber
    let maxNo = 0;
    allDocs.forEach(d => {
      if (d.bookingNumber) {
        const n = parseInt(d.bookingNumber, 10);
        if (!isNaN(n) && n > maxNo) maxNo = n;
      }
    });

    // Sort missing chronologically by createdAt (or checkIn)
    missing.sort((a, b) => {
      const aTime = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : (a.checkIn?.toDate ? a.checkIn.toDate().getTime() : 0);
      const bTime = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : (b.checkIn?.toDate ? b.checkIn.toDate().getTime() : 0);
      return aTime - bTime;
    });

    // Assign sequential numbers
    for (const item of missing) {
      maxNo += 1;
      const numStr = formatBookingNumber(maxNo);
      await updateDoc(doc(db, COLLECTION, item.id), {
        bookingNumber: numStr
      });
    }
  } catch (err) {
    console.warn('Booking number auto-assign check error:', err);
  }
}

// Run auto-assignment in background on startup
setTimeout(() => {
  ensureBookingNumbers();
}, 2000);
