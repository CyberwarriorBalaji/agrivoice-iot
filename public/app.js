let currentUser = JSON.parse(localStorage.getItem('agrivoice_user') || 'null');
let authToken = localStorage.getItem('agrivoice_token') || '';
let cart = JSON.parse(localStorage.getItem('agrivoice_cart') || '[]');
let productsList = [];
let ordersList = [];
let usersList = [];
let latestIot = {
  temperature: 29.2,
  humidity: 64,
  soil_moisture: 52,
  ph: 6.7,
  pump_status: 'AUTO',
  wildlife_detected: false
};
let activeLang = 'en';
let pollInterval = null;
let currentEditContext = null;
let lastSpokenWildlifeAt = 0;

// Guaranteed-load inline SVG fallback (never fails offline or due to hotlink blocking)
const SAFE_SVG_PLACEHOLDER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
      <rect width="600" height="400" fill="#0d3323"/>
      <circle cx="300" cy="175" r="56" fill="#10b981" fill-opacity="0.22"/>
      <text x="300" y="192" font-size="54" text-anchor="middle" fill="#34d399" font-family="Arial">🌾</text>
      <text x="300" y="255" font-size="22" font-weight="bold" text-anchor="middle" fill="#ecfdf5" font-family="Arial">Fresh Farm Produce</text>
    </svg>`
  );

// Distinct, accurate crop imagery matched by crop name
const CROP_IMAGE_LIBRARY = {
  ragi: 'https://images.pexels.com/photos/4110256/pexels-photo-4110256.jpeg?auto=compress&cs=tinysrgb&w=600',
  millet: 'https://images.pexels.com/photos/4110256/pexels-photo-4110256.jpeg?auto=compress&cs=tinysrgb&w=600',
  rice: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=600&q=80',
  tomato: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=600&q=80',
  tomatoes: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=600&q=80',
  onion: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=600&q=80',
  potato: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=600&q=80',
  wheat: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=600&q=80'
};

function getSmartCropImage(crop) {
  const raw = String(crop?.image_url || '').trim();
  if (raw && !raw.includes('Finger_millet_grains.jpg')) {
    return raw;
  }
  const key = String(crop?.name || '').trim().toLowerCase();
  for (const [nameKey, url] of Object.entries(CROP_IMAGE_LIBRARY)) {
    if (key.includes(nameKey)) return url;
  }
  return SAFE_SVG_PLACEHOLDER;
}

const DEFAULT_CROPS = [
  {
    id: 'crop-ragi',
    name: 'ragi',
    price: 30,
    unit: 'kg',
    quantity: 100,
    farmer_name: 'Verified Farmer',
    image_url: CROP_IMAGE_LIBRARY.ragi
  },
  {
    id: 'crop-rice',
    name: 'rice',
    price: 50,
    unit: 'kg',
    quantity: 200,
    farmer_name: 'Verified Farmer',
    image_url: CROP_IMAGE_LIBRARY.rice
  },
  {
    id: 'crop-tomatoes',
    name: 'tomatoes',
    price: 15,
    unit: 'kg',
    quantity: 80,
    farmer_name: 'Verified Farmer',
    image_url: CROP_IMAGE_LIBRARY.tomatoes
  }
];

const TRANSLATIONS = {
  en: {
    cart: 'Cart',
    voiceHint: 'Press "Start Voice" to speak in Tamil, English, or Hindi (e.g., "Check farm status", "Show orders", "Logout")',
    startVoice: 'Start Voice',
    speakStatus: 'Speak Farm Status',
    systemOnline: 'System Online',
    liveDispatch: 'Live Delivery Dispatch & Atomic Order Lock',
    orderTracking: 'Order Tracking & Delivery Status',
    marketplaceTitle: 'Direct From Farm — Marketplace (Cash on Delivery)'
  },
  ta: {
    cart: 'கூடை',
    voiceHint: 'தமிழ், ஆங்கிலம் அல்லது இந்தியில் பேச "குரல் தொடங்கு" அழுத்தவும்',
    startVoice: 'குரல் தொடங்கு',
    speakStatus: 'பண்ணை நிலை கேள்',
    systemOnline: 'சென்சார் இணைப்பில் உள்ளது',
    liveDispatch: 'நேரடி டெலிவரி & ஆர்டர் லாக் (Atomic Lock)',
    orderTracking: 'ஆர்டர் நிலை & டெலிவரி விவரம்',
    marketplaceTitle: 'விவசாயிகளிடமிருந்து நேரடி விற்பனை சந்தை (COD)'
  },
  hi: {
    cart: 'टोकरी',
    voiceHint: 'तमिल, अंग्रेजी या हिंदी में बोलने के लिए "वॉइस शुरू करें" दबाएं',
    startVoice: 'वॉइस शुरू करें',
    speakStatus: 'खेत की स्थिति सुनें',
    systemOnline: 'सिस्टम ऑनलाइन है',
    liveDispatch: 'लाइव डिलीवरी डिस्पैच और ऑर्डर लॉक',
    orderTracking: 'ऑर्डर ट्रैकिंग और डिलीवरी स्थिति',
    marketplaceTitle: 'सीधे किसान से बाज़ार (कैश ऑन डिलीवरी)'
  }
};

function setLanguage(lang, btn) {
  activeLang = lang;
  document.querySelectorAll('.btn-lang').forEach((b) => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });
}

async function apiRequest(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ============================================================
// GALLERY IMAGE COMPRESSION & PREVIEW HELPERS
// ============================================================
function compressImageFile(file, maxWidth = 800, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected image.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function previewGalleryFile(inputEl, previewImgId, labelId) {
  const file = inputEl.files && inputEl.files[0];
  const labelEl = document.getElementById(labelId);
  const imgEl = document.getElementById(previewImgId);
  const wrapEl = document.getElementById('cropPreviewWrap');

  if (!file) {
    if (labelEl) labelEl.textContent = 'Photo from Gallery';
    if (wrapEl) wrapEl.classList.add('hidden');
    return;
  }

  if (labelEl) labelEl.textContent = file.name;
  try {
    const dataUrl = await compressImageFile(file);
    if (imgEl) imgEl.src = dataUrl;
    if (wrapEl && previewImgId === 'cropPreviewImg') wrapEl.classList.remove('hidden');
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// AUTH HANDLERS
// ============================================================
function switchAuthTab(tab) {
  document.getElementById('loginForm').classList.toggle('hidden', tab !== 'login');
  document.getElementById('registerForm').classList.toggle('hidden', tab !== 'register');
  document.getElementById('forgotForm').classList.toggle('hidden', tab !== 'forgot');
  document.getElementById('tabLogin').classList.toggle('active', tab === 'login');
  document.getElementById('tabRegister').classList.toggle('active', tab === 'register');
}

async function handleLogin(e) {
  e.preventDefault();
  try {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const data = await apiRequest('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    saveSession(data.user, data.token);
  } catch (err) {
    alert(err.message);
  }
}

async function handleRegister(e) {
  e.preventDefault();
  try {
    const role = document.getElementById('regRole').value;
    if (role !== 'BUYER' && role !== 'DELIVERY') {
      return alert('Only Buyer and Delivery Person accounts can be registered.');
    }
    const payload = {
      name: document.getElementById('regName').value.trim(),
      email: document.getElementById('regEmail').value.trim(),
      phone: document.getElementById('regPhone').value.trim(),
      role,
      address: document.getElementById('regAddress').value.trim(),
      password: document.getElementById('regPassword').value
    };
    const data = await apiRequest('/api/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    saveSession(data.user, data.token);
  } catch (err) {
    alert(err.message);
  }
}

async function sendResetOtp() {
  try {
    const email = document.getElementById('forgotEmail').value.trim();
    if (!email) return alert('Please enter your registered email address.');
    const data = await apiRequest('/api/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    });
    alert(data.message || 'OTP sent to your email!');
    document.getElementById('otpSection').classList.remove('hidden');
  } catch (err) {
    alert(err.message);
  }
}

async function verifyResetOtp() {
  try {
    const email = document.getElementById('forgotEmail').value.trim();
    const otp = document.getElementById('otpCodeInput').value.trim();
    const newPassword = document.getElementById('newPasswordInput').value;
    const data = await apiRequest('/api/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, otp, newPassword })
    });
    alert(data.message || 'Password updated! Please log in.');
    switchAuthTab('login');
  } catch (err) {
    alert(err.message);
  }
}

function saveSession(user, token) {
  currentUser = user;
  authToken = token || '';
  localStorage.setItem('agrivoice_user', JSON.stringify(user));
  localStorage.setItem('agrivoice_token', authToken);
  renderApp();
}

function logout() {
  currentUser = null;
  authToken = '';
  localStorage.removeItem('agrivoice_user');
  localStorage.removeItem('agrivoice_token');
  if (pollInterval) clearInterval(pollInterval);
  renderApp();
}

// ============================================================
// INITIALIZE ROLE VIEW
// ============================================================
function renderApp() {
  const loggedIn = Boolean(currentUser && currentUser.email);
  document.getElementById('authSection').classList.toggle('hidden', loggedIn);
  document.getElementById('dashboardSection').classList.toggle('hidden', !loggedIn);
  document.getElementById('logoutBtn').classList.toggle('hidden', !loggedIn);
  document.getElementById('cartOpenBtn').classList.toggle('hidden', !loggedIn);

  if (!loggedIn) return;

  const role = String(currentUser.role || 'BUYER').toUpperCase();
  document.getElementById('welcomeHeading').textContent = `Welcome, ${currentUser.name || 'User'}`;
  document.getElementById('userDetailsLine').textContent =
    `Role: ${role} | Email: ${currentUser.email} | Phone: ${currentUser.phone || 'N/A'}`;

  if (currentUser.address && !document.getElementById('deliveryAddressInput').value) {
    document.getElementById('deliveryAddressInput').value = currentUser.address;
  }

  document.getElementById('deliveryPanel').classList.toggle(
    'hidden',
    role !== 'DELIVERY' && role !== 'ADMIN'
  );
  document.getElementById('farmerAddCropPanel').classList.toggle(
    'hidden',
    role !== 'FARMER' && role !== 'ADMIN'
  );
  document.getElementById('adminUsersPanel').classList.toggle('hidden', role !== 'ADMIN');

  updateBasketUI();
  loadTelemetry();
  loadProducts();
  loadOrders();
  if (role === 'ADMIN') loadUsers();

  if (pollInterval) clearInterval(pollInterval);
  pollInterval = setInterval(() => {
    loadOrders();
    loadTelemetry();
  }, 15000);
}

// ============================================================
// CROSS-ROLE ORDERS LOADER
// ============================================================
async function loadOrders() {
  if (!currentUser) return;
  const role = String(currentUser.role || 'BUYER').toUpperCase();
  const userId = encodeURIComponent(currentUser.id || '');
  const email = encodeURIComponent(currentUser.email || '');

  try {
    const data = await apiRequest(`/api/orders?role=${role}&userId=${userId}&email=${email}`);
    ordersList = Array.isArray(data) ? data : Array.isArray(data.orders) ? data.orders : [];
    renderOrdersUI(ordersList, role);
  } catch (err) {
    document.getElementById('ordersGrid').innerHTML =
      `<p style="color:#fca5a5;">Unable to load orders: ${err.message}</p>`;
  }
}

function summarizeItems(order) {
  const list =
    Array.isArray(order.order_items) && order.order_items.length > 0
      ? order.order_items
      : Array.isArray(order.items)
      ? order.items
      : [];
  if (list.length === 0) return 'Fresh Farm Produce';
  return list
    .map((it) => `${it.product_name || it.name || 'Produce'} × ${it.quantity || 1} kg (₹${it.price || 0})`)
    .join(', ');
}

function statusClass(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('deliver') && !s.includes('out')) return 'tag-delivered';
  if (s.includes('claim') || s.includes('out')) return 'tag-claimed';
  return 'tag-pending';
}

function renderOrdersUI(orders, role) {
  const ordersGrid = document.getElementById('ordersGrid');
  const deliveryGrid = document.getElementById('deliveryOrdersGrid');

  if (!orders || orders.length === 0) {
    ordersGrid.innerHTML =
      `<p style="color:var(--text-muted);font-size:0.9rem;">No orders found for your account yet.</p>`;
    if (deliveryGrid) {
      deliveryGrid.innerHTML =
        `<p style="color:var(--text-muted);font-size:0.9rem;">No open delivery orders right now.</p>`;
    }
    return;
  }

  if (role === 'DELIVERY' || role === 'ADMIN') {
    deliveryGrid.innerHTML = orders
      .map((o) => {
        const claimed = Boolean(o.delivery_person_id || o.claimed_by);
        const st = o.status || o.delivery_status || 'Pending';
        return `
          <div class="order-box">
            <div class="order-head">
              <strong>#${o.order_code || String(o.id).slice(0, 8)}</strong>
              <span class="status-tag ${statusClass(st)}">${st}</span>
            </div>
            <div class="items-pill">📦 ${summarizeItems(o)}</div>
            <div class="order-details">
              <div><strong>COD Amount:</strong> ₹${Number(o.total_amount || 0).toFixed(2)}</div>
              <div><strong>Delivery Address:</strong> ${o.address || o.delivery_address || 'N/A'}</div>
              <div><strong>Buyer:</strong> ${o.buyer_name || 'Buyer'} — 📞 ${
                claimed || role === 'ADMIN' ? o.buyer_phone || o.buyer_email || 'N/A' : 'Claim order to unlock'
              }</div>
              <div><strong>Farmer:</strong> ${o.farmer_name || 'Farmer'} — 📞 ${
                claimed || role === 'ADMIN' ? o.farmer_phone || 'N/A' : 'Claim order to unlock'
              }</div>
            </div>
            <div class="order-btns">
              ${
                !claimed
                  ? `<button class="btn-claim" onclick="claimOrder('${o.id}')">🔒 Claim Order</button>`
                  : `<span style="font-size:0.8rem;color:#6ee7b7;">✅ Claimed by ${o.delivery_person_name || 'Partner'}</span>`
              }
              ${
                st !== 'Delivered'
                  ? `<button class="btn-done" onclick="updateOrderStatus('${o.id}', 'Delivered')">✅ Mark Delivered</button>`
                  : ''
              }
              ${
                role === 'ADMIN'
                  ? `<button class="btn-edit" onclick="openEditOrderModal('${o.id}')">✏️ Edit</button>
                     <button class="btn-del" onclick="deleteOrder('${o.id}')">🗑️ Delete</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  ordersGrid.innerHTML = orders
    .map((o) => {
      const st = o.status || o.delivery_status || 'Pending';
      const partnerText = o.delivery_person_name
        ? `${o.delivery_person_name} (${o.delivery_person_phone || 'Assigned'})`
        : 'Awaiting Delivery Partner';

      return `
        <div class="order-box">
          <div class="order-head">
            <strong>Order #${o.order_code || String(o.id).slice(0, 8)}</strong>
            <span class="status-tag ${statusClass(st)}">${st}</span>
          </div>
          <div class="items-pill">🌾 ${summarizeItems(o)}</div>
          <div class="order-details">
            <div><strong>Total:</strong> ₹${Number(o.total_amount || 0).toFixed(2)} (${o.payment_method || 'COD'})</div>
            <div><strong>Buyer:</strong> ${o.buyer_name || 'Buyer'} (${o.buyer_phone || o.buyer_email || 'N/A'})</div>
            <div><strong>Farmer:</strong> ${o.farmer_name || 'Verified Farmer'} (${o.farmer_phone || 'N/A'})</div>
            <div><strong>Delivery Person:</strong> ${partnerText}</div>
            <div><strong>Address:</strong> ${o.address || o.delivery_address || 'N/A'}</div>
          </div>
          <div class="order-btns">
            ${
              (role === 'FARMER' || role === 'ADMIN') && st === 'Pending'
                ? `<button class="btn-done" onclick="updateOrderStatus('${o.id}', 'Ready for Pickup')">📦 Ready for Pickup</button>`
                : ''
            }
            ${
              role === 'ADMIN'
                ? `<button class="btn-edit" onclick="openEditOrderModal('${o.id}')">✏️ Edit Order</button>
                   <button class="btn-del" onclick="deleteOrder('${o.id}')">🗑️ Delete Order</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');
}

async function claimOrder(orderId) {
  try {
    await apiRequest(`/api/orders/${orderId}/claim`, {
      method: 'POST',
      body: JSON.stringify({
        delivery_person_id: currentUser.id,
        delivery_person_name: currentUser.name,
        delivery_person_phone: currentUser.phone || ''
      })
    });
    alert('Order claimed! Farmer & Buyer phone numbers are now visible.');
    loadOrders();
  } catch (err) {
    alert(err.message);
  }
}

async function updateOrderStatus(orderId, status) {
  try {
    await apiRequest(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, delivery_status: status })
    });
    loadOrders();
  } catch (err) {
    alert(err.message);
  }
}

async function deleteOrder(orderId) {
  if (!confirm('Are you sure you want to permanently delete this order?')) return;
  try {
    await apiRequest(`/api/orders/${orderId}?actor_role=${currentUser.role}`, {
      method: 'DELETE'
    });
    loadOrders();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// MARKETPLACE CROPS (GALLERY UPLOAD + SMART IMAGE + CRUD)
// ============================================================
async function loadProducts() {
  try {
    const data = await apiRequest('/api/products');
    const rows = Array.isArray(data.products) ? data.products : [];
    productsList = rows.length > 0 ? rows : DEFAULT_CROPS;
  } catch (_) {
    productsList = DEFAULT_CROPS;
  }
  renderCropsGrid();
}

function renderCropsGrid() {
  const grid = document.getElementById('cropsGrid');
  const role = String(currentUser?.role || '').toUpperCase();
  const myId = String(currentUser?.id || '');

  grid.innerHTML = productsList
    .map((p) => {
      const img = getSmartCropImage(p);
      const isRealDbRow = !String(p.id).startsWith('crop-');
      const canManageCrop =
        isRealDbRow &&
        (role === 'ADMIN' || (role === 'FARMER' && (!p.farmer_id || String(p.farmer_id) === myId)));

      return `
        <div class="crop-card">
          <img src="${img}" alt="${p.name}" onerror="this.onerror=null;this.src='${SAFE_SVG_PLACEHOLDER}'" />
          <div class="crop-info">
            <div>
              <h4>${p.name}</h4>
              <p class="crop-price">₹${p.price} / ${p.unit || 'kg'}</p>
              <p style="font-size:0.78rem;color:#9ca3af;margin-top:3px;">
                Farmer: ${p.farmer_name || 'Verified Farmer'} • Stock: ${p.quantity || 50} ${p.unit || 'kg'}
              </p>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <button class="btn-submit" style="margin-top:0;flex:1;" onclick="addToBasket('${p.id}')">
                + Add to Basket
              </button>
              ${
                canManageCrop
                  ? `<button class="btn-edit" onclick="openEditCropModal('${p.id}')">✏️ Edit</button>
                     <button class="btn-del" onclick="deleteCrop('${p.id}')">🗑️</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}

async function handleAddCrop(e) {
  e.preventDefault();
  try {
    const fileInput = document.getElementById('cropFile');
    const selectedFile = fileInput && fileInput.files ? fileInput.files[0] : null;
    const galleryDataUrl = selectedFile ? await compressImageFile(selectedFile) : '';
    const finalImageUrl = galleryDataUrl || document.getElementById('cropImg').value.trim();

    await apiRequest('/api/products', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('cropName').value.trim(),
        price: Number(document.getElementById('cropPrice').value),
        quantity: Number(document.getElementById('cropQty').value),
        image_url: finalImageUrl,
        farmer_id: currentUser.id,
        farmer_name: currentUser.name,
        farmer_phone: currentUser.phone || ''
      })
    });

    e.target.reset();
    document.getElementById('cropFileLabel').textContent = 'Photo from Gallery';
    document.getElementById('cropPreviewWrap').classList.add('hidden');
    alert('Crop added to marketplace!');
    loadProducts();
  } catch (err) {
    alert(err.message);
  }
}

async function deleteCrop(cropId) {
  if (!confirm('Delete this crop from the marketplace?')) return;
  try {
    await apiRequest(
      `/api/products/${cropId}?actor_role=${currentUser.role}&actor_id=${encodeURIComponent(currentUser.id || '')}`,
      { method: 'DELETE' }
    );
    loadProducts();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// ADMIN USERS TABLE
// ============================================================
async function loadUsers() {
  try {
    const data = await apiRequest('/api/users');
    usersList = Array.isArray(data.users) ? data.users : [];
    const tbody = document.getElementById('adminUsersTable');
    tbody.innerHTML = usersList
      .map(
        (u) => `
        <tr>
          <td>${u.name || '-'}</td>
          <td><span class="status-tag tag-delivered">${u.role || 'BUYER'}</span></td>
          <td>${u.email || '-'}</td>
          <td>${u.phone || '-'}</td>
          <td>${u.address || '-'}</td>
          <td style="white-space:nowrap;">
            <button class="btn-edit" onclick="openEditUserModal('${u.id}')">✏️ Edit</button>
            <button class="btn-del" onclick="deleteUser('${u.id}')">🗑️</button>
          </td>
        </tr>
      `
      )
      .join('');
  } catch (_) {}
}

async function deleteUser(userId) {
  if (String(userId) === String(currentUser.id)) {
    return alert('You cannot delete your own active Admin account.');
  }
  if (!confirm('Delete this user account permanently?')) return;
  try {
    await apiRequest(`/api/users/${userId}?actor_role=${currentUser.role}`, { method: 'DELETE' });
    loadUsers();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// UNIVERSAL EDIT MODAL (CROP WITH GALLERY / ORDER / USER)
// ============================================================
function openEditCropModal(cropId) {
  const crop = productsList.find((p) => String(p.id) === String(cropId));
  if (!crop) return;
  currentEditContext = { type: 'crop', id: crop.id };
  document.getElementById('editModalTitle').textContent = `Edit Crop: ${crop.name}`;
  document.getElementById('editModalFields').innerHTML = `
    <div class="field"><label>Crop Name</label><input id="edCropName" value="${crop.name || ''}" required /></div>
    <div class="field"><label>Price (₹ per kg)</label><input id="edCropPrice" type="number" step="0.5" value="${crop.price || 0}" required /></div>
    <div class="field"><label>Quantity (kg)</label><input id="edCropQty" type="number" value="${crop.quantity || 50}" required /></div>
    <div class="field">
      <label>Replace Photo from Gallery</label>
      <input id="edCropFile" type="file" accept="image/*" />
    </div>
    <div class="field"><label>Or Image URL</label><input id="edCropImg" value="${crop.image_url || ''}" /></div>
  `;
  document.getElementById('editModal').classList.remove('hidden');
}

function openEditOrderModal(orderId) {
  const order = ordersList.find((o) => String(o.id) === String(orderId));
  if (!order) return;
  currentEditContext = { type: 'order', id: order.id };
  document.getElementById('editModalTitle').textContent = `Edit Order #${order.order_code || ''}`;
  document.getElementById('editModalFields').innerHTML = `
    <div class="field"><label>Buyer Name</label><input id="edOrdBuyer" value="${order.buyer_name || ''}" /></div>
    <div class="field"><label>Buyer Phone</label><input id="edOrdPhone" value="${order.buyer_phone || ''}" /></div>
    <div class="field"><label>Delivery Address</label><input id="edOrdAddr" value="${order.address || order.delivery_address || ''}" /></div>
    <div class="field"><label>Total Amount (₹)</label><input id="edOrdTotal" type="number" step="0.01" value="${order.total_amount || 0}" /></div>
    <div class="field"><label>Order Status</label>
      <select id="edOrdStatus">
        <option value="Pending" ${order.status === 'Pending' ? 'selected' : ''}>Pending</option>
        <option value="Ready for Pickup" ${order.status === 'Ready for Pickup' ? 'selected' : ''}>Ready for Pickup</option>
        <option value="Out for Delivery" ${order.status === 'Out for Delivery' ? 'selected' : ''}>Out for Delivery</option>
        <option value="Delivered" ${order.status === 'Delivered' ? 'selected' : ''}>Delivered</option>
      </select>
    </div>
    <div class="field"><label>Delivery Partner Name</label><input id="edOrdDriver" value="${order.delivery_person_name || ''}" /></div>
  `;
  document.getElementById('editModal').classList.remove('hidden');
}

function openEditUserModal(userId) {
  const user = usersList.find((u) => String(u.id) === String(userId));
  if (!user) return;
  currentEditContext = { type: 'user', id: user.id };
  document.getElementById('editModalTitle').textContent = `Edit User: ${user.name}`;
  document.getElementById('editModalFields').innerHTML = `
    <div class="field"><label>Name</label><input id="edUsrName" value="${user.name || ''}" required /></div>
    <div class="field"><label>Email</label><input id="edUsrEmail" type="email" value="${user.email || ''}" required /></div>
    <div class="field"><label>Phone</label><input id="edUsrPhone" value="${user.phone || ''}" /></div>
    <div class="field"><label>Role</label>
      <select id="edUsrRole">
        <option value="BUYER" ${user.role === 'BUYER' ? 'selected' : ''}>BUYER</option>
        <option value="FARMER" ${user.role === 'FARMER' ? 'selected' : ''}>FARMER</option>
        <option value="DELIVERY" ${user.role === 'DELIVERY' ? 'selected' : ''}>DELIVERY</option>
        <option value="ADMIN" ${user.role === 'ADMIN' ? 'selected' : ''}>ADMIN</option>
      </select>
    </div>
    <div class="field"><label>Address</label><input id="edUsrAddr" value="${user.address || ''}" /></div>
  `;
  document.getElementById('editModal').classList.remove('hidden');
}

function closeEditModal() {
  currentEditContext = null;
  document.getElementById('editModal').classList.add('hidden');
}

async function submitEditModal(e) {
  e.preventDefault();
  if (!currentEditContext) return;
  try {
    if (currentEditContext.type === 'crop') {
      const edFileEl = document.getElementById('edCropFile');
      const edFile = edFileEl && edFileEl.files ? edFileEl.files[0] : null;
      const edGalleryUrl = edFile ? await compressImageFile(edFile) : '';
      const updatedImg = edGalleryUrl || document.getElementById('edCropImg').value.trim();

      await apiRequest(`/api/products/${currentEditContext.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          actor_role: currentUser.role,
          actor_id: currentUser.id,
          name: document.getElementById('edCropName').value.trim(),
          price: Number(document.getElementById('edCropPrice').value),
          quantity: Number(document.getElementById('edCropQty').value),
          image_url: updatedImg
        })
      });
      loadProducts();
    } else if (currentEditContext.type === 'order') {
      await apiRequest(`/api/orders/${currentEditContext.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          actor_role: currentUser.role,
          buyer_name: document.getElementById('edOrdBuyer').value.trim(),
          buyer_phone: document.getElementById('edOrdPhone').value.trim(),
          address: document.getElementById('edOrdAddr').value.trim(),
          total_amount: Number(document.getElementById('edOrdTotal').value),
          status: document.getElementById('edOrdStatus').value,
          delivery_person_name: document.getElementById('edOrdDriver').value.trim()
        })
      });
      loadOrders();
    } else if (currentEditContext.type === 'user') {
      await apiRequest(`/api/users/${currentEditContext.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          actor_role: currentUser.role,
          name: document.getElementById('edUsrName').value.trim(),
          email: document.getElementById('edUsrEmail').value.trim(),
          phone: document.getElementById('edUsrPhone').value.trim(),
          role: document.getElementById('edUsrRole').value,
          address: document.getElementById('edUsrAddr').value.trim()
        })
      });
      loadUsers();
    }
    closeEditModal();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// BASKET & CHECKOUT
// ============================================================
function toggleCart(open) {
  document.getElementById('cartDrawer').classList.toggle('open', open);
}

function addToBasket(id) {
  const item = productsList.find((p) => String(p.id) === String(id));
  if (!item) return;
  const found = cart.find((c) => String(c.id) === String(id));
  if (found) {
    found.quantity += 1;
  } else {
    cart.push({
      id: item.id,
      name: item.name,
      price: Number(item.price),
      quantity: 1,
      farmer_id: item.farmer_id || '',
      farmer_name: item.farmer_name || 'Verified Farmer',
      farmer_phone: item.farmer_phone || ''
    });
  }
  localStorage.setItem('agrivoice_cart', JSON.stringify(cart));
  updateBasketUI();
  toggleCart(true);
}

function removeFromBasket(id) {
  cart = cart.filter((c) => String(c.id) !== String(id));
  localStorage.setItem('agrivoice_cart', JSON.stringify(cart));
  updateBasketUI();
}

function updateBasketUI() {
  const count = cart.reduce((sum, it) => sum + it.quantity, 0);
  const total = cart.reduce((sum, it) => sum + it.price * it.quantity, 0);
  document.getElementById('cartCount').textContent = count;
  document.getElementById('basketTotal').textContent = total.toFixed(2);

  const list = document.getElementById('basketList');
  if (cart.length === 0) {
    list.innerHTML = `<p style="color:#9ca3af;font-size:0.9rem;">Your basket is empty.</p>`;
    return;
  }

  list.innerHTML = cart
    .map(
      (it) => `
      <div class="basket-row">
        <div>
          <strong style="text-transform:capitalize;">${it.name}</strong>
          <div style="font-size:0.82rem;color:#6ee7b7;">
            ₹${it.price} × ${it.quantity} kg = ₹${(it.price * it.quantity).toFixed(0)}
          </div>
        </div>
        <button style="background:#ef4444;color:#fff;padding:5px 9px;" onclick="removeFromBasket('${it.id}')">✕</button>
      </div>
    `
    )
    .join('');
}

async function placeOrder() {
  if (cart.length === 0) return alert('Your basket is empty!');
  const address = document.getElementById('deliveryAddressInput').value.trim();
  if (!address) return alert('Please enter your delivery address.');

  const total = cart.reduce((sum, it) => sum + it.price * it.quantity, 0);
  try {
    const res = await apiRequest('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        buyer_id: currentUser.id,
        buyer_name: currentUser.name,
        buyer_email: currentUser.email,
        buyer_phone: currentUser.phone || '',
        address,
        items: cart,
        total_amount: total,
        payment_method: 'COD'
      })
    });

    cart = [];
    localStorage.removeItem('agrivoice_cart');
    updateBasketUI();
    toggleCart(false);
    alert(res.message || 'Order placed! Delivery partners have been notified in real time.');
    await loadOrders();
  } catch (err) {
    alert(err.message);
  }
}

// ============================================================
// IOT TELEMETRY, WILDLIFE INTRUSION ALERTS & VOICE CONTROLS
// ============================================================
async function loadTelemetry() {
  try {
    const data = await apiRequest('/api/iot/latest');
    if (data.reading) {
      latestIot = data.reading;
      document.getElementById('valTemp').textContent = `${data.reading.temperature} °C`;
      document.getElementById('valHum').textContent = `${data.reading.humidity} %`;
      document.getElementById('valSoil').textContent = `${data.reading.soil_moisture} %`;
      document.getElementById('valPh').textContent = `${data.reading.ph ?? data.reading.soil_ph ?? '6.7'}`;
      document.getElementById('valPump').textContent = data.reading.pump_status || 'AUTO';
      document.getElementById('telemetryTime').textContent =
        `Updated: ${new Date(data.reading.created_at || Date.now()).toLocaleTimeString()}`;

      const isIntrusion = Boolean(data.reading.wildlife_detected);
      const banner = document.getElementById('wildlifeAlertBanner');
      if (banner) banner.classList.toggle('hidden', !isIntrusion);

      if (isIntrusion && Date.now() - lastSpokenWildlifeAt > 30000) {
        lastSpokenWildlifeAt = Date.now();
        speakWildlifeWarning();
      }
    }
  } catch (_) {}
}

function speakWildlifeWarning() {
  if (!('speechSynthesis' in window)) return;
  const warnings = {
    en: 'Warning! Wildlife intrusion detected on the farm perimeter.',
    ta: 'எச்சரிக்கை! பண்ணை எல்லையில் வனவிலங்கு நடமாட்டம் கண்டறியப்பட்டுள்ளது.',
    hi: 'चेतावनी! खेत की सीमा पर वन्यजीव घुसपैठ का पता चला है।'
  };
  const utter = new SpeechSynthesisUtterance(warnings[activeLang] || warnings.en);
  utter.lang = activeLang === 'ta' ? 'ta-IN' : activeLang === 'hi' ? 'hi-IN' : 'en-IN';
  window.speechSynthesis.speak(utter);
}

function speakFarmStatus() {
  if (!('speechSynthesis' in window)) return;
  const alertNote = latestIot.wildlife_detected ? ' Alert: Wildlife intrusion detected!' : ' Perimeter clear.';
  const msg = `Farm status: Temperature ${latestIot.temperature} degrees, Humidity ${latestIot.humidity} percent, Soil moisture ${latestIot.soil_moisture} percent, Pump ${latestIot.pump_status}.${alertNote}`;
  const utter = new SpeechSynthesisUtterance(msg);
  utter.lang = activeLang === 'ta' ? 'ta-IN' : activeLang === 'hi' ? 'hi-IN' : 'en-IN';
  window.speechSynthesis.speak(utter);
}

function startVoiceRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert('Voice commands are supported in Chrome and Edge browsers.');
  const rec = new SR();
  rec.lang = activeLang === 'ta' ? 'ta-IN' : activeLang === 'hi' ? 'hi-IN' : 'en-IN';
  rec.onresult = (e) => {
    const text = e.results[0][0].transcript.toLowerCase();
    if (text.includes('logout') || text.includes('வெளியேறு')) logout();
    else if (text.includes('order') || text.includes('ஆர்டர்')) loadOrders();
    else speakFarmStatus();
  };
  rec.start();
}

// ============================================================
// PWA MOBILE & LAPTOP APP INSTALLATION
// ============================================================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

async function triggerAppInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    return;
  }
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (isIOS) {
    alert('To install Uzhavan Connect on iPhone/iPad:\n1. Tap the Share button at the bottom of Safari.\n2. Tap "Add to Home Screen".');
  } else {
    alert(
      'To install Uzhavan Connect App Shortcut:\n' +
      '• Laptop (Chrome/Edge): Click the Install icon on the right side of the address bar, or Menu (⋮) → Apps → Install this site as an app.\n' +
      '• Android Chrome: Tap Menu (⋮) → "Install app".'
    );
  }
}

renderApp();
