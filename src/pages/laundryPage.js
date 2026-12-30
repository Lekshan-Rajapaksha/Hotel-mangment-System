// src/pages/laundryPage.js — Complete Laundry Management & Guest Billing Hub
import {
  addLaundryOrder,
  updateLaundryOrder,
  deleteLaundryOrder,
  subscribeLaundryOrders
} from '../services/laundryService.js';
import { subscribeBookings } from '../services/bookingService.js';
import { showToast, showSpinner, hideSpinner } from '../utils/toast.js';
import { formatCurrency, formatDate, toDateStr } from '../utils/dateHelpers.js';
import { icon } from '../components/icons.js';
import logoImg from '../assets/Blue cove hiriketiya (1).png';
import html2pdf from 'html2pdf.js';

let unsubLaundry = null;
let unsubBookings = null;
let currentLaundryOrders = [];
let availableBookings = [];
let currentFilterStatus = 'all'; // 'all' | 'pending' | 'in_progress' | 'completed' | 'delivered'
let currentFilterPayment = 'all'; // 'all' | 'paid' | 'unpaid'
let currentDateFilter = null; // null | 'YYYY-MM-DD'
let searchQuery = '';
let _isAdmin = false;
let editingOrderId = null;

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderLaundryPage(container, options = {}) {
  _isAdmin = Boolean(options.isAdmin);
  const today = toDateStr(new Date());

  container.innerHTML = `
    <div class="page-header" style="flex-wrap:wrap; gap:12px">
      <div>
        <h1 class="page-title">${icon('laundry', { size: 26 })} Laundry & Dry Cleaning Hub</h1>
        <div style="font-size:0.82rem; color:var(--clr-text-muted); margin-top:2px">
          Track in-house & walk-in customer laundry services, track laundry income, and print receipts
        </div>
      </div>
      <div class="flex gap-2 items-center" style="flex-wrap:wrap">
        <button id="btn-add-laundry" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px; font-size:0.88rem; padding:8px 16px;">
          ${icon('plus', { size: 17 })} New Laundry Order
        </button>
      </div>
    </div>

    <div class="page-body">
      <!-- 1. Summary Cards -->
      <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap:16px; margin-bottom:24px">
        <div class="stat-card" style="border-left:4px solid var(--clr-primary)">
          <div class="stat-icon blue">${icon('laundry', { size: 24 })}</div>
          <div>
            <div class="stat-label">Total Laundry Income</div>
            <div class="stat-value" id="stat-laundry-total-income" style="font-size:1.35rem">—</div>
            <div class="stat-sub" id="stat-laundry-total-count" style="font-size:0.75rem; color:var(--clr-text-muted)">0 paid orders</div>
          </div>
        </div>

        <div class="stat-card" style="border-left:4px solid var(--clr-success)">
          <div class="stat-icon green">${icon('dollar-sign', { size: 24 })}</div>
          <div>
            <div class="stat-label">Today's Laundry Income</div>
            <div class="stat-value" id="stat-laundry-today-income" style="font-size:1.35rem; color:var(--clr-success)">—</div>
            <div class="stat-sub" id="stat-laundry-today-count" style="font-size:0.75rem; color:var(--clr-success)">0 orders today</div>
          </div>
        </div>

        <div class="stat-card" style="border-left:4px solid var(--clr-accent)">
          <div class="stat-icon orange">${icon('clock', { size: 24 })}</div>
          <div>
            <div class="stat-label">Active / In Progress</div>
            <div class="stat-value" id="stat-laundry-active-count" style="font-size:1.35rem; color:var(--clr-accent)">0</div>
            <div class="stat-sub" style="font-size:0.75rem; color:var(--clr-text-muted)">Pending / In progress</div>
          </div>
        </div>

        <div class="stat-card" style="border-left:4px solid #6366f1">
          <div class="stat-icon blue">${icon('check-circle', { size: 24 })}</div>
          <div>
            <div class="stat-label">Completed & Delivered</div>
            <div class="stat-value" id="stat-laundry-delivered-count" style="font-size:1.35rem">0</div>
            <div class="stat-sub" style="font-size:0.75rem; color:var(--clr-text-muted)">Fulfilled orders</div>
          </div>
        </div>
      </div>

      <!-- 2. Filters & Search Bar -->
      <div class="card" style="margin-bottom:20px; padding:14px 18px">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px">
          
          <!-- Search box -->
          <div style="position:relative; flex:1; min-width:240px; max-width:380px">
            <span style="position:absolute; left:10px; top:50%; transform:translateY(-50%); color:var(--clr-text-muted); display:inline-flex; align-items:center">
              ${icon('search', { size: 16 })}
            </span>
            <input type="text" id="laundry-search-input" class="form-control" placeholder="Search customer, room, or items..." style="padding-left:34px; font-size:0.85rem;" />
          </div>

          <!-- Date quick filters -->
          <div class="flex gap-1 items-center" style="background:var(--clr-surface-2, rgba(255,255,255,0.03)); border:1px solid var(--clr-border); border-radius:var(--radius); padding:3px 8px; flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-ghost laundry-date-btn active" id="btn-date-all" style="padding:4px 9px; font-size:0.78rem; font-weight:600">All Time</button>
            <button type="button" class="btn btn-sm btn-ghost laundry-date-btn" id="btn-date-today" style="padding:4px 9px; font-size:0.78rem; font-weight:600">Today</button>
            <button type="button" class="btn btn-sm btn-ghost laundry-date-btn" id="btn-date-yesterday" style="padding:4px 9px; font-size:0.78rem; font-weight:600">Yesterday</button>
            <div style="width:1px; height:16px; background:var(--clr-border); margin:0 3px"></div>
            <input type="date" id="laundry-date-picker" style="border:none; background:transparent; padding:3px 5px; font-size:0.78rem; color:var(--clr-text); font-family:var(--font); outline:none; cursor:pointer" title="Pick specific date" />
            <button type="button" class="btn btn-sm btn-ghost" id="btn-clear-laundry-date" style="display:none; padding:2px 6px; font-size:0.72rem; color:var(--clr-danger)" title="Clear date">✕</button>
          </div>

          <!-- Status & Payment Selectors -->
          <div class="flex gap-2 items-center" style="flex-wrap:wrap">
            <select class="form-control" id="laundry-status-filter" style="width:145px; font-size:0.82rem">
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="delivered">Delivered</option>
            </select>

            <select class="form-control" id="laundry-payment-filter" style="width:130px; font-size:0.82rem">
              <option value="all">All Payments</option>
              <option value="paid">Paid (Income)</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </div>

        </div>
      </div>

      <!-- 3. Orders Table Card -->
      <div class="card" style="margin-bottom:28px">
        <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px">
          <div>
            <div class="card-title">🧺 Laundry Orders & Revenue (<span id="laundry-table-count">0</span>)</div>
            <div style="font-size:0.75rem; color:var(--clr-text-muted)">All orders marked as "Paid" are automatically counted as income in Analytics</div>
          </div>
        </div>

        <div style="overflow-x:auto">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem">
            <thead>
              <tr style="border-bottom:1.5px solid var(--clr-border); text-align:left; background:rgba(0,0,0,0.02)">
                <th style="padding:10px 14px">Date</th>
                <th style="padding:10px 14px">Customer</th>
                <th style="padding:10px 14px">Room</th>
                <th style="padding:10px 14px">Items & Service</th>
                <th style="padding:10px 14px; text-align:right">Price</th>
                <th style="padding:10px 14px; text-align:center">Payment</th>
                <th style="padding:10px 14px; text-align:center">Service Status</th>
                <th style="padding:10px 14px; text-align:right">Actions</th>
              </tr>
            </thead>
            <tbody id="laundry-table-body">
              <tr>
                <td colspan="8" style="text-align:center; padding:30px; color:var(--clr-text-muted)">
                  Loading laundry orders...
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>

    <!-- Modal Container -->
    <div id="laundry-modal-container"></div>
  `;

  bindEvents();
  startSubscriptions();
}

function bindEvents() {
  // New Laundry Order button
  document.getElementById('btn-add-laundry')?.addEventListener('click', () => {
    openLaundryModal();
  });

  // Search input
  const searchInput = document.getElementById('laundry-search-input');
  searchInput?.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    renderOrdersTable();
  });

  // Date filters
  const btnAll = document.getElementById('btn-date-all');
  const btnToday = document.getElementById('btn-date-today');
  const btnYesterday = document.getElementById('btn-date-yesterday');
  const datePicker = document.getElementById('laundry-date-picker');
  const btnClearDate = document.getElementById('btn-clear-laundry-date');

  function setDateFilter(dateStr, activeBtn) {
    currentDateFilter = dateStr;
    [btnAll, btnToday, btnYesterday].forEach(b => b?.classList.remove('active'));
    if (activeBtn) activeBtn.classList.add('active');
    if (btnClearDate) btnClearDate.style.display = dateStr ? 'inline-block' : 'none';
    if (!dateStr && datePicker) datePicker.value = '';
    renderOrdersTable();
    updateSummaryCards();
  }

  btnAll?.addEventListener('click', () => {
    setDateFilter(null, btnAll);
  });

  btnToday?.addEventListener('click', () => {
    const today = toDateStr(new Date());
    if (datePicker) datePicker.value = today;
    setDateFilter(today, btnToday);
  });

  btnYesterday?.addEventListener('click', () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const yesterday = toDateStr(d);
    if (datePicker) datePicker.value = yesterday;
    setDateFilter(yesterday, btnYesterday);
  });

  datePicker?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val) {
      setDateFilter(val, null);
    } else {
      setDateFilter(null, btnAll);
    }
  });

  btnClearDate?.addEventListener('click', () => {
    setDateFilter(null, btnAll);
  });

  // Status Filter
  document.getElementById('laundry-status-filter')?.addEventListener('change', (e) => {
    currentFilterStatus = e.target.value;
    renderOrdersTable();
  });

  // Payment Filter
  document.getElementById('laundry-payment-filter')?.addEventListener('change', (e) => {
    currentFilterPayment = e.target.value;
    renderOrdersTable();
  });
}

function startSubscriptions() {
  destroyLaundryPage();

  // 1. Subscribe to Bookings to enable "Existing Customer" selection
  unsubBookings = subscribeBookings((bookings) => {
    availableBookings = bookings || [];
  }, (err) => {
    console.warn('Failed to load bookings in laundry page:', err);
  });

  // 2. Subscribe to Laundry Orders
  unsubLaundry = subscribeLaundryOrders((orders) => {
    hideSpinner();
    currentLaundryOrders = orders || [];
    updateSummaryCards();
    renderOrdersTable();
  }, (err) => {
    hideSpinner();
    console.error('Failed to load laundry orders:', err);
    currentLaundryOrders = [];
    updateSummaryCards();
    renderOrdersTable();
    showToast('Failed to load laundry records: ' + (err?.message || 'Permission denied'), 'error');
  });
}

export function destroyLaundryPage() {
  hideSpinner();
  if (unsubLaundry) {
    unsubLaundry();
    unsubLaundry = null;
  }
  if (unsubBookings) {
    unsubBookings();
    unsubBookings = null;
  }
  document.getElementById('laundry-modal-overlay')?.remove();
  document.getElementById('print-laundry-overlay')?.remove();
}

function updateSummaryCards() {
  const todayStr = toDateStr(new Date());

  let totalIncome = 0;
  let totalPaidCount = 0;
  let todayIncome = 0;
  let todayCount = 0;
  let activeCount = 0;
  let deliveredCount = 0;

  currentLaundryOrders.forEach(o => {
    const isPaid = o.paymentStatus === 'paid';
    const price = Number(o.price || 0);
    const oDate = o.date || '';

    if (isPaid) {
      totalIncome += price;
      totalPaidCount++;
    }

    if (oDate === todayStr) {
      todayCount++;
      if (isPaid) {
        todayIncome += price;
      }
    }

    if (o.status === 'pending' || o.status === 'in_progress') {
      activeCount++;
    } else if (o.status === 'completed' || o.status === 'delivered') {
      deliveredCount++;
    }
  });

  const elTotalIncome = document.getElementById('stat-laundry-total-income');
  const elTotalCount = document.getElementById('stat-laundry-total-count');
  const elTodayIncome = document.getElementById('stat-laundry-today-income');
  const elTodayCount = document.getElementById('stat-laundry-today-count');
  const elActiveCount = document.getElementById('stat-laundry-active-count');
  const elDeliveredCount = document.getElementById('stat-laundry-delivered-count');

  if (elTotalIncome) elTotalIncome.textContent = formatCurrency(totalIncome);
  if (elTotalCount) elTotalCount.textContent = `${totalPaidCount} paid (${currentLaundryOrders.length} total orders)`;
  if (elTodayIncome) elTodayIncome.textContent = formatCurrency(todayIncome);
  if (elTodayCount) elTodayCount.textContent = `${todayCount} order(s) today`;
  if (elActiveCount) elActiveCount.textContent = String(activeCount);
  if (elDeliveredCount) elDeliveredCount.textContent = String(deliveredCount);
}

function getFilteredOrders() {
  return currentLaundryOrders.filter(o => {
    // 1. Status filter
    if (currentFilterStatus !== 'all' && o.status !== currentFilterStatus) {
      return false;
    }

    // 2. Payment filter
    if (currentFilterPayment !== 'all' && o.paymentStatus !== currentFilterPayment) {
      return false;
    }

    // 3. Date filter
    if (currentDateFilter) {
      if (o.date !== currentDateFilter) return false;
    }

    // 4. Search query
    if (searchQuery) {
      const gName = (o.guestName || '').toLowerCase();
      const rNum = String(o.roomNumber || '').toLowerCase();
      const items = (o.items || '').toLowerCase();
      const notes = (o.notes || '').toLowerCase();
      if (!gName.includes(searchQuery) && !rNum.includes(searchQuery) && !items.includes(searchQuery) && !notes.includes(searchQuery)) {
        return false;
      }
    }

    return true;
  });
}

function renderOrdersTable() {
  const tbody = document.getElementById('laundry-table-body');
  const countEl = document.getElementById('laundry-table-count');
  if (!tbody) return;

  const orders = getFilteredOrders();
  if (countEl) countEl.textContent = String(orders.length);

  if (orders.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding:36px 16px; color:var(--clr-text-muted)">
          <div style="font-size:1.8rem; margin-bottom:8px">🧺</div>
          <div style="font-weight:600; font-size:0.92rem; color:var(--clr-text)">No laundry records found</div>
          <div style="font-size:0.8rem; margin-top:4px">Click "New Laundry Order" above to log a new service.</div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = orders.map(o => {
    const isExisting = o.customerType === 'existing';
    const isPaid = o.paymentStatus === 'paid';
    
    // Status badges
    let statusBadge = '';
    if (o.status === 'delivered') {
      statusBadge = `<span class="badge badge-success" style="font-size:0.75rem; text-transform:capitalize">Delivered</span>`;
    } else if (o.status === 'completed') {
      statusBadge = `<span class="badge" style="background:rgba(59,130,246,0.12); color:#2563eb; border:1px solid rgba(59,130,246,0.25); font-size:0.75rem; text-transform:capitalize">Completed</span>`;
    } else if (o.status === 'in_progress') {
      statusBadge = `<span class="badge badge-warning" style="font-size:0.75rem; text-transform:capitalize">In Progress</span>`;
    } else {
      statusBadge = `<span class="badge" style="background:rgba(100,116,139,0.12); color:#475569; border:1px solid rgba(100,116,139,0.25); font-size:0.75rem; text-transform:capitalize">Pending</span>`;
    }

    const payBadge = isPaid
      ? `<button class="btn-toggle-pay" data-id="${o.id}" data-current="${o.paymentStatus}" title="Click to toggle payment status" style="cursor:pointer; background:rgba(34,197,94,0.12); color:#16a34a; border:1px solid rgba(34,197,94,0.3); border-radius:12px; padding:3px 10px; font-size:0.75rem; font-weight:700">✓ Paid${o.paymentMethod === 'cash' ? ' · Cash' : o.paymentMethod === 'card' ? ' · Card' : o.paymentMethod === 'cheque' ? ' · Cheque' : ''}</button>`
      : `<button class="btn-toggle-pay" data-id="${o.id}" data-current="${o.paymentStatus}" title="Click to mark as paid" style="cursor:pointer; background:rgba(239,68,68,0.12); color:#dc2626; border:1px solid rgba(239,68,68,0.3); border-radius:12px; padding:3px 10px; font-size:0.75rem; font-weight:700">✕ Unpaid</button>`;

    const customerBadge = isExisting
      ? `<span style="display:inline-block; font-size:0.7rem; font-weight:700; color:var(--clr-primary); background:rgba(79,114,245,0.08); padding:1px 6px; border-radius:4px; margin-left:6px">In-House</span>`
      : `<span style="display:inline-block; font-size:0.7rem; font-weight:700; color:#854d0e; background:rgba(234,179,8,0.12); padding:1px 6px; border-radius:4px; margin-left:6px">Walk-In</span>`;

    const formattedDate = o.date ? formatDate(new Date(o.date + 'T00:00:00'), true) : '—';

    return `
      <tr style="border-bottom:1px solid var(--clr-border); transition:background 0.15s ease">
        <td style="padding:10px 14px; white-space:nowrap; font-weight:600; color:var(--clr-text)">
          ${formattedDate}
        </td>
        <td style="padding:10px 14px">
          <div style="font-weight:700; color:var(--clr-text); display:flex; align-items:center">
            ${escapeHtml(o.guestName || 'Unnamed Customer')}
            ${customerBadge}
          </div>
          ${o.bookingNumber ? `<div style="font-size:0.72rem; color:var(--clr-text-muted)">Booking #${escapeHtml(o.bookingNumber)}</div>` : ''}
        </td>
        <td style="padding:10px 14px; font-weight:700; color:var(--clr-text)">
          ${o.roomNumber ? `Room ${escapeHtml(o.roomNumber)}` : '<span style="color:var(--clr-text-muted)">—</span>'}
        </td>
        <td style="padding:10px 14px">
          <div style="color:var(--clr-text); font-weight:500">${escapeHtml(o.items || 'Standard laundry service')}</div>
          ${o.notes ? `<div style="font-size:0.72rem; color:var(--clr-text-muted); margin-top:2px">${escapeHtml(o.notes)}</div>` : ''}
        </td>
        <td style="padding:10px 14px; text-align:right; font-weight:800; font-size:0.95rem; color:var(--clr-primary)">
          ${formatCurrency(o.price || 0)}
        </td>
        <td style="padding:10px 14px; text-align:center">
          ${payBadge}
        </td>
        <td style="padding:10px 14px; text-align:center">
          ${statusBadge}
        </td>
        <td style="padding:10px 14px; text-align:right; white-space:nowrap">
          <div class="flex gap-1 items-center" style="justify-content:flex-end">
            <button class="btn btn-sm btn-ghost btn-print-laundry" data-id="${o.id}" title="Print Laundry Bill / Receipt" style="padding:4px 7px; color:var(--clr-text-muted)">
              ${icon('receipt', { size: 15 })}
            </button>
            <button class="btn btn-sm btn-ghost btn-edit-laundry" data-id="${o.id}" title="Edit Order" style="padding:4px 7px; color:var(--clr-text-muted)">
              ${icon('tool', { size: 15 })}
            </button>
            <button class="btn btn-sm btn-ghost btn-delete-laundry" data-id="${o.id}" title="Delete Order" style="padding:4px 7px; color:var(--clr-danger)">
              ✕
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Attach row actions
  tbody.querySelectorAll('.btn-toggle-pay').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const current = btn.dataset.current;
      if (current !== 'paid') {
        const order = currentLaundryOrders.find(item => item.id === id);
        if (order) openLaundryModal({ ...order, paymentStatus: 'paid' });
        return;
      }
      btn.disabled = true;
      try {
        await updateLaundryOrder(id, { paymentStatus: 'unpaid' });
        showToast('Marked as Unpaid.', 'info');
      } catch (err) {
        showToast('Failed to update payment status: ' + err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll('.btn-print-laundry').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const order = currentLaundryOrders.find(o => o.id === id);
      if (order) openPrintLaundryModal(order);
    });
  });

  tbody.querySelectorAll('.btn-edit-laundry').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const order = currentLaundryOrders.find(o => o.id === id);
      if (order) openLaundryModal(order);
    });
  });

  tbody.querySelectorAll('.btn-delete-laundry').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (!confirm('Are you sure you want to delete this laundry record?')) return;
      try {
        await deleteLaundryOrder(id);
        showToast('Laundry order deleted successfully.', 'success');
      } catch (err) {
        showToast('Failed to delete order: ' + err.message, 'error');
      }
    });
  });
}

/**
 * Open Modal to Add or Edit a Laundry Order
 */
function openLaundryModal(editData = null) {
  editingOrderId = editData ? editData.id : null;
  const isEdit = Boolean(editData);
  const todayStr = toDateStr(new Date());

  // Prepare active bookings for the dropdown
  // Filter for active bookings (not cancelled)
  const activeBookings = availableBookings.filter(b => b.status === 'active');

  const container = document.getElementById('laundry-modal-container');
  if (!container) return;

  const initialType = editData?.customerType || 'existing';
  const initialDate = editData?.date || todayStr;
  const initialName = editData?.guestName || '';
  const initialRoom = editData?.roomNumber || '';
  const initialPrice = editData?.price !== undefined ? editData.price : '';
  const initialItems = editData?.items || '';
  const initialStatus = editData?.status || 'completed';
  const initialPayment = editData?.paymentStatus || 'paid';
  const initialNotes = editData?.notes || '';
  const initialBookingId = editData?.bookingId || '';

  const bookingOptionsHTML = activeBookings.map(b => {
    const isSelected = b.id === initialBookingId;
    const rNo = b.roomNumber ? `Room ${b.roomNumber}` : 'No Room';
    const bNo = b.bookingNumber ? `#${b.bookingNumber}` : '';
    return `<option value="${b.id}" data-name="${escapeHtml(b.guestName || '')}" data-room="${escapeHtml(b.roomNumber || '')}" data-number="${escapeHtml(b.bookingNumber || '')}" ${isSelected ? 'selected' : ''}>
      ${rNo} — ${escapeHtml(b.guestName || 'Guest')} ${bNo ? '(' + bNo + ')' : ''}
    </option>`;
  }).join('');

  container.innerHTML = `
    <div id="laundry-modal-overlay" class="modal-overlay" style="display:flex; align-items:center; justify-content:center; z-index:9999">
      <div class="modal" style="width:100%; max-width:540px; max-height:92vh; overflow-y:auto; border-radius:14px; background:var(--clr-surface); box-shadow:0 20px 40px rgba(0,0,0,0.35); border:1px solid var(--clr-border)">
        
        <div class="modal-header" style="display:flex; justify-content:space-between; align-items:center; padding:18px 24px; border-bottom:1px solid var(--clr-border)">
          <div style="display:flex; align-items:center; gap:8px">
            <span style="color:var(--clr-primary); display:inline-flex">${icon('laundry', { size: 22 })}</span>
            <h2 class="modal-title" style="margin:0; font-size:1.15rem; font-weight:700">
              ${isEdit ? 'Edit Laundry Order' : 'Add Laundry Order'}
            </h2>
          </div>
          <button type="button" class="btn btn-ghost" id="btn-close-laundry-modal" style="font-size:1.2rem; padding:4px 8px; line-height:1">✕</button>
        </div>

        <form id="laundry-order-form" style="padding:20px 24px">
          
          <!-- Customer Type Selector -->
          <div style="margin-bottom:18px">
            <label class="form-label" style="font-weight:700; margin-bottom:8px; display:block">
              Customer Type *
            </label>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px">
              <label style="display:flex; align-items:center; gap:8px; padding:10px 14px; border:1.5px solid ${initialType === 'existing' ? 'var(--clr-primary)' : 'var(--clr-border)'}; border-radius:8px; cursor:pointer; background:${initialType === 'existing' ? 'rgba(79,114,245,0.08)' : 'transparent'}" id="label-type-existing">
                <input type="radio" name="customerType" value="existing" ${initialType === 'existing' ? 'checked' : ''} style="cursor:pointer" />
                <div>
                  <div style="font-weight:700; font-size:0.88rem; color:var(--clr-text)">In-House Guest</div>
                  <div style="font-size:0.72rem; color:var(--clr-text-muted)">Select active hotel booking</div>
                </div>
              </label>

              <label style="display:flex; align-items:center; gap:8px; padding:10px 14px; border:1.5px solid ${initialType === 'new' ? 'var(--clr-primary)' : 'var(--clr-border)'}; border-radius:8px; cursor:pointer; background:${initialType === 'new' ? 'rgba(79,114,245,0.08)' : 'transparent'}" id="label-type-new">
                <input type="radio" name="customerType" value="new" ${initialType === 'new' ? 'checked' : ''} style="cursor:pointer" />
                <div>
                  <div style="font-weight:700; font-size:0.88rem; color:var(--clr-text)">New / Walk-In</div>
                  <div style="font-size:0.72rem; color:var(--clr-text-muted)">Custom customer name</div>
                </div>
              </label>
            </div>
          </div>

          <!-- Existing In-House Customer Dropdown -->
          <div id="group-existing-customer" style="display:${initialType === 'existing' ? 'block' : 'none'}; margin-bottom:16px; padding:12px 14px; background:var(--clr-surface-2, rgba(255,255,255,0.02)); border:1px solid var(--clr-border); border-radius:8px">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:6px">
              Select In-House Booking *
            </label>
            <select class="form-control" id="modal-booking-select" style="font-size:0.85rem">
              <option value="">-- Choose guest from active bookings --</option>
              ${bookingOptionsHTML}
            </select>
          </div>

          <!-- Guest Name & Room Number -->
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:16px">
            <div>
              <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px">
                Customer Name *
              </label>
              <input type="text" id="modal-guest-name" class="form-control" placeholder="e.g. John Doe" value="${escapeHtml(initialName)}" required style="font-size:0.85rem" />
            </div>

            <div>
              <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px">
                Room Number / Ref
              </label>
              <input type="text" id="modal-room-number" class="form-control" placeholder="e.g. 101 or Walk-in" value="${escapeHtml(initialRoom)}" style="font-size:0.85rem" />
            </div>
          </div>

          <!-- Laundry Price & Service Date -->
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:16px">
            <div>
              <label class="form-label" style="font-weight:700; font-size:0.82rem; color:var(--clr-primary); margin-bottom:4px">
                Laundry Price (LKR) *
              </label>
              <input type="number" id="modal-laundry-price" class="form-control" placeholder="e.g. 1500" value="${initialPrice}" min="0" step="50" required style="font-weight:700; font-size:0.95rem; color:var(--clr-primary)" />
            </div>

            <div>
              <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px">
                Date *
              </label>
              <input type="date" id="modal-laundry-date" class="form-control" value="${initialDate}" required style="font-size:0.85rem" />
            </div>
          </div>

          <!-- Items Description -->
          <div style="margin-bottom:16px">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px">
              Items / Description
            </label>
            <input type="text" id="modal-laundry-items" class="form-control" placeholder="e.g. Wash & Fold - 4 Shirts, 2 Trousers" value="${escapeHtml(initialItems)}" style="font-size:0.85rem" />
          </div>

          <!-- Payment Status & Service Status -->
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:16px">
            <div>
              <label class="form-label" style="font-weight:700; font-size:0.82rem; margin-bottom:4px">
                Payment Status *
              </label>
              <select class="form-control" id="modal-payment-status" style="font-weight:600; font-size:0.85rem">
                <option value="paid" ${initialPayment === 'paid' ? 'selected' : ''}>✓ Paid (Counts as Income)</option>
                <option value="unpaid" ${initialPayment === 'unpaid' ? 'selected' : ''}>✕ Unpaid (Pending)</option>
              </select>
            </div>

            <div>
              <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px">
                Service Status
              </label>
              <select class="form-control" id="modal-service-status" style="font-size:0.85rem">
                <option value="completed" ${initialStatus === 'completed' ? 'selected' : ''}>Completed</option>
                <option value="in_progress" ${initialStatus === 'in_progress' ? 'selected' : ''}>In Progress</option>
                <option value="delivered" ${initialStatus === 'delivered' ? 'selected' : ''}>Delivered to Guest</option>
                <option value="pending" ${initialStatus === 'pending' ? 'selected' : ''}>Pending Pickup</option>
              </select>
            </div>
          </div>

          <div class="form-group" style="margin-bottom:16px">
            <label class="form-label" for="modal-laundry-method">Payment method</label>
            <select class="form-control" id="modal-laundry-method">
              <option value="">Select Cash, Card or Cheque</option>
              <option value="cash" ${editData?.paymentMethod === 'cash' ? 'selected' : ''}>Cash</option>
              <option value="card" ${editData?.paymentMethod === 'card' ? 'selected' : ''}>Card</option>
              <option value="cheque" ${editData?.paymentMethod === 'cheque' ? 'selected' : ''}>Cheque</option>
            </select>
          </div>

          <!-- Special Notes -->
          <div style="margin-bottom:20px">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px">
              Notes (Optional)
            </label>
            <textarea id="modal-laundry-notes" class="form-control" rows="2" placeholder="e.g. Extra detergent, express wash, delivered by front desk" style="font-size:0.82rem; resize:vertical">${escapeHtml(initialNotes)}</textarea>
          </div>

          <!-- Submit Buttons -->
          <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid var(--clr-border); padding-top:16px">
            <button type="button" class="btn btn-ghost" id="btn-cancel-laundry-modal" style="font-size:0.88rem">Cancel</button>
            <button type="submit" class="btn btn-primary" id="btn-save-laundry" style="font-size:0.88rem; font-weight:700; padding:8px 20px">
              ${isEdit ? 'Save Changes' : 'Record Laundry Order'}
            </button>
          </div>

        </form>
      </div>
    </div>
  `;

  // Bind radio toggle
  const radios = container.querySelectorAll('input[name="customerType"]');
  const groupExisting = document.getElementById('group-existing-customer');
  const labelExisting = document.getElementById('label-type-existing');
  const labelNew = document.getElementById('label-type-new');
  const bookingSelect = document.getElementById('modal-booking-select');
  const guestNameInput = document.getElementById('modal-guest-name');
  const roomNumberInput = document.getElementById('modal-room-number');

  let selectedBookingId = initialBookingId;
  let selectedBookingNumber = editData?.bookingNumber || '';

  radios.forEach(radio => {
    radio.addEventListener('change', () => {
      if (radio.value === 'existing') {
        if (groupExisting) groupExisting.style.display = 'block';
        if (labelExisting) {
          labelExisting.style.borderColor = 'var(--clr-primary)';
          labelExisting.style.background = 'rgba(79,114,245,0.08)';
        }
        if (labelNew) {
          labelNew.style.borderColor = 'var(--clr-border)';
          labelNew.style.background = 'transparent';
        }
      } else {
        if (groupExisting) groupExisting.style.display = 'none';
        if (labelNew) {
          labelNew.style.borderColor = 'var(--clr-primary)';
          labelNew.style.background = 'rgba(79,114,245,0.08)';
        }
        if (labelExisting) {
          labelExisting.style.borderColor = 'var(--clr-border)';
          labelExisting.style.background = 'transparent';
        }
        selectedBookingId = '';
        selectedBookingNumber = '';
      }
    });
  });

  bookingSelect?.addEventListener('change', () => {
    const opt = bookingSelect.options[bookingSelect.selectedIndex];
    if (opt && opt.value) {
      selectedBookingId = opt.value;
      selectedBookingNumber = opt.dataset.number || '';
      if (guestNameInput) guestNameInput.value = opt.dataset.name || '';
      if (roomNumberInput) roomNumberInput.value = opt.dataset.room || '';
    }
  });

  // Close handlers
  const closeModal = () => {
    document.getElementById('laundry-modal-overlay')?.remove();
  };

  document.getElementById('btn-close-laundry-modal')?.addEventListener('click', closeModal);
  document.getElementById('btn-cancel-laundry-modal')?.addEventListener('click', closeModal);

  const paymentStatus = document.getElementById('modal-payment-status');
  const paymentMethod = document.getElementById('modal-laundry-method');
  const updatePaymentMethod = () => {
    paymentMethod.disabled = paymentStatus.value !== 'paid';
    paymentMethod.required = !paymentMethod.disabled;
  };
  paymentStatus.addEventListener('change', updatePaymentMethod);
  updatePaymentMethod();

  // Form submit
  document.getElementById('laundry-order-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const customerType = container.querySelector('input[name="customerType"]:checked')?.value || 'existing';
    const guestName = guestNameInput?.value.trim();
    const roomNumber = roomNumberInput?.value.trim();
    const priceVal = parseFloat(document.getElementById('modal-laundry-price')?.value);
    const dateVal = document.getElementById('modal-laundry-date')?.value;
    const itemsVal = document.getElementById('modal-laundry-items')?.value.trim();
    const paymentVal = document.getElementById('modal-payment-status')?.value;
    const statusVal = document.getElementById('modal-service-status')?.value;
    const notesVal = document.getElementById('modal-laundry-notes')?.value.trim();

    if (!guestName) {
      showToast('Please enter the customer name.', 'error');
      return;
    }

    if (isNaN(priceVal) || priceVal < 0) {
      showToast('Please enter a valid laundry price.', 'error');
      return;
    }

    if (!dateVal) {
      showToast('Please select the date.', 'error');
      return;
    }

    const payload = {
      customerType,
      guestName,
      roomNumber,
      price: priceVal,
      date: dateVal,
      bookingId: selectedBookingId || '',
      bookingNumber: selectedBookingNumber || '',
      items: itemsVal,
      paymentStatus: paymentVal,
      paymentMethod: paymentMethod.value,
      status: statusVal,
      notes: notesVal
    };

    const save = document.getElementById('btn-save-laundry');
    if (save.disabled) return;
    save.disabled = true;
    try {
      showSpinner();
      if (isEdit && editingOrderId) {
        await updateLaundryOrder(editingOrderId, payload);
        showToast('Laundry order updated successfully.', 'success');
      } else {
        await addLaundryOrder(payload);
        showToast(paymentVal === 'paid' ? 'Laundry payment recorded in Cashier.' : 'Unpaid laundry order recorded.', 'success');
      }
      hideSpinner();
      closeModal();
    } catch (err) {
      hideSpinner();
      showToast('Error saving laundry order: ' + err.message, 'error');
    } finally {
      save.disabled = false;
    }
  });
}

/**
 * Open Thermal 80mm / A4 Print Receipt Modal for Laundry
 */
function openPrintLaundryModal(order) {
  document.getElementById('print-laundry-overlay')?.remove();

  const price = Number(order.price || 0);
  const now = new Date();
  const printTimeStr = now.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit', hour12: true });
  const formattedDate = order.date ? formatDate(new Date(order.date + 'T00:00:00'), true) : formatDate(now, true);
  const receiptNo = `LND-${String(order.id || Date.now()).slice(-6).toUpperCase()}`;

  const html = `
    <div id="print-laundry-overlay" class="modal-overlay" style="display:flex; align-items:center; justify-content:center; z-index:99999; background:rgba(0,0,0,0.65)">
      <div class="modal" style="width:100%; max-width:440px; border-radius:12px; background:#ffffff; color:#0f172a; padding:0; overflow:hidden; box-shadow:0 25px 50px rgba(0,0,0,0.4)">
        
        <!-- Toolbar (No print) -->
        <div style="background:#f8fafc; padding:12px 18px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center" class="no-print">
          <div style="font-weight:700; font-size:0.9rem; color:#1e293b">🧺 Laundry Receipt</div>
          <div class="flex gap-2">
            <button class="btn btn-primary btn-sm" id="btn-do-print-laundry" style="font-size:0.8rem; padding:4px 10px">
              🖨️ Print
            </button>
            <button class="btn btn-ghost btn-sm" id="btn-close-print-laundry" style="font-size:0.8rem; padding:4px 8px">
              ✕
            </button>
          </div>
        </div>

        <!-- Receipt Content (Thermal 80mm look) -->
        <div id="laundry-receipt-printable" style="padding:24px 22px; font-family:'Courier New', Courier, monospace; font-size:13px; line-height:1.5; background:#ffffff; color:#111827">
          
          <!-- Header -->
          <div style="text-align:center; margin-bottom:14px">
            <img src="${logoImg}" alt="Blue Cove" style="max-height:48px; object-fit:contain; margin-bottom:6px" />
            <div style="font-size:16px; font-weight:bold; letter-spacing:1px">BLUE COVE HIRIKETIYA</div>
            <div style="font-size:11px; color:#4b5563">Laundry & Guest Care Services</div>
            <div style="font-size:11px; color:#4b5563">Hiriketiya Beach Road, Dikwella</div>
          </div>

          <div style="border-top:1px dashed #94a3b8; margin:10px 0"></div>

          <!-- Metadata -->
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px">
            <span>Receipt #:</span>
            <span style="font-weight:bold">${receiptNo}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px">
            <span>Date:</span>
            <span>${formattedDate} ${printTimeStr}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px">
            <span>Customer:</span>
            <span style="font-weight:bold">${escapeHtml(order.guestName || 'Guest')}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px">
            <span>Room:</span>
            <span>${order.roomNumber ? `Room ${escapeHtml(order.roomNumber)}` : 'Walk-in'}</span>
          </div>

          <div style="border-top:1px dashed #94a3b8; margin:10px 0"></div>

          <!-- Items Breakdown -->
          <div style="margin-bottom:12px">
            <div style="display:flex; justify-content:space-between; font-weight:bold; font-size:12px; margin-bottom:6px">
              <span>SERVICE DESCRIPTION</span>
              <span>AMOUNT</span>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:12px">
              <span style="max-width:65%">${escapeHtml(order.items || 'Laundry & Ironing Service')}</span>
              <span style="font-weight:bold">${formatCurrency(price)}</span>
            </div>
          </div>

          <div style="border-top:1px dashed #94a3b8; margin:10px 0"></div>

          <!-- Total & Payment -->
          <div style="display:flex; justify-content:space-between; font-size:15px; font-weight:bold; margin-bottom:6px">
            <span>TOTAL:</span>
            <span>${formatCurrency(price)}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:12px; color:${order.paymentStatus === 'paid' ? '#16a34a' : '#dc2626'}; font-weight:bold">
            <span>STATUS:</span>
            <span>${order.paymentStatus === 'paid' ? 'PAID / SETTLED' : 'PENDING PAYMENT'}</span>
          </div>

          ${order.notes ? `
            <div style="margin-top:10px; font-size:11px; color:#64748b">
              Notes: ${escapeHtml(order.notes)}
            </div>
          ` : ''}

          <div style="border-top:1px dashed #94a3b8; margin:12px 0"></div>

          <!-- Footer -->
          <div style="text-align:center; font-size:11px; color:#64748b; margin-top:8px">
            Thank you for staying at Blue Cove!
            <br />
            Have a wonderful day.
          </div>

        </div>

      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', html);

  document.getElementById('btn-close-print-laundry')?.addEventListener('click', () => {
    document.getElementById('print-laundry-overlay')?.remove();
  });

  document.getElementById('btn-do-print-laundry')?.addEventListener('click', () => {
    window.print();
  });
}
