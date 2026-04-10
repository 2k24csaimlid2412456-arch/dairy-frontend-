// ═══════════════════════════════════════════════════
//  MILK DAIRY MANAGEMENT SYSTEM — Core JS
//  Connected to: https://dairy-backend-fk76.onrender.com
// ═══════════════════════════════════════════════════

// ─── BACKEND URL ───
const API_URL = "https://dairy-backend-fk76.onrender.com";

const DB = {
  get: (key) => { try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; } },
  set: (key, val) => localStorage.setItem(key, JSON.stringify(val)),
  delete: (key) => localStorage.removeItem(key),
};

// ─── DYNAMIC RATE CARD ───
function getDefaultRateCard() {
  return [
    { id: 'r1', label: '≥ 6.0%',       minFat: 6.0,  maxFat: 99,   rate: 34 },
    { id: 'r2', label: '5.0% – 5.9%',  minFat: 5.0,  maxFat: 5.99, rate: 32 },
    { id: 'r3', label: '4.0% – 4.9%',  minFat: 4.0,  maxFat: 4.99, rate: 30 },
    { id: 'r4', label: '3.5% – 3.9%',  minFat: 3.5,  maxFat: 3.99, rate: 28 },
    { id: 'r5', label: 'Below 3.5%',   minFat: 0,    maxFat: 3.49, rate: 25 },
  ];
}

function getRateCard() { return DB.get('rateCard') || getDefaultRateCard(); }
function saveRateCard(card) { DB.set('rateCard', card); }

function calcRate(fat) {
  const card = getRateCard();
  const match = card.find(r => fat >= r.minFat && fat <= r.maxFat);
  return match ? match.rate : 25;
}

// ─── AUTH ───
function getSession() { return DB.get('session'); }
function getToken()   { return DB.get('token'); }
function setSession(user, token) { DB.set('session', user); DB.set('token', token); }
function clearSession() { DB.delete('session'); DB.delete('token'); }

function requireAuth(role) {
  const s = getSession();
  if (!s) { window.location.href = '../index.html'; return null; }
  if (role && s.role !== role) {
    if (s.role === 'owner') window.location.href = '../pages/owner-dashboard.html';
    else window.location.href = '../pages/customer-dashboard.html';
    return null;
  }
  return s;
}

// ─── LOGIN — calls real backend ───
async function login(username, password) {
  try {
    const formData = new URLSearchParams();
    formData.append('username', username);
    formData.append('password', password);

    const res = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const user = data.user;
    const session = {
      id:         user.id,
      name:       user.name,
      role:       user.role,
      phone:      user.phone,
      village:    user.village,
      customerId: user.id || null,
    };
     DB.set('session', session);
    DB.set('token', data.access_token);
    return session;
  } catch (err) {
    console.error('Login error:', err);
    return null;
  }
}

function logout() {
  clearSession();
  window.location.href = '../index.html';
}

// ─── API HELPER — authenticated fetch ───
async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (res.status === 401) { clearSession(); window.location.href = '../index.html'; return null; }
  if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'API error'); }
  return res.json();
}

// ─── OTP / FORGOT PASSWORD — calls real backend ───
async function sendOTP(phone) {
  try {
    const data = await apiFetch(`/api/auth/forgot-password`, {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
    // Backend returns a reset token (demo shows OTP)
    const otp = data.otp || data.demo_otp || '------';
    DB.set('pendingOTP', { phone, otp, userId: data.user_id });
    return { success: true, otp, userName: data.name };
  } catch (err) {
    return { success: false, msg: err.message || 'No account found with this phone number.' };
  }
}

async function verifyOTP(phone, enteredOTP) {
  try {
    const pending = DB.get('pendingOTP');
    if (!pending) return { success: false, msg: 'No OTP requested. Please request again.' };
    const data = await apiFetch(`/api/auth/verify-otp`, {
      method: 'POST',
      body: JSON.stringify({ phone, otp: enteredOTP }),
    });
    return { success: true, userId: data.user_id, resetToken: data.reset_token };
  } catch (err) {
    return { success: false, msg: err.message || 'Incorrect OTP. Please try again.' };
  }
}

async function resetPassword(userId, newPassword) {
  try {
    const pending = DB.get('pendingOTP');
    await apiFetch(`/api/auth/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, new_password: newPassword }),
    });
    DB.delete('pendingOTP');
    return true;
  } catch { return false; }
}

// ─── DATA HELPERS — fetch from backend ───
async function getCustomers() {
  try { return await apiFetch('/api/customers') || []; }
  catch { return DB.get('customers') || []; }
}

async function getRecords(params = {}) {
  try {
    const query = new URLSearchParams(params).toString();
    return await apiFetch(`/api/milk-entries${query ? '?' + query : ''}`) || [];
  } catch { return DB.get('records') || []; }
}

async function saveRecord(rec) {
  try {
    if (rec.id) {
      return await apiFetch(`/api/milk-entries/${rec.id}`, { method: 'PUT', body: JSON.stringify(rec) });
    } else {
      return await apiFetch(`/api/milk-entries`, { method: 'POST', body: JSON.stringify(rec) });
    }
  } catch (err) { console.error('Save record error:', err); }
}

async function deleteRecord(id) {
  try { await apiFetch(`/api/milk-entries/${id}`, { method: 'DELETE' }); }
  catch (err) { console.error('Delete record error:', err); }
}

async function getTodayStats() {
  try { return await apiFetch('/api/stats/today') || {}; }
  catch { return {}; }
}

async function getCustomerStats(customerId, days = 30) {
  try { return await apiFetch(`/api/stats/customer/${customerId}?days=${days}`) || {}; }
  catch { return { totalQty: 0, avgQty: 0, avgFat: 0, totalAmount: 0, days: 0 }; }
}

function genId() { return 'R' + Date.now() + Math.random().toString(36).substr(2, 4).toUpperCase(); }

// ─── DATE HELPERS ───
function formatDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
function todayStr() { return new Date().toISOString().split('T')[0]; }

// ─── UI HELPERS ───
function toast(msg, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const t = document.createElement('div');
  t.className = `toast${type === 'error' ? ' error' : ''}`;
  t.innerHTML = `<span>${type === 'success' ? '✅' : '❌'}</span> ${msg}`;
  container.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

function openModal(id)  { document.getElementById(id)?.classList.add('open'); }
function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }

function fatClass(fat) {
  if (fat >= 5.0) return 'fat-good';
  if (fat >= 3.5) return 'fat-ok';
  return 'fat-low';
}
function fatBadge(fat) {
  if (fat >= 5.0) return 'badge-green';
  if (fat >= 3.5) return 'badge-amber';
  return 'badge-red';
}
function fatLabel(fat) {
  if (fat >= 5.0) return 'Excellent';
  if (fat >= 3.5) return 'Good';
  return 'Low';
}

function renderFatBar(fat) {
  const pct = Math.min((fat / 8) * 100, 100);
  return `<div class="fat-bar">
    <span>${fat}%</span>
    <div class="fat-track"><div class="fat-fill ${fatClass(fat)}" style="width:${pct}%"></div></div>
    <span class="badge ${fatBadge(fat)}">${fatLabel(fat)}</span>
  </div>`;
}
