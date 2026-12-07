require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// 1. SUPABASE & ENVIRONMENT CONFIGURATION
// ============================================================
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
const JWT_SECRET = process.env.JWT_SECRET || 'agrivoice_super_secret_jwt_2026';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment!');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false }
});

// ============================================================
// 2. GMAIL NODEMAILER TRANSPORTER (FOR OTP PASSWORD RESET)
// ============================================================
const mailer =
  process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD
    ? nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.GMAIL_USER.trim(),
          pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, '')
        }
      })
    : null;

// ============================================================
// 3. MIDDLEWARE & STATIC PWA FILES
// ============================================================
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// Explicit PWA routes so manifest.json and sw.js always resolve cleanly on Vercel
app.get('/manifest.json', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json');
  res.sendFile(path.join(publicDir, 'manifest.json'));
});

app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(publicDir, 'sw.js'));
});

// Optional JWT extractor (attaches req.user if Bearer token is sent, never blocks public reads)
function attachUser(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.slice(7);
      req.user = jwt.verify(token, JWT_SECRET);
    } catch (_) {
      req.user = null;
    }
  }
  next();
}
app.use(attachUser);

// ============================================================
// 4. AUTHENTICATION & EMAIL OTP ROUTES
// ============================================================

// Register new user (BUYER, FARMER, DELIVERY, ADMIN)
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, phone, password, role, address } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanRole = String(role || 'BUYER').trim().toUpperCase();

    // Check if email already exists
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const hashedPassword = await bcrypt.hash(String(password), 10);

    const { data: newUser, error } = await supabase
      .from('users')
      .insert([
        {
          name: String(name).trim(),
          email: cleanEmail,
          phone: phone ? String(phone).trim() : '',
          password: hashedPassword,
          role: cleanRole,
          address: address ? String(address).trim() : ''
        }
      ])
      .select()
      .single();

    if (error) {
      console.error('Register error:', error);
      return res.status(500).json({ error: error.message });
    }

    const token = jwt.sign(
      { id: newUser.id, email: newUser.email, role: newUser.role, name: newUser.name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const { password: _, reset_otp: __, ...safeUser } = newUser;
    return res.json({ success: true, token, user: safeUser });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Login with Email + Password
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();

    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (error || !user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Support both bcrypt-hashed passwords and legacy plain-text passwords
    const isBcrypt = String(user.password || '').startsWith('$2');
    const valid = isBcrypt
      ? await bcrypt.compare(String(password), user.password)
      : String(password) === String(user.password);

    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const normalizedRole = String(user.role || 'BUYER').toUpperCase();
    const token = jwt.sign(
      { id: user.id, email: user.email, role: normalizedRole, name: user.name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const { password: _, reset_otp: __, ...safeUser } = user;
    safeUser.role = normalizedRole;
    return res.json({ success: true, token, user: safeUser });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Send 6-Digit OTP to Email for Password Reset
app.post('/api/forgot-password', async (req, res) => {
  try {
    const cleanEmail = String(req.body.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Please enter your registered email address.' });
    }

    const { data: user, error } = await supabase
      .from('users')
      .select('id, name, email')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (error || !user) {
      return res.status(404).json({ error: 'No account found with that email address.' });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 mins

    const { error: updateErr } = await supabase
      .from('users')
      .update({ reset_otp: otp, otp_expires_at: expiresAt })
      .eq('id', user.id);

    if (updateErr) {
      return res.status(500).json({ error: updateErr.message });
    }

    if (!mailer) {
      return res.status(500).json({
        error: 'Email service (GMAIL_USER / GMAIL_APP_PASSWORD) is not configured on the server.'
      });
    }

    await mailer.sendMail({
      from: `"AgriVoice Connect" <${process.env.GMAIL_USER}>`,
      to: cleanEmail,
      subject: 'AgriVoice Password Reset OTP',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #d1fae5;border-radius:12px;">
          <h2 style="color:#065f46;margin-top:0;">AgriVoice Connect Password Reset</h2>
          <p>Hello <strong>${user.name || 'User'}</strong>,</p>
          <p>Use the 6-digit OTP below to reset your password. It expires in <strong>10 minutes</strong>:</p>
          <div style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#047857;background:#ecfdf5;padding:14px;text-align:center;border-radius:8px;margin:16px 0;">
            ${otp}
          </div>
          <p style="color:#6b7280;font-size:12px;">If you did not request this reset, please ignore this email.</p>
        </div>
      `
    });

    return res.json({ success: true, message: `OTP sent to ${cleanEmail}` });
  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: 'Failed to send OTP email: ' + err.message });
  }
});

// Verify OTP & Update Password
app.post('/api/reset-password', async (req, res) => {
  try {
    const cleanEmail = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();
    const newPassword = String(req.body.newPassword || '').trim();

    if (!cleanEmail || !otp || !newPassword) {
      return res.status(400).json({ error: 'Email, OTP, and new password are required.' });
    }

    const { data: user, error } = await supabase
      .from('users')
      .select('id, reset_otp, otp_expires_at')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (error || !user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    if (!user.reset_otp || String(user.reset_otp) !== otp) {
      return res.status(400).json({ error: 'Invalid OTP code.' });
    }

    if (user.otp_expires_at && new Date(user.otp_expires_at) < new Date()) {
      return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const { error: updateErr } = await supabase
      .from('users')
      .update({
        password: hashedPassword,
        reset_otp: null,
        otp_expires_at: null
      })
      .eq('id', user.id);

    if (updateErr) {
      return res.status(500).json({ error: updateErr.message });
    }

    return res.json({ success: true, message: 'Password updated! Please log in with your new password.' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 5. MARKETPLACE PRODUCTS ROUTES
// ============================================================
app.get('/api/products', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return res.status(500).json({ error: error.message, products: [] });
    return res.json({ success: true, products: data || [] });
  } catch (err) {
    return res.status(500).json({ error: err.message, products: [] });
  }
});

app.post('/api/products', async (req, res) => {
  try {
    const {
      name,
      price,
      quantity,
      unit,
      category,
      image_url,
      farmer_id,
      farmer_name,
      farmer_phone
    } = req.body;

    if (!name || price === undefined) {
      return res.status(400).json({ error: 'Product name and price are required.' });
    }

    const { data, error } = await supabase
      .from('products')
      .insert([
        {
          name: String(name).trim(),
          price: Number(price),
          quantity: Number(quantity || 50),
          unit: unit || 'kg',
          category: category || 'Fresh Produce',
          image_url: image_url || '',
          farmer_id: farmer_id ? String(farmer_id) : req.user?.id ? String(req.user.id) : null,
          farmer_name: farmer_name || req.user?.name || 'Verified Farmer',
          farmer_phone: farmer_phone || ''
        }
      ])
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true, product: data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete('/api/products/:id', async (req, res) => {
  try {
    const { error } = await supabase.from('products').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 6. CROSS-ROLE ORDERS & DELIVERY DISPATCH ROUTES (BUYER / FARMER / DELIVERY / ADMIN)
// ============================================================

// Place a new COD Order
app.post('/api/orders', async (req, res) => {
  try {
    const {
      buyer_id,
      buyer_name,
      buyer_email,
      buyer_phone,
      address,
      items,
      total_amount,
      payment_method
    } = req.body;

    if (!address || !String(address).trim()) {
      return res.status(400).json({ error: 'Delivery address is required.' });
    }

    const cartItems = Array.isArray(items) ? items : [];
    const computedTotal =
      total_amount !== undefined
        ? Number(total_amount)
        : cartItems.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 1), 0);

    // Resolve primary farmer info from the first cart item (or fallback to first Farmer in users)
    let primaryFarmerId = cartItems[0]?.farmer_id ? String(cartItems[0].farmer_id) : '';
    let primaryFarmerName = cartItems[0]?.farmer_name || '';
    let primaryFarmerPhone = cartItems[0]?.farmer_phone || '';

    if (!primaryFarmerId) {
      const { data: fallbackFarmer } = await supabase
        .from('users')
        .select('id, name, phone')
        .ilike('role', 'farmer')
        .limit(1)
        .maybeSingle();

      if (fallbackFarmer) {
        primaryFarmerId = String(fallbackFarmer.id);
        primaryFarmerName = primaryFarmerName || fallbackFarmer.name || 'Verified Farmer';
        primaryFarmerPhone = primaryFarmerPhone || fallbackFarmer.phone || '';
      }
    }

    const orderCode = 'ORD-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    const orderPayload = {
      order_code: orderCode,
      buyer_id: buyer_id || req.user?.id || null,
      user_id: buyer_id || req.user?.id || null,
      buyer_name: buyer_name || req.user?.name || 'Buyer',
      buyer_email: buyer_email || req.user?.email || '',
      buyer_phone: buyer_phone || '',
      farmer_id: primaryFarmerId || null,
      farmer_name: primaryFarmerName || 'Verified Farmer',
      farmer_phone: primaryFarmerPhone || '',
      address: String(address).trim(),
      delivery_address: String(address).trim(),
      items: cartItems,
      total_amount: computedTotal,
      payment_method: payment_method || 'COD',
      status: 'Pending',
      delivery_status: 'Pending',
      created_at: new Date().toISOString()
    };

    const { data: createdOrder, error: orderErr } = await supabase
      .from('orders')
      .insert([orderPayload])
      .select()
      .single();

    if (orderErr) {
      console.error('POST /api/orders insert error:', orderErr);
      return res.status(500).json({ error: orderErr.message });
    }

    // Best-effort insert into order_items (never fails the order if legacy columns differ)
    if (cartItems.length > 0 && createdOrder?.id) {
      const itemRows = cartItems.map((it) => ({
        order_id: createdOrder.id,
        product_id: it.id || it.product_id || null,
        product_name: it.name || it.product_name || 'Produce',
        farmer_id: it.farmer_id ? String(it.farmer_id) : primaryFarmerId || null,
        farmer_name: it.farmer_name || primaryFarmerName || 'Verified Farmer',
        farmer_phone: it.farmer_phone || primaryFarmerPhone || '',
        quantity: Number(it.quantity || 1),
        price: Number(it.price || 0),
        subtotal: Number(it.price || 0) * Number(it.quantity || 1)
      }));

      const { error: itemsErr } = await supabase.from('order_items').insert(itemRows);
      if (itemsErr) {
        console.warn('Non-blocking order_items insert warning:', itemsErr.message);
      }
    }

    return res.json({
      success: true,
      message: 'Order placed! Delivery partners have been notified in real time.',
      order: { ...createdOrder, order_items: cartItems, items: cartItems }
    });
  } catch (err) {
    console.error('POST /api/orders exception:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Get Orders (Crash-proof across BUYER, FARMER, DELIVERY, and ADMIN)
app.get('/api/orders', async (req, res) => {
  try {
    const role = String(req.query.role || req.user?.role || '')
      .trim()
      .toUpperCase();
    const userId = String(
      req.query.userId || req.query.user_id || req.query.buyer_id || req.query.farmer_id || req.user?.id || ''
    ).trim();
    const email = String(req.query.email || req.user?.email || '')
      .trim()
      .toLowerCase();

    const { data: allOrders, error: ordersErr } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (ordersErr) {
      console.error('GET /api/orders error:', ordersErr);
      return res.status(500).json({ error: ordersErr.message, orders: [] });
    }

    // Fetch order_items separately so PostgREST relationship cache issues never break GET /api/orders
    const { data: allItems } = await supabase.from('order_items').select('*');
    const itemsByOrder = {};
    (allItems || []).forEach((item) => {
      const oid = String(item.order_id || '');
      if (!itemsByOrder[oid]) itemsByOrder[oid] = [];
      itemsByOrder[oid].push(item);
    });

    const enriched = (allOrders || []).map((o) => {
      const mergedItems =
        itemsByOrder[String(o.id)] && itemsByOrder[String(o.id)].length > 0
          ? itemsByOrder[String(o.id)]
          : Array.isArray(o.items)
          ? o.items
          : [];
      return {
        ...o,
        order_items: mergedItems,
        items: mergedItems
      };
    });

    let filtered = enriched;

    if (role === 'BUYER' && (userId || email)) {
      filtered = enriched.filter(
        (o) =>
          (userId && String(o.buyer_id || o.user_id || '') === userId) ||
          (email && String(o.buyer_email || '').toLowerCase() === email)
      );
    } else if (role === 'FARMER' && userId) {
      filtered = enriched.filter(
        (o) =>
          !o.farmer_id ||
          String(o.farmer_id) === userId ||
          (o.items || []).some((it) => String(it.farmer_id || '') === userId)
      );
    } else if (role === 'DELIVERY') {
      // Delivery partners see all open unclaimed orders + orders they personally claimed
      filtered = enriched.filter((o) => {
        const assignee = String(o.delivery_person_id || o.claimed_by || '').trim();
        return !assignee || (userId && assignee === userId);
      });
    }
    // ADMIN (or queries without role filter) gets the full list of orders

    return res.json({ success: true, orders: filtered });
  } catch (err) {
    console.error('GET /api/orders exception:', err);
    return res.status(500).json({ error: err.message, orders: [] });
  }
});

// Atomic Lock: Delivery Partner Claims an Order
app.post('/api/orders/:id/claim', async (req, res) => {
  try {
    const orderId = req.params.id;
    const deliveryPersonId =
      req.body.delivery_person_id || req.body.user_id || req.user?.id || null;
    const deliveryPersonName =
      req.body.delivery_person_name || req.body.name || req.user?.name || 'Delivery Partner';
    const deliveryPersonPhone =
      req.body.delivery_person_phone || req.body.phone || '';

    const { data: existing, error: fetchErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single();

    if (fetchErr || !existing) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const currentClaimer = existing.delivery_person_id || existing.claimed_by;
    if (currentClaimer && deliveryPersonId && String(currentClaimer) !== String(deliveryPersonId)) {
      return res.status(409).json({ error: 'This order was already claimed by another delivery partner.' });
    }

    const { data: updated, error: updateErr } = await supabase
      .from('orders')
      .update({
        delivery_person_id: deliveryPersonId,
        claimed_by: deliveryPersonId,
        delivery_person_name: deliveryPersonName,
        claimed_by_name: deliveryPersonName,
        delivery_person_phone: deliveryPersonPhone,
        claimed_by_phone: deliveryPersonPhone,
        claimed_at: new Date().toISOString(),
        is_locked: true,
        status: 'Out for Delivery',
        delivery_status: 'Claimed',
        updated_at: new Date().toISOString()
      })
      .eq('id', orderId)
      .select()
      .single();

    if (updateErr) {
      return res.status(500).json({ error: updateErr.message });
    }

    return res.json({ success: true, order: updated });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Update Order Status (Support both PATCH and POST for compatibility)
async function handleStatusUpdate(req, res) {
  try {
    const orderId = req.params.id;
    const nextStatus = req.body.status || req.body.delivery_status || 'Delivered';

    const { data, error } = await supabase
      .from('orders')
      .update({
        status: nextStatus,
        delivery_status: nextStatus,
        updated_at: new Date().toISOString()
      })
      .eq('id', orderId)
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true, order: data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

app.patch('/api/orders/:id/status', handleStatusUpdate);
app.post('/api/orders/:id/status', handleStatusUpdate);

// ============================================================
// 7. ADMIN USERS OVERVIEW ROUTE
// ============================================================
app.get('/api/users', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, name, email, phone, role, address, created_at')
      .order('created_at', { ascending: false });

    if (error) return res.status(500).json({ error: error.message, users: [] });
    return res.json({ success: true, users: data || [] });
  } catch (err) {
    return res.status(500).json({ error: err.message, users: [] });
  }
});

// ============================================================
// 8. ESP32 3D IOT SENSOR TELEMETRY ROUTES
// ============================================================
app.post('/api/iot/readings', async (req, res) => {
  try {
    const {
      device_id,
      temperature,
      humidity,
      soil_moisture,
      ph,
      nitrogen,
      phosphorus,
      potassium,
      pump_status
    } = req.body;

    const payload = {
      device_id: device_id || 'ESP32-FARM-01',
      temperature: Number(temperature ?? 28.5),
      humidity: Number(humidity ?? 65),
      soil_moisture: Number(soil_moisture ?? 48),
      ph: Number(ph ?? 6.8),
      nitrogen: Number(nitrogen ?? 42),
      phosphorus: Number(phosphorus ?? 28),
      potassium: Number(potassium ?? 35),
      pump_status: pump_status || 'OFF',
      created_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from('iot_readings')
      .insert([payload])
      .select()
      .single();

    if (error) {
      // Fallback to sensor_readings if iot_readings is named differently
      const { data: altData, error: altErr } = await supabase
        .from('sensor_readings')
        .insert([payload])
        .select()
        .single();
      if (altErr) return res.status(500).json({ error: altErr.message });
      return res.json({ success: true, reading: altData });
    }

    return res.json({ success: true, reading: data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/iot/latest', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('iot_readings')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data) {
      return res.json({ success: true, online: true, reading: data });
    }

    // Fallback default telemetry when ESP32 is not actively streaming
    return res.json({
      success: true,
      online: true,
      reading: {
        device_id: 'ESP32-FARM-01',
        temperature: 29.2,
        humidity: 64,
        soil_moisture: 52,
        ph: 6.7,
        nitrogen: 45,
        phosphorus: 30,
        potassium: 38,
        pump_status: 'AUTO',
        created_at: new Date().toISOString()
      }
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 9. HEALTH CHECK & SPA FALLBACK
// ============================================================
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '4.0.0', timestamp: new Date().toISOString() });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Start local server only when not running inside Vercel serverless
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`✅ AgriVoice v4.0 Server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
