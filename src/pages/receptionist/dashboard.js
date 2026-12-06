// src/pages/receptionist/dashboard.js — Receptionist panel shell
import { renderSidebar, renderMobileHeader, bindMobileHeader, setActiveNav } from '../../components/sidebar.js';
import { renderCalendarPage } from './calendarPage.js';
import { renderMyBookingsPage } from './myBookingsPage.js';
import { renderPricingPage, destroyPricingPage } from './pricingPage.js';
import { renderUtilityBillsPage, destroyUtilityBillsPage } from './utilityBillsPage.js';
import { renderEmployeePage, destroyEmployeePage } from './employeePage.js';
import { renderCommissionPage, destroyCommissionPage } from './commissionPage.js';
import { renderLaundryPage, destroyLaundryPage } from '../laundryPage.js';
import { renderCashierPage, destroyCashierPage } from '../cashierPage.js';

let currentPage = 'calendar';
let userData = null;
let unsubPage = null;

export function renderReceptionistDashboard(user, userProfile) {
  userData = userProfile || { name: user.email?.split('@')[0] || 'Receptionist' };
  const userName = userData.name || user.email?.split('@')[0] || 'Receptionist';

  renderShell('calendar', userName);
  loadPage('calendar');
}

function renderShell(page, userName) {
  const app = document.getElementById('app');

  const sidebar = renderSidebar('receptionist', page, navigateTo, userName);

  app.innerHTML = `
    ${renderMobileHeader('Blue Cove Reception')}
    ${sidebar.html}
    <main class="main-content" id="main-content">
      <div id="page-container"></div>
    </main>
  `;

  sidebar.bindEvents();
  bindMobileHeader();
}

function navigateTo(page) {
  if (page === currentPage) return;
  currentPage = page;
  setActiveNav(page);
  loadPage(page);
}

function loadPage(page) {
  const container = document.getElementById('page-container');
  if (!container) return;

  // Destroy old subscriptions if any
  if (unsubPage && typeof unsubPage === 'function') { unsubPage(); unsubPage = null; }
  if (currentPage !== 'employees') destroyEmployeePage();
  if (currentPage !== 'commission') destroyCommissionPage();
  if (currentPage !== 'laundry') destroyLaundryPage();
  if (page !== 'cashier') destroyCashierPage();

  currentPage = page;

  if (page === 'calendar') {
    destroyPricingPage();
    renderCalendarPage(container);
  } else if (page === 'bookings') {
    destroyPricingPage();
    if (currentPage === 'utilitybills') destroyUtilityBillsPage();
    renderMyBookingsPage(container);
  } else if (page === 'cashier') {
    destroyPricingPage();
    destroyUtilityBillsPage();
    renderCashierPage(container);
  } else if (page === 'laundry') {
    destroyPricingPage();
    if (currentPage === 'utilitybills') destroyUtilityBillsPage();
    renderLaundryPage(container, { isAdmin: false });
  } else if (page === 'pricing') {
    if (currentPage === 'utilitybills') destroyUtilityBillsPage();
    renderPricingPage(container);
  } else if (page === 'utilitybills') {
    destroyPricingPage();
    if (currentPage === 'employees') destroyEmployeePage();
    renderUtilityBillsPage(container);
  } else if (page === 'employees') {
    destroyPricingPage();
    if (currentPage === 'utilitybills') destroyUtilityBillsPage();
    renderEmployeePage(container);
  } else if (page === 'commission') {
    destroyPricingPage();
    if (currentPage === 'utilitybills') destroyUtilityBillsPage();
    if (currentPage === 'employees') destroyEmployeePage();
    renderCommissionPage(container);
  }
}
