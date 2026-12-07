require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// SUPABASE CLIENT INITIALIZATION
// ============================================================
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_KEY ||
  '';

const supabase =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false }
      })
    : null;

// ============================================================
// MIDDLEWARE (10MB LIMIT FOR GALLERY BASE64 UPLOADS)
// ============================================================
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// In-memory OTP store for password resets
const otpStore = new Map();

function ensureSupabase(res) {
  if (!supabase) {
    res.status(500).json({
      error: 'Supabase environment variables (SUPABASE_URL / SUPABASE_KEY) are not configured.'
    });
    return false;
  }
  return true;
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password, password_hash, ...safe } = user;
  return {
    ...safe,
    role: String(safe.role || 'buyer').toUpperCase()
  };
}

function generateToken(user) {
  const payload = `${user.id || user.email}:${Date.now()}:${crypto.randomBytes(12).toString('hex')}`;
  return Buffer.from(payload).toString('base64');
}

async function verifyPassword(plainPassword, storedPassword) {
  if (!storedPassword) return false;
  const sha256Pass = crypto.createHash('sha256').update(plainPassword).digest('hex');

  if (
    storedPassword.startsWith('$2a$') ||
    storedPassword.startsWith('$2b$') ||
    storedPassword.startsWith('$2y$')
  ) {
    return bcrypt.compare(plainPassword, storedPassword);
  }
  return storedPassword === plainPassword || storedPassword === sha256Pass;
}

// ============================================================
// HEALTH CHECK
// ============================================================
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Uzhavan Connect + 3D IoT API',
    supabaseConnected: Boolean(supabase),
    timestamp: new Date().toISOString()
  });
});

// ============================================================
// AUTHENTICATION ROUTES (LOGIN, REGISTER, EMAIL OTP RESET)
// ============================================================
app.post('/api/register', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { name, email, phone, role, address, password } = req.body;
    const normalizedRole = String(role || 'BUYER').toUpperCase();

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (normalizedRole !== 'BUYER' && normalizedRole !== 'DELIVERY') {
      return res.status(403).json({
        error: 'Public registration is restricted to Buyer and Delivery Person accounts only.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    // Store lowercase role to satisfy PostgreSQL users_role_check constraints
    const dbRole = normalizedRole.toLowerCase();

    const { data: created, error } = await supabase
      .from('users')
      .insert([
        {
          name: name.trim(),
          email: cleanEmail,
          phone: (phone || '').trim(),
          role: dbRole,
          address: (address || '').trim(),
          password: hashedPassword
        }
      ])
      .select()
      .single();

    if (error) throw error;

    const safeUser = sanitizeUser(created);
    res.status(201).json({
      message: 'Account created successfully!',
      user: safeUser,
      token: generateToken(safeUser)
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Registration failed.' });
  }
});

app.post('/api/login', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (error) throw error;
    if (!user) {
      return res.status(401).json({ error: 'No account found with this email address.' });
    }

    const storedPass = user.password || user.password_hash || '';
    const isValid = await verifyPassword(password, storedPass);

    if (!isValid) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    const safeUser = sanitizeUser(user);
    res.json({
      message: 'Login successful.',
      user: safeUser,
      token: generateToken(safeUser)
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Login failed.' });
  }
});

app.post('/api/forgot-password', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const cleanEmail = String(req.body.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Registered email address is required.' });
    }

    const { data: user } = await supabase
      .from('users')
      .select('id, email')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (!user) {
      return res.status(404).json({ error: 'No registered user found with this email.' });
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    otpStore.set(cleanEmail, { otp, expiresAt: Date.now() + 10 * 60 * 1000 });

    res.json({
      message: `Verification OTP generated for ${cleanEmail} (Demo OTP: ${otp}).`
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to generate OTP.' });
  }
});

app.post('/api/reset-password', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const cleanEmail = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();
    const newPassword = String(req.body.newPassword || '');

    if (!cleanEmail || !otp || !newPassword) {
      return res.status(400).json({ error: 'Email, OTP, and new password are required.' });
    }

    const record = otpStore.get(cleanEmail);
    if (!record || record.otp !== otp || Date.now() > record.expiresAt) {
      return res.status(400).json({ error: 'Invalid or expired 6-digit OTP.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const { error } = await supabase
      .from('users')
      .update({ password: hashedPassword })
      .ilike('email', cleanEmail);

    if (error) throw error;
    otpStore.delete(cleanEmail);

    res.json({ message: 'Password updated successfully! Please log in.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to reset password.' });
  }
});

// ============================================================
// IOT TELEMETRY + WILDLIFE INTRUSION ALERTS (WOKWI / ESP32)
// ============================================================
async function handleIngestIot(req, res) {
  if (!ensureSupabase(res)) return;
  try {
    const {
      device_id = 'ESP32-FARM-01',
      farmer_id = 'SEC25SC059',
      temperature,
      humidity,
      soil_moisture,
      ph,
      soil_ph,
      pump_status = 'AUTO',
      wildlife_detected = false
    } = req.body;

    const resolvedPh = Number(ph ?? soil_ph ?? 6.7);
    const payload = {
      device_id: String(device_id),
      farmer_id: String(farmer_id),
      temperature: Number(temperature ?? 29.2),
      humidity: Number(humidity ?? 64),
      soil_moisture: Number(soil_moisture ?? 52),
      ph: resolvedPh,
      soil_ph: resolvedPh,
      pump_status: String(pump_status || 'AUTO'),
      wildlife_detected: Boolean(wildlife_detected)
    };

    const { data, error } = await supabase
      .from('iot_readings')
      .insert([payload])
      .select()
      .single();

    if (error) throw error;
    res.status(200).json({ success: true, reading: data });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to save IoT telemetry.' });
  }
}

app.post('/api/iot', handleIngestIot);
app.post('/api/iot/readings', handleIngestIot);

app.get('/api/iot/latest', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { data, error } = await supabase
      .from('iot_readings')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    res.json({
      reading: data || {
        device_id: 'ESP32-FARM-01',
        temperature: 29.2,
        humidity: 64,
        soil_moisture: 52,
        ph: 6.7,
        soil_ph: 6.7,
        pump_status: 'AUTO',
        wildlife_detected: false,
        created_at: new Date().toISOString()
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to fetch latest telemetry.' });
  }
});

// ============================================================
// MARKETPLACE PRODUCTS CRUD (GALLERY PHOTOS + FARMER & ADMIN)
// ============================================================
app.get('/api/products', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('id', { ascending: false });

    if (error) throw error;

    const normalized = (data || []).map((p) => ({
      ...p,
      price: Number(p.price ?? p.price_per_kg ?? 0),
      quantity: Number(p.quantity ?? p.stock_kg ?? 50),
      unit: p.unit || 'kg'
    }));

    res.json({ products: normalized });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load products.' });
  }
});

app.post('/api/products', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const {
      name,
      price,
      quantity = 50,
      unit = 'kg',
      category = 'Fresh Produce',
      image_url = '',
      farmer_id = '',
      farmer_name = 'Verified Farmer',
      farmer_phone = ''
    } = req.body;

    if (!name || price === undefined) {
      return res.status(400).json({ error: 'Crop name and price are required.' });
    }

    const numericPrice = Number(price);
    const { data, error } = await supabase
      .from('products')
      .insert([
        {
          name: name.trim(),
          price: numericPrice,
          price_per_kg: numericPrice,
          quantity: Number(quantity),
          unit,
          category,
          image_url,
          farmer_id: String(farmer_id || ''),
          farmer_name,
          farmer_phone
        }
      ])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ message: 'Crop added successfully!', product: data });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to add crop.' });
  }
});

app.put('/api/products/:id', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const { actor_role, actor_id, name, price, quantity, image_url } = req.body;
    const role = String(actor_role || '').toUpperCase();

    const { data: existing, error: fetchErr } = await supabase
      .from('products')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) return res.status(404).json({ error: 'Product not found.' });

    if (
      role !== 'ADMIN' &&
      !(role === 'FARMER' && (!existing.farmer_id || String(existing.farmer_id) === String(actor_id)))
    ) {
      return res.status(403).json({ error: 'You do not have permission to edit this crop.' });
    }

    const numericPrice = Number(price ?? existing.price ?? 0);
    const updates = {
      name: name ? name.trim() : existing.name,
      price: numericPrice,
      price_per_kg: numericPrice,
      quantity: Number(quantity ?? existing.quantity ?? 50),
      image_url: image_url !== undefined ? image_url : existing.image_url
    };

    const { data, error } = await supabase
      .from('products')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    res.json({ message: 'Crop updated!', product: data });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update crop.' });
  }
});

app.delete('/api/products/:id', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const role = String(req.query.actor_role || '').toUpperCase();
    const actorId = String(req.query.actor_id || '');

    const { data: existing } = await supabase
      .from('products')
      .select('id, farmer_id')
      .eq('id', id)
      .maybeSingle();

    if (!existing) return res.status(404).json({ error: 'Product not found.' });

    if (
      role !== 'ADMIN' &&
      !(role === 'FARMER' && (!existing.farmer_id || String(existing.farmer_id) === actorId))
    ) {
      return res.status(403).json({ error: 'You do not have permission to delete this crop.' });
    }

    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) throw error;
    res.json({ message: 'Crop deleted.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to delete crop.' });
  }
});

// ============================================================
// CROSS-ROLE ORDERS, ATOMIC LOCK & ADMIN CRUD
// ============================================================
app.get('/api/orders', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const role = String(req.query.role || 'BUYER').toUpperCase();
    const userId = String(req.query.userId || '').trim();
    const email = String(req.query.email || '').trim().toLowerCase();

    const { data: allOrders, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    const rows = allOrders || [];

    let filtered = rows;
    if (role === 'BUYER') {
      filtered = rows.filter(
        (o) =>
          (userId && String(o.buyer_id || o.user_id || '') === userId) ||
          (email && String(o.buyer_email || '').toLowerCase() === email)
      );
    } else if (role === 'FARMER') {
      filtered = rows.filter((o) => {
        if (userId && String(o.farmer_id || '') === userId) return true;
        const items = Array.isArray(o.items) ? o.items : [];
        return items.some((it) => userId && String(it.farmer_id || '') === userId);
      });
      if (filtered.length === 0) filtered = rows;
    }

    res.json({ orders: filtered });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load orders.' });
  }
});

app.post('/api/orders', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const {
      buyer_id,
      buyer_name,
      buyer_email,
      buyer_phone,
      address,
      items = [],
      total_amount,
      payment_method = 'COD'
    } = req.body;

    if (!address || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Delivery address and at least one basket item are required.' });
    }

    const firstItem = items[0] || {};
    const orderCode = `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const newOrder = {
      order_code: orderCode,
      buyer_id: String(buyer_id || ''),
      buyer_name: buyer_name || 'Buyer',
      buyer_email: buyer_email || '',
      buyer_phone: buyer_phone || '',
      farmer_id: String(firstItem.farmer_id || ''),
      farmer_name: firstItem.farmer_name || 'Verified Farmer',
      farmer_phone: firstItem.farmer_phone || '',
      address,
      delivery_address: address,
      items,
      total_amount: Number(total_amount || 0),
      payment_method,
      status: 'Pending',
      delivery_status: 'Pending'
    };

    const { data, error } = await supabase
      .from('orders')
      .insert([newOrder])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({
      message: `Order ${orderCode} placed! Delivery partners have been notified.`,
      order: data
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to place order.' });
  }
});

app.post('/api/orders/:id/claim', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const { delivery_person_id, delivery_person_name, delivery_person_phone } = req.body;

    const { data: current, error: fetchErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!current) return res.status(404).json({ error: 'Order not found.' });

    if (current.delivery_person_id && String(current.delivery_person_id) !== String(delivery_person_id)) {
      return res.status(409).json({
        error: `This order was already claimed by ${current.delivery_person_name || 'another partner'}.`
      });
    }

    const { data, error } = await supabase
      .from('orders')
      .update({
        delivery_person_id: String(delivery_person_id || ''),
        claimed_by: String(delivery_person_id || ''),
        delivery_person_name: delivery_person_name || 'Delivery Partner',
        delivery_person_phone: delivery_person_phone || '',
        status: 'Out for Delivery',
        delivery_status: 'Out for Delivery'
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    res.json({ message: 'Order exclusively locked and claimed!', order: data });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to claim order.' });
  }
});

app.patch('/api/orders/:id/status', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const nextStatus = req.body.status || req.body.delivery_status || 'Pending';

    const { data, error } = await supabase
      .from('orders')
      .update({ status: nextStatus, delivery_status: nextStatus })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    res.json({ message: `Status updated to ${nextStatus}.`, order: data });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update status.' });
  }
});

app.put('/api/orders/:id', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const role = String(req.body.actor_role || '').toUpperCase();
    if (role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only Admin can edit order details.' });
    }

    const { buyer_name, buyer_phone, address, total_amount, status, delivery_person_name } = req.body;
    const { data, error } = await supabase
      .from('orders')
      .update({
        buyer_name,
        buyer_phone,
        address,
        delivery_address: address,
        total_amount: Number(total_amount || 0),
        status,
        delivery_status: status,
        delivery_person_name
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    res.json({ message: 'Order updated by Admin.', order: data });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update order.' });
  }
});

app.delete('/api/orders/:id', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const role = String(req.query.actor_role || '').toUpperCase();
    if (role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only Admin can delete orders.' });
    }

    const { error } = await supabase.from('orders').delete().eq('id', id);
    if (error) throw error;
    res.json({ message: 'Order deleted.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to delete order.' });
  }
});

// ============================================================
// ADMIN USER MANAGEMENT CRUD
// ============================================================
app.get('/api/users', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, name, email, phone, role, address, created_at')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json({
      users: (data || []).map((u) => ({
        ...u,
        role: String(u.role || 'buyer').toUpperCase()
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load users.' });
  }
});

app.put('/api/users/:id', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const role = String(req.body.actor_role || '').toUpperCase();
    if (role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only Admin can edit user accounts.' });
    }

    const { name, email, phone, role: userRole, address } = req.body;
    const { data, error } = await supabase
      .from('users')
      .update({
        name,
        email: String(email || '').trim().toLowerCase(),
        phone,
        role: String(userRole || 'buyer').toLowerCase(),
        address
      })
      .eq('id', id)
      .select('id, name, email, phone, role, address')
      .single();

    if (error) throw error;
    res.json({ message: 'User updated.', user: sanitizeUser(data) });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update user.' });
  }
});

app.delete('/api/users/:id', async (req, res) => {
  if (!ensureSupabase(res)) return;
  try {
    const { id } = req.params;
    const role = String(req.query.actor_role || '').toUpperCase();
    if (role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only Admin can delete user accounts.' });
    }

    const { error } = await supabase.from('users').delete().eq('id', id);
    if (error) throw error;
    res.json({ message: 'User deleted.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to delete user.' });
  }
});

// ============================================================
// SPA FALLBACK FOR FRONTEND ROUTES
// ============================================================
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Uzhavan Connect server running on port ${PORT}`);
  });
}

module.exports = app;
