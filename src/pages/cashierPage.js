import { icon } from '../components/icons.js';
import { subscribeBookings } from '../services/bookingService.js';
import { recordCashierExpense, recordCashierPayment } from '../services/cashierService.js';
import { bindCashierReport, renderCashierReport, renderCashierTransactions } from './cashierReport.js';
import { formatDate } from '../utils/dateHelpers.js';
import { showToast } from '../utils/toast.js';

let cleanup;

export function destroyCashierPage() {
  cleanup?.();
  cleanup = undefined;
}

export function renderCashierPage(container, { isAdmin = false } = {}) {
  destroyCashierPage();

  container.innerHTML = `
    <div class="page-header">
      <h1 class="page-title">${icon('credit-card')} Cashier</h1>
    </div>
    <div class="cashier-content">
      ${renderCashierReport(isAdmin)}
      <div class="cashier-grid">
        <form class="card cashier-form" id="cashier-payment">
          <h2>Add customer payment</h2>
          <div class="form-group">
            <label class="form-label" for="cashier-booking">Customer and room</label>
            <select class="form-control" id="cashier-booking" name="booking" required disabled>
              <option value="">Loading customers…</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="cashier-method">Payment method</label>
            <select class="form-control" id="cashier-method" name="method" required>
              <option value="">Select a method</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
          ${renderAmountField('payment')}
          <button class="btn btn-primary" type="submit" disabled>Add payment</button>
        </form>
        <form class="card cashier-form" id="cashier-expense">
          <h2>Pay a bill from cash</h2>
          <div class="form-group">
            <label class="form-label" for="cashier-description">Description</label>
            <input class="form-control" id="cashier-description" name="description" maxlength="300" required>
          </div>
          ${renderAmountField('expense')}
          <button class="btn btn-primary" type="submit">Record cash payment</button>
        </form>
      </div>
      ${renderCashierTransactions()}
    </div>`;

  const payment = container.querySelector('#cashier-payment');
  const expense = container.querySelector('#cashier-expense');
  const bookingSelect = payment.elements.booking;
  const paymentButton = payment.querySelector('button');
  let bookings = [];
  let paymentPending = false;
  let active = true;

  const stopBookings = subscribeBookings(items => {
    bookings = items;
    const selected = bookingSelect.value;
    bookingSelect.replaceChildren(new Option(items.length ? 'Select a customer' : 'No active bookings', ''));
    for (const booking of items) {
      const number = booking.bookingNumber ? ` · Booking #${booking.bookingNumber}` : '';
      const stay = [booking.checkIn, booking.checkOut]
        .filter(Boolean).map(date => formatDate(date, true)).join(' to ');
      bookingSelect.add(new Option(
        `${booking.guestName} · Room ${booking.roomNumber}${stay ? ` · ${stay}` : ''}${number}`,
        booking.id
      ));
    }
    if (items.some(booking => booking.id === selected)) bookingSelect.value = selected;
    bookingSelect.disabled = items.length === 0;
    paymentButton.disabled = paymentPending || items.length === 0;
  }, () => {
    bookings = [];
    bookingSelect.replaceChildren(new Option('Could not load customers', ''));
    bookingSelect.disabled = true;
    paymentButton.disabled = true;
  });

  const stopReport = bindCashierReport(container, isAdmin);

  bindForm(payment, data => recordCashierPayment(
    bookings.find(booking => booking.id === data.get('booking')),
    data.get('method'),
    data.get('amount')
  ), 'Customer payment recorded.', pending => {
    paymentPending = pending;
    paymentButton.disabled = pending || bookings.length === 0;
  });

  bindForm(expense, data => recordCashierExpense(data.get('description'), data.get('amount')),
    'Cash expense recorded.');

  cleanup = () => {
    active = false;
    stopBookings();
    stopReport();
  };

  function bindForm(form, save, successMessage, setPending) {
    const button = form.querySelector('button');
    const updatePending = setPending || (pending => { button.disabled = pending; });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (button.disabled) return;

      const data = new FormData(form);
      updatePending(true);
      try {
        await save(data);
        if (!active) return;
        form.reset();
        showToast(successMessage, 'success');
      } catch (error) {
        console.error('Cashier transaction save failed:', error.code || error.message);
        if (active) showToast(cashierSaveError(error), 'error');
      } finally {
        updatePending(false);
      }
    });
  }
}

function cashierSaveError(error) {
  if (error.code === 'permission-denied') {
    return 'Cashier write was denied. Ask an administrator to check the deployed Firestore rules.';
  }
  if (error.code === 'unavailable') {
    return 'Cashier could not reach Firestore. Check your connection and try again.';
  }
  return error.code ? 'Could not save the cashier transaction.' : error.message;
}

function renderAmountField(type) {
  return `
    <div class="form-group">
      <label class="form-label" for="cashier-${type}-amount">Amount (LKR)</label>
      <input class="form-control" id="cashier-${type}-amount" name="amount"
        type="number" min="0.01" step="0.01" required>
    </div>`;
}
