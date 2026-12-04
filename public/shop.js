let cart = JSON.parse(localStorage.getItem('agrivoice_cart') || '[]');
let allProducts = [];
let selectedCropPhotoBase64 = null;

function updateCartBadge() {
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  document.getElementById('cartCount').textContent = count;
}

function toggleCart() {
  document.getElementById('cartDrawer').classList.toggle('hidden');
  renderCart();
}

function previewCropPhoto(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    const img = new Image();
    img.onload = function () {
      const canvas = document.createElement('canvas');
      const maxWidth = 640;
      const scale = Math.min(1, maxWidth / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      selectedCropPhotoBase64 = canvas.toDataURL('image/jpeg', 0.78);

      document.getElementById('cropPhotoPreviewImg').src = selectedCropPhotoBase64;
      document.getElementById('cropPhotoPreviewBox').classList.remove('hidden');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function clearCropPhoto() {
  selectedCropPhotoBase64 = null;
  document.getElementById('cropPhotoInput').value = '';
  document.getElementById('cropPhotoPreviewBox').classList.add('hidden');
}

async function loadProducts() {
  try {
    const res = await fetch('/api/products');
    allProducts = await res.json();
    const grid = document.getElementById('productsGrid');
    if (!allProducts.length) {
      grid.innerHTML = '<p>No crops listed yet.</p>';
      return;
    }

    grid.innerHTML = allProducts.map(p => {
      const canDelete = currentUser && (currentUser.role === 'admin' || currentUser.farmer_id === p.farmer_id);
      return `
        <div class="product-card">
          <div>
            ${p.photo_url
              ? `<img src="${p.photo_url}" alt="${p.name}" class="product-photo" />`
              : `<div class="product-emoji">${p.image_emoji || '🌾'}</div>`
            }
            <h3>${p.name}</h3>
            <p><small>Category: ${p.category || 'Fresh Produce'}</small></p>
            <p>Farmer: <strong>${p.farmer_name}</strong> (${p.farmer_id})</p>
            <p>Price: <strong>₹${p.price_per_kg} / kg</strong></p>
            <p>Available: ${p.stock_kg} kg</p>
          </div>
          <div style="margin-top:12px;">
            <button class="btn-green full-width" onclick="addToCart('${p.id}')">+ Add to Basket</button>
            ${canDelete ? `<button class="btn-danger full-width" style="margin-top:8px;" onclick="deleteProduct('${p.id}')">🗑️ Delete Listing</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Products error:', err);
  }
}

async function addProduct() {
  const name = document.getElementById('cropName').value.trim();
  const category = document.getElementById('cropCategory').value;
  const price_per_kg = document.getElementById('cropPrice').value;
  const stock_kg = document.getElementById('cropStock').value;
  const image_emoji = document.getElementById('cropEmoji').value.trim() || '🌾';

  if (!name || !price_per_kg || !stock_kg) {
    alert('Please fill crop name, price, and stock');
    return;
  }

  const res = await fetch('/api/products', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      name,
      category,
      price_per_kg,
      stock_kg,
      image_emoji,
      photo_url: selectedCropPhotoBase64
    })
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Failed to publish crop');

  alert('✅ Crop & photo published to marketplace!');
  document.getElementById('cropName').value = '';
  document.getElementById('cropPrice').value = '';
  document.getElementById('cropStock').value = '';
  clearCropPhoto();
  loadProducts();
}

async function deleteProduct(productId) {
  if (!confirm('Delete this crop listing?')) return;
  const res = await fetch(`/api/products/${productId}`, {
    method: 'DELETE',
    headers: authHeaders()
  });
  if (res.ok) loadProducts();
}

function addToCart(productId) {
  const product = allProducts.find(p => p.id === productId);
  if (!product) return;
  const existing = cart.find(c => c.id === productId);
  if (existing) existing.qty += 1;
  else cart.push({
    id: product.id,
    name: product.name,
    price_per_kg: product.price_per_kg,
    farmer_id: product.farmer_id,
    farmer_name: product.farmer_name,
    farmer_phone: product.farmer_phone,
    qty: 1
  });

  localStorage.setItem('agrivoice_cart', JSON.stringify(cart));
  updateCartBadge();
  renderCart();
}

function renderCart() {
  const container = document.getElementById('cartItems');
  let total = 0;
  container.innerHTML = cart.map((item, idx) => {
    const subtotal = item.price_per_kg * item.qty;
    total += subtotal;
    return `
      <div class="cart-item">
        <div>
          <strong>${item.name}</strong><br/>
          <small>₹${item.price_per_kg} × ${item.qty} kg = ₹${subtotal}</small>
        </div>
        <button class="btn-danger" onclick="removeFromCart(${idx})">✕</button>
      </div>
    `;
  }).join('');
  document.getElementById('cartTotal').textContent = total.toFixed(2);
}

function removeFromCart(index) {
  cart.splice(index, 1);
  localStorage.setItem('agrivoice_cart', JSON.stringify(cart));
  updateCartBadge();
  renderCart();
}

async function checkoutOrder() {
  if (!currentUser) {
    alert('Please log in as a Buyer before placing an order.');
    return;
  }
  if (!cart.length) return alert('Your basket is empty');
  const delivery_address = document.getElementById('checkoutAddress').value.trim() || currentUser.address;
  if (!delivery_address) return alert('Please enter your delivery address');

  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ items: cart, delivery_address })
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Checkout failed');

  cart = [];
  localStorage.removeItem('agrivoice_cart');
  updateCartBadge();
  toggleCart();
  alert('Order placed! Delivery partners have been notified in real time.');
  loadOrders();
}

async function loadOrders() {
  if (!currentUser || !authToken) return;
  try {
    const res = await fetch('/api/orders', { headers: authHeaders() });
    if (!res.ok) return;
    const orders = await res.json();

    if (currentUser.role === 'delivery') {
      renderDeliveryOrders(orders);
    }
    renderGeneralOrders(orders);
  } catch (err) {
    console.error('Load orders error:', err);
  }
}

function renderDeliveryOrders(orders) {
  const container = document.getElementById('deliveryOrdersList');
  if (!orders.length) {
    container.innerHTML = '<p>No pending or active delivery orders right now.</p>';
    return;
  }

  container.innerHTML = orders.map(o => {
    const isPending = o.status === 'pending';
    const itemsText = (o.items || []).map(i => `${i.name} (${i.qty}kg)`).join(', ');
    return `
      <div class="order-card">
        <div>
          <span class="status-badge status-${o.status}">${o.status}</span>
          <h3>Order #${o.id.slice(0, 8)}</h3>
          <p><strong>Items:</strong> ${itemsText}</p>
          <p><strong>Total (COD):</strong> ₹${o.total_amount}</p>
          <p><strong>Drop Address:</strong> ${o.delivery_address}</p>

          ${!isPending ? `
            <div class="contact-box">
              <p>🌾 <strong>Pickup Farmer:</strong> ${o.farmer_name} (${o.farmer_phone || 'N/A'})</p>
              <p>🏠 <strong>Deliver Buyer:</strong> ${o.buyer_name} (${o.buyer_phone})</p>
            </div>
          ` : `<p><small>🔒 Claim this order to unlock Farmer & Buyer phone numbers.</small></p>`}
        </div>

        <div class="btn-group" style="margin-top: 12px;">
          ${isPending ? `<button class="btn-green full-width" onclick="claimOrder('${o.id}')">⚡ Claim Order (Lock)</button>` : ''}
          ${o.status === 'claimed' ? `<button class="btn-orange full-width" onclick="updateOrderStatus('${o.id}', 'picked_up')">📦 Mark Picked Up</button>` : ''}
          ${o.status === 'picked_up' ? `<button class="btn-teal full-width" onclick="updateOrderStatus('${o.id}', 'delivered')">✅ Mark Delivered</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function renderGeneralOrders(orders) {
  const container = document.getElementById('generalOrdersList');
  if (!orders.length) {
    container.innerHTML = '<p>No orders found for your account yet.</p>';
    return;
  }

  container.innerHTML = orders.map(o => {
    const itemsText = (o.items || []).map(i => `${i.name} (${i.qty}kg)`).join(', ');
    return `
      <div class="order-card">
        <div>
          <span class="status-badge status-${o.status}">${o.status}</span>
          <h3>Order #${o.id.slice(0, 8)}</h3>
          <p><strong>Items:</strong> ${itemsText}</p>
          <p><strong>Amount:</strong> ₹${o.total_amount}</p>
          <p><strong>Farmer:</strong> ${o.farmer_name} | <strong>Buyer:</strong> ${o.buyer_name}</p>
          ${o.delivery_name ? `
            <div class="contact-box">
              🚚 <strong>Assigned Delivery Partner:</strong> ${o.delivery_name} (${o.delivery_phone})
            </div>
          ` : '<p><small>⏳ Waiting for a Delivery Partner to claim...</small></p>'}
        </div>
      </div>
    `;
  }).join('');
}

async function claimOrder(orderId) {
  const res = await fetch(`/api/orders/${orderId}/claim`, {
    method: 'POST',
    headers: authHeaders()
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.error || 'Could not claim order');
    loadOrders();
    return;
  }
  alert('Order locked to your account! Farmer & Buyer details unlocked.');
  loadOrders();
}

async function updateOrderStatus(orderId, status) {
  const res = await fetch(`/api/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ status })
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Status update failed');
  loadOrders();
}

setInterval(() => {
  if (currentUser && authToken) loadOrders();
}, 8000);

window.addEventListener('DOMContentLoaded', () => {
  updateCartBadge();
  loadProducts();
});
