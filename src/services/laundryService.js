// src/services/laundryService.js — Firestore operations for Laundry service & income
import {
  collection, addDoc, updateDoc, deleteDoc, doc,
  getDocs, onSnapshot, query, orderBy, serverTimestamp, Timestamp
} from 'firebase/firestore';
import { db, auth } from '../firebase.js';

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
      notes: (data.notes || '').trim(),
      createdAt: serverTimestamp(),
      createdBy: user?.uid || 'unknown',
      createdByName: user?.email?.split('@')[0] || 'Staff',
      paidAt: isPaid ? serverTimestamp() : null
    };

    const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
    return docRef.id;
  } catch (error) {
    console.error('Error adding laundry order:', error);
    throw error;
  }
}

/**
 * Update an existing laundry order
 */
export async function updateLaundryOrder(id, data) {
  try {
    const payload = { ...data };
    if (payload.price !== undefined) {
      payload.price = Number(payload.price || 0);
    }
    if (payload.paymentStatus === 'paid' && !payload.paidAt) {
      payload.paidAt = serverTimestamp();
    }
    payload.updatedAt = serverTimestamp();
    await updateDoc(doc(db, COLLECTION_NAME, id), payload);
  } catch (error) {
    console.error('Error updating laundry order:', error);
    throw error;
  }
}

/**
 * Delete a laundry order
 */
export async function deleteLaundryOrder(id) {
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, id));
  } catch (error) {
    console.error('Error deleting laundry order:', error);
    throw error;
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
