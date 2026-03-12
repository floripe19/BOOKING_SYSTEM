// ============================================================
// FIREBASE CONFIGURATION
// Replace with your actual Firebase project config
// ============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, collection, doc, addDoc, getDocs, getDoc,
  updateDoc, deleteDoc, query, orderBy, where, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// 🔥 REPLACE THIS WITH YOUR FIREBASE CONFIG
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ============================================================
// GLOBAL STATE
// ============================================================
let currentAdmin = null;
let scheduleSlotCount = 0;
let allBookings = [];
let currentBookingFilter = 'all';

// ============================================================
// PAGE NAVIGATION
// ============================================================
function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(pageId).classList.add('active');
  window.scrollTo(0, 0);

  if (pageId === 'page-home') loadPublicSchedules();
  if (pageId === 'page-booking') initBookingForm();
  if (pageId === 'page-admin') loadAdminData();
}

window.showPage = showPage;

// ============================================================
// AUTH STATE
// ============================================================
onAuthStateChanged(auth, (user) => {
  currentAdmin = user;
  if (user) {
    document.getElementById('admin-user-label').textContent = user.email;
  }
});

// ============================================================
// HOME — PUBLIC SCHEDULES
// ============================================================
async function loadPublicSchedules() {
  const grid = document.getElementById('schedule-grid');
  grid.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading schedules…</p></div>';

  try {
    const q = query(collection(db, 'schedules'), orderBy('date', 'asc'));
    const snap = await getDocs(q);
    const schedules = [];
    snap.forEach(d => schedules.push({ id: d.id, ...d.data() }));

    // Filter to upcoming/available
    const today = new Date(); today.setHours(0,0,0,0);
    const upcoming = schedules.filter(s => {
      const d = s.date?.toDate ? s.date.toDate() : new Date(s.date);
      return d >= today;
    });

    // Update hero count
    document.getElementById('hero-bus-count').textContent = upcoming.length;

    if (upcoming.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <h3>No schedules available</h3>
          <p>Check back soon for upcoming tour slots.</p>
        </div>`;
      return;
    }

    grid.innerHTML = upcoming.map(s => {
      const d = s.date?.toDate ? s.date.toDate() : new Date(s.date);
      const dateStr = d.toLocaleDateString('en-US', { weekday:'short', month:'long', day:'numeric', year:'numeric' });
      const avail = s.availability || 'available';
      const badgeClass = avail === 'available' ? 'badge-available' : avail === 'limited' ? 'badge-limited' : 'badge-full';
      const badgeText = avail === 'available' ? 'Available' : avail === 'limited' ? 'Limited' : 'Full';
      return `
        <div class="schedule-card">
          <div class="schedule-card-header">
            <span class="schedule-date">${dateStr}</span>
            <span class="schedule-badge ${badgeClass}">${badgeText}</span>
          </div>
          <div class="schedule-route">${s.route || 'Route TBA'}</div>
          <div class="schedule-meta">
            <span>🚌 ${s.busCount || 1} bus${(s.busCount||1) > 1 ? 'es' : ''}</span>
            <span>⏰ Departs ${s.departureTime || 'TBA'}</span>
          </div>
        </div>`;
    }).join('');
  } catch (err) {
    console.error(err);
    grid.innerHTML = '<div class="empty-state"><h3>Could not load schedules</h3><p>Please try again later.</p></div>';
  }
}

// ============================================================
// BOOKING FORM
// ============================================================
function initBookingForm() {
  goToStep(1);
  // Reset fields
  ['b-name','b-contact','b-email','b-course-year','b-students','b-subject','b-instructor','b-reason'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('schedules-container').innerHTML = '';
  scheduleSlotCount = 0;
  addScheduleSlot();
  updateAddScheduleButton();
}

window.initBookingForm = initBookingForm;

function goToStep(n) {
  document.querySelectorAll('.booking-step').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.step').forEach(s => { s.classList.remove('active','done'); });

  document.getElementById(`booking-step-${n}`).classList.add('active');
  for (let i = 1; i <= 3; i++) {
    const ind = document.getElementById(`step-${i}-indicator`);
    if (i < n) ind.classList.add('done');
    else if (i === n) ind.classList.add('active');
  }
}
window.goToStep = goToStep;

function goToStep2() {
  if (!validateStep1()) return;
  goToStep(2);
}
window.goToStep2 = goToStep2;

function goToStep3() {
  if (!validateStep2()) return;
  buildReview();
  goToStep(3);
}
window.goToStep3 = goToStep3;

function validateStep1() {
  const fields = [
    { id: 'b-name', label: 'Name' },
    { id: 'b-contact', label: 'Contact' },
    { id: 'b-email', label: 'Email' },
    { id: 'b-course-year', label: 'Course & Year' },
    { id: 'b-students', label: 'Number of Students' },
    { id: 'b-subject', label: 'Subject/Course Program' },
    { id: 'b-instructor', label: 'Instructor' },
    { id: 'b-reason', label: 'Reason for Tour' }
  ];
  for (const f of fields) {
    const el = document.getElementById(f.id);
    if (!el.value.trim()) {
      showToast(`Please fill in: ${f.label}`, 'error');
      el.focus();
      return false;
    }
  }
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(document.getElementById('b-email').value)) {
    showToast('Please enter a valid email address', 'error');
    return false;
  }
  return true;
}

function validateStep2() {
  const slots = document.querySelectorAll('.schedule-slot');
  if (slots.length === 0) {
    showToast('Please add at least one schedule slot', 'error');
    return false;
  }
  for (const slot of slots) {
    const idx = slot.dataset.index;
    const required = [
      { id: `s-departure-${idx}`, label: 'Point of Departure' },
      { id: `s-destination-${idx}`, label: 'Destination' },
      { id: `s-date-${idx}`, label: 'Trip Date' },
      { id: `s-dep-time-${idx}`, label: 'Departure Time' },
      { id: `s-pickup-time-${idx}`, label: 'Pick-up Time' },
      { id: `s-pickup-place-${idx}`, label: 'Pick-up Place' }
    ];
    for (const f of required) {
      const el = document.getElementById(f.id);
      if (!el || !el.value.trim()) {
        showToast(`Please fill in: ${f.label} (Schedule ${idx})`, 'error');
        if (el) el.focus();
        return false;
      }
    }
  }
  return true;
}

function addScheduleSlot() {
  const container = document.getElementById('schedules-container');
  const existing = container.querySelectorAll('.schedule-slot').length;
  if (existing >= 3) return;

  scheduleSlotCount++;
  const idx = scheduleSlotCount;
  const slot = document.createElement('div');
  slot.className = 'schedule-slot';
  slot.dataset.index = idx;
  slot.innerHTML = `
    <div class="schedule-slot-header">
      <span class="slot-title">Schedule #${idx}</span>
      ${idx > 1 ? `<button class="btn-remove-slot" onclick="removeSlot(${idx})">✕ Remove</button>` : ''}
    </div>
    <div class="form-grid">
      <div class="form-group">
        <label>Point of Departure <span class="req">*</span></label>
        <input type="text" id="s-departure-${idx}" placeholder="e.g. School Main Gate"/>
      </div>
      <div class="form-group">
        <label>Destination <span class="req">*</span></label>
        <input type="text" id="s-destination-${idx}" placeholder="e.g. Rizal Park, Manila"/>
      </div>
      <div class="form-group">
        <label>Trip Date <span class="req">*</span></label>
        <input type="date" id="s-date-${idx}" min="${new Date().toISOString().split('T')[0]}"/>
      </div>
      <div class="form-group">
        <label>Departure Time <span class="req">*</span></label>
        <input type="time" id="s-dep-time-${idx}"/>
      </div>
      <div class="form-group">
        <label>Pick-up Time <span class="req">*</span></label>
        <input type="time" id="s-pickup-time-${idx}"/>
      </div>
      <div class="form-group">
        <label>Pick-up Place <span class="req">*</span></label>
        <input type="text" id="s-pickup-place-${idx}" placeholder="e.g. Main Gate, Covered Court"/>
      </div>
    </div>`;
  container.appendChild(slot);
  updateAddScheduleButton();
}

window.addScheduleSlot = addScheduleSlot;

function removeSlot(idx) {
  const slot = document.querySelector(`.schedule-slot[data-index="${idx}"]`);
  if (slot) slot.remove();
  updateAddScheduleButton();
}
window.removeSlot = removeSlot;

function updateAddScheduleButton() {
  const btn = document.getElementById('btn-add-sched');
  const count = document.querySelectorAll('.schedule-slot').length;
  if (btn) {
    btn.disabled = count >= 3;
    btn.textContent = count >= 3 ? '✓ Maximum 3 Schedules Reached' : '+ Add Another Schedule';
    if (count < 3) {
      btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg> Add Another Schedule`;
    }
  }
}

function buildReview() {
  const name = document.getElementById('b-name').value;
  const contact = document.getElementById('b-contact').value;
  const email = document.getElementById('b-email').value;
  const courseYear = document.getElementById('b-course-year').value;
  const students = document.getElementById('b-students').value;
  const subject = document.getElementById('b-subject').value;
  const instructor = document.getElementById('b-instructor').value;
  const reason = document.getElementById('b-reason').value;

  const slots = document.querySelectorAll('.schedule-slot');
  const schedulesHtml = Array.from(slots).map(slot => {
    const i = slot.dataset.index;
    const dep = document.getElementById(`s-departure-${i}`)?.value || '';
    const dest = document.getElementById(`s-destination-${i}`)?.value || '';
    const date = document.getElementById(`s-date-${i}`)?.value || '';
    const depTime = document.getElementById(`s-dep-time-${i}`)?.value || '';
    const pickupTime = document.getElementById(`s-pickup-time-${i}`)?.value || '';
    const pickupPlace = document.getElementById(`s-pickup-place-${i}`)?.value || '';
    return `
      <div class="review-schedule">
        <h5>Schedule #${i}</h5>
        <div class="review-grid">
          <div class="review-field"><label>From</label><p>${dep}</p></div>
          <div class="review-field"><label>To</label><p>${dest}</p></div>
          <div class="review-field"><label>Date</label><p>${date}</p></div>
          <div class="review-field"><label>Departure Time</label><p>${depTime}</p></div>
          <div class="review-field"><label>Pick-up Time</label><p>${pickupTime}</p></div>
          <div class="review-field"><label>Pick-up Place</label><p>${pickupPlace}</p></div>
        </div>
      </div>`;
  }).join('');

  document.getElementById('review-content').innerHTML = `
    <div class="review-section">
      <div class="review-section-title">Group Information</div>
      <div class="review-grid">
        <div class="review-field"><label>Name</label><p>${name}</p></div>
        <div class="review-field"><label>Email</label><p>${email}</p></div>
        <div class="review-field"><label>Contact</label><p>${contact}</p></div>
        <div class="review-field"><label>Course & Year</label><p>${courseYear}</p></div>
        <div class="review-field"><label>No. of Students</label><p>${students}</p></div>
        <div class="review-field"><label>Instructor</label><p>${instructor}</p></div>
        <div class="review-field full"><label>Subject / Course Program</label><p>${subject}</p></div>
        <div class="review-field full"><label>Reason for Tour</label><p>${reason}</p></div>
      </div>
    </div>
    <div class="review-section">
      <div class="review-section-title">Trip Schedules (${slots.length})</div>
      ${schedulesHtml}
    </div>`;
}

// ============================================================
// SUBMIT BOOKING
// ============================================================
async function submitBooking() {
  const btn = document.getElementById('btn-submit');
  btn.disabled = true;
  btn.textContent = 'Submitting…';

  try {
    const slots = document.querySelectorAll('.schedule-slot');
    const schedules = Array.from(slots).map(slot => {
      const i = slot.dataset.index;
      return {
        departure: document.getElementById(`s-departure-${i}`)?.value || '',
        destination: document.getElementById(`s-destination-${i}`)?.value || '',
        date: document.getElementById(`s-date-${i}`)?.value || '',
        departureTime: document.getElementById(`s-dep-time-${i}`)?.value || '',
        pickupTime: document.getElementById(`s-pickup-time-${i}`)?.value || '',
        pickupPlace: document.getElementById(`s-pickup-place-${i}`)?.value || ''
      };
    });

    const token = 'EDU-' + Math.random().toString(36).substring(2,10).toUpperCase();

    const bookingData = {
      name: document.getElementById('b-name').value,
      contact: document.getElementById('b-contact').value,
      email: document.getElementById('b-email').value,
      courseYear: document.getElementById('b-course-year').value,
      students: document.getElementById('b-students').value,
      subject: document.getElementById('b-subject').value,
      instructor: document.getElementById('b-instructor').value,
      reason: document.getElementById('b-reason').value,
      schedules,
      token,
      status: 'pending',
      assignedBus: '',
      assignedDriver: '',
      adminNotes: '',
      createdAt: serverTimestamp()
    };

    await addDoc(collection(db, 'bookings'), bookingData);

    document.getElementById('booking-token').textContent = token;
    showPage('page-success');
  } catch (err) {
    console.error(err);
    showToast('Submission failed. Please try again.', 'error');
    btn.disabled = false;
    btn.textContent = 'Submit Booking';
  }
}

window.submitBooking = submitBooking;

function showStatusChecker() {
  showPage('page-status');
}
window.showStatusChecker = showStatusChecker;

// ============================================================
// STATUS CHECK
// ============================================================
async function checkStatus() {
  const token = document.getElementById('status-token-input').value.trim().toUpperCase();
  const resultEl = document.getElementById('status-result');
  if (!token) { showToast('Please enter a token', 'error'); return; }

  resultEl.className = 'status-result hidden';
  resultEl.innerHTML = '<div class="spinner" style="margin:0 auto"></div>';
  resultEl.classList.remove('hidden');

  try {
    const q = query(collection(db, 'bookings'), where('token', '==', token));
    const snap = await getDocs(q);

    if (snap.empty) {
      resultEl.className = 'status-result declined';
      resultEl.innerHTML = '<h4>Token Not Found</h4><p>No booking found for this token. Please check and try again.</p>';
      return;
    }

    const data = snap.docs[0].data();
    const status = data.status;
    const statusLabel = { pending: 'Pending Review', accepted: 'Accepted ✓', declined: 'Declined ✗' }[status] || status;
    const statusClass = status;

    resultEl.className = `status-result ${statusClass}`;
    resultEl.innerHTML = `
      <h4>${statusLabel}</h4>
      <p><strong>${data.name}</strong> — ${data.schedules?.[0]?.destination || 'Tour'}</p>
      ${data.assignedBus ? `<p style="margin-top:0.4rem">Bus: ${data.assignedBus} | Driver: ${data.assignedDriver || 'TBA'}</p>` : ''}
      ${data.adminNotes ? `<p style="margin-top:0.4rem;font-style:italic">"${data.adminNotes}"</p>` : ''}`;
  } catch (err) {
    console.error(err);
    resultEl.className = 'status-result declined';
    resultEl.innerHTML = '<h4>Error</h4><p>Could not check status. Try again later.</p>';
  }
}
window.checkStatus = checkStatus;

// ============================================================
// ADMIN AUTH
// ============================================================
async function adminLogin() {
  const email = document.getElementById('admin-email').value.trim();
  const password = document.getElementById('admin-password').value;
  const errEl = document.getElementById('admin-login-error');
  errEl.classList.add('hidden');

  if (!email || !password) { errEl.textContent = 'Please fill in all fields.'; errEl.classList.remove('hidden'); return; }

  try {
    await signInWithEmailAndPassword(auth, email, password);
    showPage('page-admin');
    showToast('Welcome back, Admin!', 'success');
  } catch (err) {
    errEl.textContent = 'Invalid credentials. Please try again.';
    errEl.classList.remove('hidden');
  }
}
window.adminLogin = adminLogin;

async function adminSignup() {
  const name = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const errEl = document.getElementById('admin-signup-error');
  errEl.classList.add('hidden');

  if (!name || !email || !password) { errEl.textContent = 'Please fill in all fields.'; errEl.classList.remove('hidden'); return; }
  if (password.length < 8) { errEl.textContent = 'Password must be at least 8 characters.'; errEl.classList.remove('hidden'); return; }

  try {
    await createUserWithEmailAndPassword(auth, email, password);
    showPage('page-admin');
    showToast('Admin account created!', 'success');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}
window.adminSignup = adminSignup;

async function adminLogout() {
  await signOut(auth);
  currentAdmin = null;
  showPage('page-home');
  showToast('Signed out successfully.');
}
window.adminLogout = adminLogout;

// ============================================================
// ADMIN DASHBOARD
// ============================================================
function showAdminTab(tab) {
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.admin-nav-link').forEach(l => l.classList.remove('active'));
  document.getElementById(`admin-tab-${tab}`).classList.add('active');
  event.currentTarget.classList.add('active');
}
window.showAdminTab = showAdminTab;

async function loadAdminData() {
  if (!currentAdmin) { showPage('page-admin-login'); return; }
  loadAdminBookings();
  loadAdminSchedules();
  loadAdminBuses();
}

// --- BOOKINGS ---
async function loadAdminBookings() {
  const listEl = document.getElementById('bookings-list');
  listEl.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading…</p></div>';

  try {
    const q = query(collection(db, 'bookings'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    allBookings = [];
    snap.forEach(d => allBookings.push({ id: d.id, ...d.data() }));
    renderBookings(currentBookingFilter);
  } catch (err) {
    listEl.innerHTML = '<div class="empty-state"><h3>Failed to load bookings</h3></div>';
  }
}

function renderBookings(filter) {
  currentBookingFilter = filter;
  const listEl = document.getElementById('bookings-list');
  const filtered = filter === 'all' ? allBookings : allBookings.filter(b => b.status === filter);

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="empty-state"><h3>No bookings found</h3><p>No bookings match this filter.</p></div>';
    return;
  }

  listEl.innerHTML = filtered.map(b => {
    const created = b.createdAt?.toDate ? b.createdAt.toDate().toLocaleDateString() : '—';
    return `
      <div class="booking-item">
        <div class="booking-item-left">
          <h4>${b.name}</h4>
          <div class="booking-item-meta">
            <span>📧 ${b.email}</span>
            <span>👥 ${b.students} students</span>
            <span>📅 ${created}</span>
            <span>🔑 ${b.token}</span>
          </div>
        </div>
        <div class="booking-item-right">
          <span class="status-badge ${b.status}">${b.status}</span>
          <button class="btn-view-booking" onclick="openBookingDetail('${b.id}')">View Details</button>
        </div>
      </div>`;
  }).join('');
}

window.filterBookings = (filter, btn) => {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderBookings(filter);
};

async function openBookingDetail(bookingId) {
  const booking = allBookings.find(b => b.id === bookingId);
  if (!booking) return;

  // Load buses for assignment
  let busOptions = '<option value="">Select Bus</option>';
  try {
    const busSnap = await getDocs(collection(db, 'buses'));
    busSnap.forEach(d => { busOptions += `<option value="${d.data().name}">${d.data().name}</option>`; });
  } catch (e) {}

  const schedulesHtml = (booking.schedules || []).map((s, i) => `
    <div class="detail-schedule">
      <h5>Schedule #${i+1}</h5>
      <div class="detail-grid">
        <div class="detail-field"><label>From</label><p>${s.departure}</p></div>
        <div class="detail-field"><label>To</label><p>${s.destination}</p></div>
        <div class="detail-field"><label>Date</label><p>${s.date}</p></div>
        <div class="detail-field"><label>Departs</label><p>${s.departureTime}</p></div>
        <div class="detail-field"><label>Pick-up Time</label><p>${s.pickupTime}</p></div>
        <div class="detail-field"><label>Pick-up Place</label><p>${s.pickupPlace}</p></div>
      </div>
    </div>`).join('');

  document.getElementById('booking-detail-content').innerHTML = `
    <div class="modal-header">
      <h3>Booking: ${booking.token}</h3>
      <button class="btn-close" onclick="closeBookingDetail()">×</button>
    </div>
    <div style="display:flex;gap:0.75rem;align-items:center;margin-bottom:1.5rem">
      <span class="status-badge ${booking.status}">${booking.status}</span>
      <span style="font-size:0.82rem;color:var(--slate)">Submitted by ${booking.name}</span>
    </div>

    <div class="detail-section">
      <div class="detail-section-title">Contact Information</div>
      <div class="detail-grid">
        <div class="detail-field"><label>Name</label><p>${booking.name}</p></div>
        <div class="detail-field"><label>Email</label><p>${booking.email}</p></div>
        <div class="detail-field"><label>Contact</label><p>${booking.contact}</p></div>
        <div class="detail-field"><label>Course & Year</label><p>${booking.courseYear}</p></div>
        <div class="detail-field"><label>No. of Students</label><p>${booking.students}</p></div>
        <div class="detail-field"><label>Instructor</label><p>${booking.instructor}</p></div>
        <div class="detail-field full"><label>Subject / Program</label><p>${booking.subject}</p></div>
        <div class="detail-field full"><label>Reason for Tour</label><p>${booking.reason}</p></div>
      </div>
    </div>

    <div class="detail-section">
      <div class="detail-section-title">Trip Schedules</div>
      ${schedulesHtml}
    </div>

    <div class="assign-section">
      <h4>Admin Assignment</h4>
      <div class="assign-row">
        <div class="form-group">
          <label>Assign Bus</label>
          <select id="assign-bus">
            ${busOptions}
            <option value="${booking.assignedBus||''}" selected>${booking.assignedBus || 'None assigned'}</option>
          </select>
        </div>
        <div class="form-group">
          <label>Driver Name</label>
          <input type="text" id="assign-driver" value="${booking.assignedDriver||''}" placeholder="Driver name"/>
        </div>
      </div>
      <div class="form-group">
        <label>Admin Notes (sent to requester)</label>
        <textarea id="assign-notes" rows="2" placeholder="Optional message…">${booking.adminNotes||''}</textarea>
      </div>
    </div>

    <div class="modal-actions">
      <button class="btn-ghost" onclick="closeBookingDetail()">Cancel</button>
      <button class="btn-ghost" style="color:var(--danger);border-color:rgba(239,68,68,0.3)" onclick="updateBookingStatus('${bookingId}', 'declined')">Decline</button>
      <button class="btn-primary" onclick="updateBookingStatus('${bookingId}', 'accepted')">Accept Booking</button>
    </div>`;

  document.getElementById('modal-booking-detail').classList.remove('hidden');
}
window.openBookingDetail = openBookingDetail;

function closeBookingDetail() {
  document.getElementById('modal-booking-detail').classList.add('hidden');
}
window.closeBookingDetail = closeBookingDetail;

async function updateBookingStatus(bookingId, status) {
  const assignedBus = document.getElementById('assign-bus')?.value || '';
  const assignedDriver = document.getElementById('assign-driver')?.value || '';
  const adminNotes = document.getElementById('assign-notes')?.value || '';

  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      status, assignedBus, assignedDriver, adminNotes,
      updatedAt: serverTimestamp()
    });

    showToast(`Booking ${status}! Notify the requester via email/SMS.`, 'success');
    closeBookingDetail();
    loadAdminBookings();
  } catch (err) {
    showToast('Update failed. Try again.', 'error');
  }
}
window.updateBookingStatus = updateBookingStatus;

// --- SCHEDULES ---
async function loadAdminSchedules() {
  const listEl = document.getElementById('admin-schedules-list');
  listEl.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading…</p></div>';

  try {
    const q = query(collection(db, 'schedules'), orderBy('date', 'asc'));
    const snap = await getDocs(q);
    const schedules = [];
    snap.forEach(d => schedules.push({ id: d.id, ...d.data() }));

    if (schedules.length === 0) {
      listEl.innerHTML = '<div class="empty-state"><h3>No schedules added</h3><p>Click "+ Add Schedule" to create one.</p></div>';
      return;
    }

    listEl.innerHTML = schedules.map(s => {
      const d = s.date?.toDate ? s.date.toDate() : new Date(s.date);
      const dateStr = d.toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
      const avail = s.availability || 'available';
      return `
        <div class="schedule-admin-card">
          <div class="schedule-admin-card-header">
            <div>
              <h4>${dateStr}</h4>
              <p style="font-size:0.82rem;color:var(--slate);margin-top:0.25rem">${s.route || 'Route TBA'}</p>
            </div>
            <div class="card-actions">
              <button class="btn-icon danger" onclick="deleteSchedule('${s.id}')">✕</button>
            </div>
          </div>
          <div class="form-group" style="margin-top:0.5rem">
            <label style="font-size:0.72rem;text-transform:uppercase;letter-spacing:0.05em">Availability</label>
            <select onchange="updateScheduleAvailability('${s.id}', this.value)" style="font-size:0.85rem;padding:0.4rem 0.6rem;border-radius:6px;border:1.5px solid var(--border)">
              <option value="available" ${avail==='available'?'selected':''}>Available</option>
              <option value="limited" ${avail==='limited'?'selected':''}>Limited</option>
              <option value="full" ${avail==='full'?'selected':''}>Full</option>
            </select>
          </div>
          <p style="font-size:0.8rem;color:var(--slate);margin-top:0.5rem">⏰ Departs ${s.departureTime||'TBA'} | 🚌 ${s.busCount||1} bus</p>
        </div>`;
    }).join('');
  } catch (err) {
    listEl.innerHTML = '<div class="empty-state"><h3>Failed to load</h3></div>';
  }
}

async function updateScheduleAvailability(id, val) {
  await updateDoc(doc(db, 'schedules', id), { availability: val });
  showToast('Schedule updated.', 'success');
  loadPublicSchedules();
}
window.updateScheduleAvailability = updateScheduleAvailability;

async function deleteSchedule(id) {
  if (!confirm('Delete this schedule?')) return;
  await deleteDoc(doc(db, 'schedules', id));
  showToast('Schedule deleted.');
  loadAdminSchedules();
  loadPublicSchedules();
}
window.deleteSchedule = deleteSchedule;

function openAddScheduleModal() {
  document.getElementById('modal-content').innerHTML = `
    <div class="modal-header">
      <h3>Add Schedule</h3>
      <button class="btn-close" onclick="closeModal()">×</button>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Date <span class="req">*</span></label>
      <input type="date" id="new-sched-date" min="${new Date().toISOString().split('T')[0]}"/>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Route Description</label>
      <input type="text" id="new-sched-route" placeholder="e.g. School → Rizal Shrine, Batangas"/>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Departure Time</label>
      <input type="time" id="new-sched-dep"/>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Number of Buses</label>
      <input type="number" id="new-sched-buses" min="1" max="10" value="1"/>
    </div>
    <div class="modal-actions">
      <button class="btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn-primary" onclick="saveSchedule()">Save Schedule</button>
    </div>`;
  document.getElementById('modal-overlay').classList.remove('hidden');
}
window.openAddScheduleModal = openAddScheduleModal;

async function saveSchedule() {
  const date = document.getElementById('new-sched-date').value;
  const route = document.getElementById('new-sched-route').value;
  const dep = document.getElementById('new-sched-dep').value;
  const buses = document.getElementById('new-sched-buses').value;
  if (!date) { showToast('Please select a date', 'error'); return; }

  try {
    await addDoc(collection(db, 'schedules'), {
      date: new Date(date), route, departureTime: dep, busCount: parseInt(buses) || 1,
      availability: 'available', createdAt: serverTimestamp()
    });
    showToast('Schedule added!', 'success');
    closeModal();
    loadAdminSchedules();
    loadPublicSchedules();
  } catch (err) {
    showToast('Failed to save schedule', 'error');
  }
}
window.saveSchedule = saveSchedule;

// --- BUSES ---
async function loadAdminBuses() {
  const listEl = document.getElementById('admin-buses-list');
  listEl.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading…</p></div>';

  try {
    const snap = await getDocs(collection(db, 'buses'));
    const buses = [];
    snap.forEach(d => buses.push({ id: d.id, ...d.data() }));

    if (buses.length === 0) {
      listEl.innerHTML = '<div class="empty-state"><h3>No buses registered</h3><p>Click "+ Add Bus" to add one.</p></div>';
      return;
    }

    listEl.innerHTML = buses.map(b => `
      <div class="bus-card-item">
        <div class="bus-card-header">
          <div>
            <h4>🚌 ${b.name}</h4>
            <p style="font-size:0.82rem;color:var(--slate);margin-top:0.2rem">Plate: ${b.plate || '—'}</p>
          </div>
          <div class="card-actions">
            <button class="btn-icon danger" onclick="deleteBus('${b.id}')">✕</button>
          </div>
        </div>
        <p style="font-size:0.82rem;color:var(--slate)">Capacity: ${b.capacity || '—'} seats</p>
        <p style="font-size:0.82rem;color:var(--slate)">Driver: ${b.driver || 'Unassigned'}</p>
      </div>`).join('');
  } catch (err) {
    listEl.innerHTML = '<div class="empty-state"><h3>Failed to load buses</h3></div>';
  }
}

function openAddBusModal() {
  document.getElementById('modal-content').innerHTML = `
    <div class="modal-header">
      <h3>Add Bus</h3>
      <button class="btn-close" onclick="closeModal()">×</button>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Bus Name / Unit No. <span class="req">*</span></label>
      <input type="text" id="new-bus-name" placeholder="e.g. Bus Unit 01"/>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Plate Number</label>
      <input type="text" id="new-bus-plate" placeholder="e.g. ABC 1234"/>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Capacity (seats)</label>
      <input type="number" id="new-bus-capacity" min="1" placeholder="e.g. 45"/>
    </div>
    <div class="form-group" style="margin-bottom:1rem">
      <label>Default Driver</label>
      <input type="text" id="new-bus-driver" placeholder="e.g. Juan Dela Cruz"/>
    </div>
    <div class="modal-actions">
      <button class="btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn-primary" onclick="saveBus()">Save Bus</button>
    </div>`;
  document.getElementById('modal-overlay').classList.remove('hidden');
}
window.openAddBusModal = openAddBusModal;

async function saveBus() {
  const name = document.getElementById('new-bus-name').value.trim();
  if (!name) { showToast('Bus name is required', 'error'); return; }
  try {
    await addDoc(collection(db, 'buses'), {
      name,
      plate: document.getElementById('new-bus-plate').value,
      capacity: document.getElementById('new-bus-capacity').value,
      driver: document.getElementById('new-bus-driver').value,
      createdAt: serverTimestamp()
    });
    showToast('Bus added!', 'success');
    closeModal();
    loadAdminBuses();
  } catch (err) {
    showToast('Failed to save bus', 'error');
  }
}
window.saveBus = saveBus;

async function deleteBus(id) {
  if (!confirm('Delete this bus?')) return;
  await deleteDoc(doc(db, 'buses', id));
  showToast('Bus removed.');
  loadAdminBuses();
}
window.deleteBus = deleteBus;

// ============================================================
// MODAL UTILITIES
// ============================================================
function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}
window.closeModal = closeModal;

// ============================================================
// TOAST NOTIFICATIONS
// ============================================================
function showToast(msg, type = 'info') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  toast.innerHTML = `<span>${icons[type] || 'ℹ'}</span><span>${msg}</span>`;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}
window.showToast = showToast;

// ============================================================
// INIT
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  loadPublicSchedules();
});
