import { getBookingPaid } from '../utils/billingHelpers.js';
// src/components/calendar.js — Room × Day calendar grid
import {
  toDateStr, formatDate, getDatesInRange,
  getWeekRange, getMonthDays, getYearMonths,
  MONTHS, DAYS_SHORT, getBookingGuestCount
} from '../utils/dateHelpers.js';
import { openBookingModal } from './bookingModal.js';
import { openPrintBill, openConsolidatedPrintBill } from './printBill.js';
import { subscribeBookings } from '../services/bookingService.js';
import { deleteBooking } from '../services/bookingService.js';
import { showToast, showSpinner, hideSpinner } from '../utils/toast.js';
import { icon } from './icons.js';

const ROOMS = [100, 101, 102, 103, 104, 105, 106];

// Per-room color palettes for admin compact view
const ROOM_COLORS = [
  { bg: 'linear-gradient(135deg,#4f72f5,#7c5cf6)', dot: '#4f72f5' }, // Room 1 — indigo/purple
  { bg: 'linear-gradient(135deg,#f5692a,#f53e7a)', dot: '#f5692a' }, // Room 2 — orange/pink
  { bg: 'linear-gradient(135deg,#22c55e,#16a34a)', dot: '#22c55e' }, // Room 3 — green
  { bg: 'linear-gradient(135deg,#06b6d4,#0284c7)', dot: '#06b6d4' }, // Room 4 — cyan/blue
  { bg: 'linear-gradient(135deg,#f59e0b,#d97706)', dot: '#f59e0b' }, // Room 5 — amber
  { bg: 'linear-gradient(135deg,#ec4899,#a855f7)', dot: '#ec4899' }, // Room 6 — pink/violet
  { bg: 'linear-gradient(135deg,#14b8a6,#0d9488)', dot: '#14b8a6' }, // Room 7 — teal
];

// DOW header colors for admin view (Sun-Sat)
const DOW_COLORS = [
  '#ef4444', // Sun — red
  '#4f72f5', // Mon — blue
  '#7c5cf6', // Tue — purple
  '#22c55e', // Wed — green
  '#f59e0b', // Thu — amber
  '#06b6d4', // Fri — cyan
  '#ec4899', // Sat — pink
];
let currentView = 'weekly';
let currentRef = new Date();
let bookingsMap = {}; // { "roomX_dateY": booking }
let allBookings = [];
let unsubscribe = null;
let isAdmin = false;

export function renderCalendar(container, role) {
  isAdmin = role === 'admin';

  const adminClass = isAdmin ? 'admin-cal' : '';

  const html = `
    <div class="cal-wrapper ${adminClass}" id="cal-wrapper">
      <div class="cal-toolbar">
        <div class="cal-nav">
          <button class="cal-nav-btn" id="cal-prev" title="Previous">${icon('chevron-left', { size: 16 })}</button>
          <button class="cal-nav-btn cal-nav-today" id="cal-today-btn" title="Today">Today</button>
          <button class="cal-nav-btn" id="cal-next" title="Next">${icon('chevron-right', { size: 16 })}</button>
        </div>
        <div class="cal-title" id="cal-title">Loading…</div>
        <div class="view-toggle">
          <button class="view-toggle-btn ${currentView==='weekly'?'active':''}" data-view="weekly" id="view-weekly">Week</button>
          <button class="view-toggle-btn ${currentView==='monthly'?'active':''}" data-view="monthly" id="view-monthly">Month</button>
          <button class="view-toggle-btn ${currentView==='yearly'?'active':''}" data-view="yearly" id="view-yearly">Year</button>
        </div>
      </div>
      <div class="cal-scroll" id="cal-scroll">
        <div id="cal-grid-container"></div>
      </div>
    </div>
  `;

  container.innerHTML = html;
  bindCalendarEvents();

  // Subscribe to real-time bookings
  if (unsubscribe) unsubscribe();
  unsubscribe = subscribeBookings(
    (bookings) => {
      allBookings = bookings;
      buildBookingsMap(bookings);
      renderGrid();
    },
    (err) => {
      // Show a visible error in the grid instead of staying stuck on "Loading…"
      const gc = document.getElementById('cal-grid-container');
      if (gc) {
        gc.innerHTML = `
          <div style="padding:40px; text-align:center; color:var(--clr-danger, #ef4444);">
            <div style="font-size:2rem; margin-bottom:12px;">⚠️</div>
            <div style="font-weight:700; margin-bottom:6px;">Failed to load bookings</div>
            <div style="font-size:0.82rem; color:var(--clr-text-muted, #888);">${err.message}</div>
            <div style="font-size:0.78rem; color:var(--clr-text-muted, #888); margin-top:8px;">Check the browser console for details.</div>
          </div>`;
      }
      const titleEl = document.getElementById('cal-title');
      if (titleEl) titleEl.textContent = 'Error loading data';
    }
  );
}

export function destroyCalendar() {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
}

function buildBookingsMap(bookings) {
  bookingsMap = {};
  bookings.forEach(b => {
    const dates = getDatesInRange(b.checkIn, b.checkOut);
    dates.forEach(dateStr => {
      const key = `room${b.roomNumber}_${dateStr}`;
      bookingsMap[key] = b;
    });
  });
}

function bindCalendarEvents() {
  document.getElementById('cal-prev')?.addEventListener('click', () => {
    navigatePrev();
    renderGrid();
  });
  document.getElementById('cal-next')?.addEventListener('click', () => {
    navigateNext();
    renderGrid();
  });
  document.getElementById('cal-today-btn')?.addEventListener('click', () => {
    currentRef = new Date();
    renderGrid();
  });

  document.querySelectorAll('.view-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentView = btn.dataset.view;
      document.querySelectorAll('.view-toggle-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentRef = new Date();
      renderGrid();
    });
  });
}

function navigatePrev() {
  if (currentView === 'weekly') {
    currentRef = new Date(currentRef.getTime() - 7 * 86400000);
  } else if (currentView === 'monthly') {
    currentRef = new Date(currentRef.getFullYear(), currentRef.getMonth() - 1, 1);
  } else {
    currentRef = new Date(currentRef.getFullYear() - 1, 0, 1);
  }
}

function navigateNext() {
  if (currentView === 'weekly') {
    currentRef = new Date(currentRef.getTime() + 7 * 86400000);
  } else if (currentView === 'monthly') {
    currentRef = new Date(currentRef.getFullYear(), currentRef.getMonth() + 1, 1);
  } else {
    currentRef = new Date(currentRef.getFullYear() + 1, 0, 1);
  }
}

function getDays() {
  if (currentView === 'weekly') return getWeekRange(currentRef);
  if (currentView === 'monthly') return getMonthDays(currentRef.getFullYear(), currentRef.getMonth());
  // Yearly: show all months as columns (just labels for month summary)
  return getYearMonths(currentRef.getFullYear());
}

function renderGrid() {
  const container = document.getElementById('cal-grid-container');
  if (!container) return;

  const todayStr = toDateStr(new Date());
  const days = getDays();

  let titleText = '';
  if (currentView === 'weekly') {
    const first = days[0];
    const last  = days[days.length-1];
    titleText = `${formatDate(first)} — ${formatDate(last, true)}`;
  } else if (currentView === 'monthly') {
    titleText = `${MONTHS[currentRef.getMonth()]} ${currentRef.getFullYear()}`;
  } else {
    titleText = `Year ${currentRef.getFullYear()} — Overview`;
  }
  const titleEl = document.getElementById('cal-title');
  if (titleEl) titleEl.textContent = titleText;

  // Build column count
  const cols = days.length;

  // Admin compact view: weekly fits all 7 days with no scroll; monthly/yearly allow a small scroll
  let colsTemplate;
  if (isAdmin) {
    if (currentView === 'weekly') {
      // 7 days — always fits on screen, no scroll needed
      colsTemplate = `48px repeat(${cols}, minmax(0, 1fr))`;
    } else {
      // Monthly (28–31 cols) or yearly (12 cols) — allow a small scroll with min cell size
      colsTemplate = `48px repeat(${cols}, minmax(30px, 1fr))`;
    }
  } else {
    colsTemplate = `135px repeat(${cols}, minmax(105px, 1fr))`;
  }

  let html = `<div class="cal-grid" style="grid-template-columns:${colsTemplate}">`;

  // --- Header row ---
  html += `<div class="cal-header-cell cal-header-room" style="grid-column:1">${isAdmin ? '#' : 'Room'}</div>`;
  days.forEach((day, i) => {
    let label = '';
    let isToday = false;
    if (currentView === 'weekly' || currentView === 'monthly') {
      const d = day;
      const ds = toDateStr(d);
      isToday = ds === todayStr;
      const dowIdx = d.getDay();
      const dowColor = isAdmin ? DOW_COLORS[dowIdx] : 'inherit';
      const dayName = DAYS_SHORT[d.getDay()];
      if (isAdmin) {
        label = `<div style="font-weight:800;font-size:0.7rem">${d.getDate()}</div><div style="font-size:0.6rem;font-weight:700;color:${dowColor}">${dayName}</div>`;
        if (isToday) label += `<div style="width:5px;height:5px;background:var(--clr-primary);border-radius:50%;margin:1px auto 0"></div>`;
      } else {
        label = `<div style="font-weight:800">${d.getDate()}</div><div style="font-size:0.68rem;opacity:0.8">${dayName}</div>`;
        if (isToday) label += `<div style="width:6px;height:6px;background:var(--clr-primary);border-radius:50%;margin:2px auto 0"></div>`;
      }
    } else {
      label = `<div style="font-weight:800">${day.label}</div><div style="font-size:0.68rem;opacity:0.7">${day.year}</div>`;
    }
    html += `<div class="cal-header-cell ${isToday ? 'today-header' : ''}" style="grid-column:${i+2}">${label}</div>`;
  });

  // --- Room rows ---
  ROOMS.forEach((room, roomIdx) => {
    const roomColor = ROOM_COLORS[(roomIdx) % ROOM_COLORS.length];

    if (isAdmin) {
      // Admin: compact label — just the room number with room color dot
      html += `
        <div class="cal-room-label admin-room-label" style="grid-column:1; grid-row:auto">
          <span class="admin-room-dot" style="background:${roomColor.dot}"></span>
          <span class="cal-room-num">${room}</span>
        </div>
      `;
    } else {
      html += `
        <div class="cal-room-label" style="grid-column:1; grid-row:auto">
          <span class="cal-room-icon">${icon('room', { size: 14 })}</span>
          <span class="cal-room-word">Room</span>
          <span class="cal-room-num">${room}</span>
        </div>
      `;
    }

    days.forEach((day, i) => {
      let dateStr = '';
      let isToday = false;
      if (currentView === 'weekly' || currentView === 'monthly') {
        dateStr = toDateStr(day);
        isToday = dateStr === todayStr;
      } else {
        // For yearly: check if any booking exists in that month for that room
        dateStr = `${day.year}-${String(day.month+1).padStart(2,'0')}`;
      }

      // For yearly view: look for any booking in that month
      let booking = null;
      if (currentView === 'yearly') {
        booking = allBookings.find(b => {
          const ci = b.checkIn?.toDate ? b.checkIn.toDate() : new Date(b.checkIn);
          const co = b.checkOut?.toDate ? b.checkOut.toDate() : new Date(b.checkOut);
          const monthStart = new Date(day.year, day.month, 1);
          const monthEnd   = new Date(day.year, day.month + 1, 0);
          return b.roomNumber === room && ci <= monthEnd && co >= monthStart;
        });
      } else {
        booking = bookingsMap[`room${room}_${dateStr}`];
      }

      const isBooked = !!booking;

      // Compute occasion badges (shared logic)
      let occasionBadge = '';
      if (isBooked && booking) {
        const checkOutDate = booking.checkOut?.toDate ? booking.checkOut.toDate() : new Date(booking.checkOut);
        const lastBookedDate = new Date(checkOutDate);
        lastBookedDate.setDate(lastBookedDate.getDate() - 1);
        const lastBookedStr = toDateStr(lastBookedDate);

        const resolveDateStr = (savedDate) => {
          if (!savedDate) return lastBookedStr;
          const checkOutStr = toDateStr(checkOutDate);
          if (savedDate === checkOutStr) return lastBookedStr;
          return savedDate;
        };

        const bdayDisplayDate  = booking.specialBirthday    ? resolveDateStr(booking.birthdayDate)    : null;
        const annivDisplayDate = booking.specialAnniversary ? resolveDateStr(booking.anniversaryDate) : null;

        const isBdayCell  = bdayDisplayDate  && dateStr === bdayDisplayDate;
        const isAnnivCell = annivDisplayDate && dateStr === annivDisplayDate;

        if (isBdayCell && isAnnivCell) {
          occasionBadge = `<span class="cal-occasion-badge" title="Birthday & Anniversary">🎂💑</span>`;
        } else if (isBdayCell) {
          occasionBadge = `<span class="cal-occasion-badge" title="Birthday 🎂">🎂</span>`;
        } else if (isAnnivCell) {
          occasionBadge = `<span class="cal-occasion-badge" title="Anniversary 💑">💑</span>`;
        }
      }

      let cellContent = '';

      if (isAdmin) {
        // Admin view: color-coded cells + name detail (hidden on mobile via CSS)
        const bookedStyle = isBooked
          ? `background:${roomColor.bg};`
          : '';
        const todayStyle = isToday && !isBooked ? 'background:#eef2ff;' : '';
        const cellClass = `cal-cell admin-cell ${isBooked ? 'booked' : ''} ${isToday ? 'today-col' : ''}`;
        const guestCount = isBooked && booking ? getBookingGuestCount(booking) : 1;
        const guestText = `${guestCount} Guest${guestCount > 1 ? 's' : ''}`;

        if (isBooked && booking) {
          const src = booking.source || '';
          const acBed = `${booking.acType||'N/A'} · ${booking.bedType||'N/A'}`;
          cellContent = `
            <div class="admin-cell-detail">
              <div class="admin-cell-name">
                <span class="cal-name-text">${escapeHtml(booking.guestName)}</span>
                ${occasionBadge}
              </div>
              <div class="admin-cell-sub">${src ? escapeHtml(src) + ' · ' : ''}${escapeHtml(acBed)}</div>
            </div>
            <span class="cal-guest-badge" title="${guestText}">👥 ${guestCount}</span>
            ${occasionBadge ? `<span class="admin-occasion admin-occasion-mobile">${occasionBadge}</span>` : ''}
          `;
        }
        const adminGuestTooltip = isBooked ? ` (${guestCount} guest${guestCount>1?'s':''})` : '';
        html += `
          <div
            class="${cellClass}"
            data-room="${room}"
            data-date="${dateStr}"
            data-booking-id="${booking?.id || ''}"
            title="${isBooked ? `${escapeHtml(booking.guestName)}${adminGuestTooltip} · Room ${room}` : `Room ${room} · ${dateStr}`}"
            style="${bookedStyle}${todayStyle}"
          >
            ${cellContent}
          </div>
        `;
      } else {
        // Standard receptionist view
        const cellClass = `cal-cell ${isBooked ? 'booked' : ''} ${isToday ? 'today-col' : ''}`;
        const guestCount = isBooked && booking ? getBookingGuestCount(booking) : 1;
        const guestText = `${guestCount} Guest${guestCount > 1 ? 's' : ''}`;

        if (isBooked && booking) {
          const acBed = `${booking.acType||'N/A'} · ${booking.bedType||'N/A'}`;
          const meals = booking.meals && booking.meals !== 'None' ? ` · 🍽️ ${escapeHtml(booking.meals)}` : '';
          const src = booking.source || '';
          cellContent = `
            <div class="cal-cell-info">
              <div class="cal-cell-name">
                <span class="cal-name-text">${escapeHtml(booking.guestName)}</span>
                ${occasionBadge}
              </div>
              <div class="cal-cell-sub">${src ? escapeHtml(src) + ' · ' : ''}${escapeHtml(acBed)}${meals}</div>
            </div>
            <span class="cal-guest-badge" title="${guestText}">👥 ${guestCount}</span>
          `;
        }
        if (isToday && !isBooked) {
          cellContent += `<span class="cal-today-badge">Today</span>`;
        }
        const recGuestTooltip = isBooked ? ` (${guestCount} guest${guestCount>1?'s':''})` : '';
        html += `
          <div
            class="${cellClass}"
            data-room="${room}"
            data-date="${dateStr}"
            data-booking-id="${booking?.id || ''}"
            title="${isBooked ? `${escapeHtml(booking.guestName)}${recGuestTooltip} · Room ${room}` : `Room ${room} · ${dateStr}`}"
          >
            ${cellContent}
          </div>
        `;
      }
    });
  });

  html += `</div>`;
  container.innerHTML = html;

  // Bind cell clicks
  container.querySelectorAll('.cal-cell').forEach(cell => {
    cell.addEventListener('click', () => handleCellClick(cell));
  });
}

function handleCellClick(cell) {
  const room = parseInt(cell.dataset.room);
  const date = cell.dataset.date;
  const bookingId = cell.dataset.bookingId;

  if (bookingId) {
    // Find booking
    const booking = allBookings.find(b => b.id === bookingId);
    if (!booking) return;

    if (isAdmin) {
      showAdminBookingModal(booking);
    } else {
      openBookingModal({
        booking,
        allBookings,
        onSaved: () => {} // real-time listener will refresh
      });
    }
  } else {
    if (isAdmin) {
      showToast('Admins can view & delete bookings only', 'info');
      return;
    }
    // New booking
    openBookingModal({
      defaultRoom: room,
      defaultDate: date,
      allBookings,
      onSaved: () => {}
    });
  }
}

function showAdminBookingModal(booking) {
  document.querySelector('#admin-booking-view')?.remove();

  const nights = Math.round(
    (new Date(booking.checkOut?.toDate ? booking.checkOut.toDate() : booking.checkOut) -
     new Date(booking.checkIn?.toDate ? booking.checkIn.toDate() : booking.checkIn)) / 86400000
  );
  const guestCount = getBookingGuestCount(booking);

  // Detect related bookings for the same guest on overlapping dates
  const bCi = booking.checkIn?.toDate ? booking.checkIn.toDate() : new Date(booking.checkIn);
  const bCo = booking.checkOut?.toDate ? booking.checkOut.toDate() : new Date(booking.checkOut);
  const related = (allBookings || []).filter(other => {
    if (!other || other.id === booking.id || other.status === 'cancelled') return false;
    const matchPhone = booking.phone && other.phone && String(booking.phone).trim() === String(other.phone).trim();
    const matchName = booking.guestName && other.guestName && booking.guestName.toLowerCase().trim() === other.guestName.toLowerCase().trim();
    if (!matchPhone && !matchName) return false;
    const oCi = other.checkIn?.toDate ? other.checkIn.toDate() : new Date(other.checkIn);
    const oCo = other.checkOut?.toDate ? other.checkOut.toDate() : new Date(other.checkOut);
    return (bCi < oCo && bCo > oCi);
  });
  const groupBookings = related.length > 0 ? [booking, ...related] : null;

  const html = `
    <div class="modal-overlay" id="admin-booking-view">
      <div class="modal">
        <div class="modal-header">
          <h2 class="modal-title">📋 Booking Details</h2>
          <button class="modal-close" id="abv-close">✕</button>
        </div>
        <div class="modal-body">
          ${groupBookings ? `
          <div style="margin-bottom:14px; padding:8px 12px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; font-size:0.82rem; color:#1e40af; display:flex; justify-content:space-between; align-items:center; gap:8px">
            <span>🏨 <strong>Multi-room booking:</strong> ${groupBookings.length} rooms booked by this guest (Rooms ${groupBookings.map(x=>x.roomNumber).sort().join(', ')}).</span>
          </div>` : ''}
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:20px">
            ${infoRow('Guest', escapeHtml(booking.guestName))}
            ${infoRow('Guests', `👥 ${guestCount} Guest${guestCount > 1 ? 's' : ''}`)}
            ${infoRow('Phone', escapeHtml(booking.phone))}
            ${infoRow('Room', `Room ${booking.roomNumber}`)}
            ${infoRow('Check-In', formatDate(booking.checkIn, true))}
            ${infoRow('Check-Out', formatDate(booking.checkOut, true))}
            ${infoRow('Nights', `${nights} night${nights>1?'s':''}`)}
            ${infoRow('Bed Type', escapeHtml(booking.bedType))}
            ${infoRow('AC', escapeHtml(booking.acType))}
            ${infoRow('Meals', escapeHtml(booking.meals))}
            ${infoRow('Source', escapeHtml(booking.source || 'Direct'))}
            ${infoRow('Full Price', `LKR ${Number(booking.fullPrice||0).toLocaleString()}`)}
            ${infoRow('Advance', `LKR ${getBookingPaid(booking).toLocaleString()}`)}
            ${infoRow('Remaining', `LKR ${Math.max(0, (Number(booking.fullPrice)||0) - (Number(booking.discountAmount)||0) - getBookingPaid(booking)).toLocaleString()}`)}
            ${booking.specialBirthday ? infoRow('🎂 Birthday', booking.birthdayDate ? new Date(booking.birthdayDate).toLocaleDateString('en-LK', {day:'numeric',month:'long',year:'numeric'}) : 'Date not set') : ''}
            ${booking.specialAnniversary ? infoRow('💑 Anniversary', booking.anniversaryDate ? new Date(booking.anniversaryDate).toLocaleDateString('en-LK', {day:'numeric',month:'long',year:'numeric'}) : 'Date not set') : ''}
            ${booking.passportNumber ? infoRow('Passport', escapeHtml(booking.passportNumber)) : ''}
            ${booking.companyName ? infoRow('Company', escapeHtml(booking.companyName)) : ''}
          </div>
          ${booking.additionalGuests?.length ? `
            <div class="section-title">Additional Guests</div>
            ${booking.additionalGuests.map(g => `<div style="font-size:0.85rem;margin-bottom:4px">👤 ${escapeHtml(g.name)} ${g.passport ? '— '+escapeHtml(g.passport) : ''}</div>`).join('')}
          ` : ''}
          ${booking.extraCharges?.length ? `
            <div class="section-title" style="margin-top:14px">✨ Extra Charges</div>
            ${booking.extraCharges.map(ec => `
              <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:4px; padding:2px 0">
                <span>➕ ${escapeHtml(ec.details || 'Extra Service')}${ec.isMeal ? ' <span style="font-size:0.75rem; color:var(--clr-accent)">(Meal + 10% SC)</span>' : ''}</span>
                <span style="font-weight:600">LKR ${Number(ec.amount||0).toLocaleString()}</span>
              </div>
            `).join('')}
            ${(() => {
              const sc = booking.serviceChargeTotal !== undefined
                ? Number(booking.serviceChargeTotal)
                : booking.extraCharges.reduce((sum, ec) => sum + (ec.isMeal ? (Number(ec.serviceCharge) || (Number(ec.amount || 0) * 0.10)) : 0), 0);
              return sc > 0 ? `
                <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-top:6px; padding-top:4px; border-top:1px dashed var(--clr-border); color:var(--clr-accent)">
                  <span>🍽️ Service Charge (10% on Meals):</span>
                  <span style="font-weight:700">+ LKR ${sc.toLocaleString()}</span>
                </div>
              ` : '';
            })()}
          ` : ''}
          ${booking.notes ? `<div style="margin-top:12px;padding:10px;background:var(--clr-surface);border-radius:6px;font-size:0.85rem;color:var(--clr-text-muted)">📝 ${escapeHtml(booking.notes)}</div>` : ''}
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" id="abv-close-2">Close</button>
          ${groupBookings ? `
            <button class="btn btn-primary" id="abv-print-combined-btn" style="display:inline-flex;align-items:center;gap:6px">
              🏨 Print Combined Bill (${groupBookings.length} Rooms)
            </button>
          ` : ''}
          <button class="btn btn-secondary" id="abv-print-btn" style="display:inline-flex;align-items:center;gap:6px">🖨️ Print Single Bill</button>
          <button class="btn btn-danger" id="abv-delete-btn">🗑 Delete Booking</button>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', html);

  const closeAdminView = () => document.getElementById('admin-booking-view')?.remove();
  document.getElementById('abv-close')?.addEventListener('click', closeAdminView);
  document.getElementById('abv-close-2')?.addEventListener('click', closeAdminView);
  document.getElementById('abv-print-btn')?.addEventListener('click', () => {
    openPrintBill(booking, allBookings);
  });
  document.getElementById('abv-print-combined-btn')?.addEventListener('click', () => {
    if (groupBookings) openConsolidatedPrintBill(groupBookings);
  });
  document.getElementById('admin-booking-view')?.addEventListener('click', e => {
    if (e.target.id === 'admin-booking-view') closeAdminView();
  });



  document.getElementById('abv-delete-btn')?.addEventListener('click', async () => {
    if (!confirm(`Delete booking for "${booking.guestName}"? Its linked Cashier payments will also be removed. This is permanent.`)) return;
    showSpinner();
    try {
      await deleteBooking(booking.id);
      showToast('Booking deleted', 'info');
      hideSpinner();
      closeAdminView();
    } catch (err) {
      hideSpinner();
      showToast('Failed: ' + err.message, 'error');
    }
  });
}

function infoRow(label, value) {
  return `
    <div>
      <div style="font-size:0.72rem;color:var(--clr-text-muted);font-weight:600;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:2px">${label}</div>
      <div style="font-size:0.9rem;font-weight:600;color:var(--clr-text)">${value || '—'}</div>
    </div>
  `;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
