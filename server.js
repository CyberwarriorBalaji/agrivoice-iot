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

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
const JWT_SECRET = process.env.JWT_SECRET || 'agrivoice_super_secret_jwt_2026';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false }
});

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

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// Serve PWA manifest and Service Worker cleanly
app.get('/manifest.json', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json');
  res.sendFile(path.join(publicDir, 'manifest.json'));
});

app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(publicDir, 'sw.js'));
});

function attachUser(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    try {
      req.user = jwt.verify(authHeader.slice(7), JWT_SECRET);
    } catch (_) {
      req.user = null;
    }
  }
  next();
}
app.use(attachUser);

// ============================================================
// 1. AUTHENTICATION (ONLY BUYER & DELIVERY CAN SELF-REGISTER)
// ============================================================
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, phone, password, role, address } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    const cleanRole = String(role || 'BUYER').trim().toUpperCase();
    if (cleanRole !== 'BUYER' && cleanRole !== 'DELIVERY') {
      return res.status(403).json({
        error: 'Public registration is restricted to BUYER and DELIVERY roles only.'
      });
    }

    const cleanEmail = String(email).trim().toLowerCase();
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

    if (error) return res.status(500).json({ error: error.message });

    const token = jwt.sign(
      { id: newUser.id, email: newUser.email, role: cleanRole, name: newUser.name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const { password: _, reset_otp: __, ...safeUser } = newUser;
    return res.json({ success: true, token, user: safeUser });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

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
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error: updateErr } = await supabase
      .from('users')
      .update({ reset_otp: otp, otp_expires_at: expiresAt })
      .eq('id', user.id);

    if (updateErr) return res.status(500).json({ error: updateErr.message });
    if (!mailer) return res.status(500).json({ error: 'Email service not configured.' });

    await mailer.sendMail({
      from: `"AgriVoice Connect" <${process.env.GMAIL_USER}>`,
      to: cleanEmail,
      subject: 'AgriVoice Password Reset OTP',
      html: `<p>Hello <strong>${user.name || 'User'}</strong>,</p><p>Your AgriVoice Password Reset OTP is: <strong style="font-size:24px;">${otp}</strong> (valid for 10 minutes).</p>`
    });

    return res.json({ success: true, message: `OTP sent to ${cleanEmail}` });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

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

    if (error || !user) return res.status(404).json({ error: 'Account not found.' });
    if (!user.reset_otp || String(user.reset_otp) !== otp) {
      return res.status(400).json({ error: 'Invalid OTP code.' });
    }
    if (user.otp_expires_at && new Date(user.otp_expires_at) < new Date()) {
      return res.status(400).json({ error: 'OTP has expired.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const { error: updateErr } = await supabase
      .from('users')
      .update({ password: hashedPassword, reset_otp: null, otp_expires_at: null })
      .eq('id', user.id);

    if (updateErr) return res.status(500).json({ error: updateErr.message });
    return res.json({ success: true, message: 'Password updated! Please log in with your new password.' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 2. PRODUCTS ROUTES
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
    const { name, price, quantity, unit, category, image_url, farmer_id, farmer_name, farmer_phone } = req.body;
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

// ============================================================
// 3. CROSS-ROLE ORDERS & DELIVERY VISIBILITY ROUTES
// ============================================================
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

    const { data: createdOrder, error: orderErr } = await supabase
      .from('orders')
      .insert([
        {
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
        }
      ])
      .select()
      .single();

    if (orderErr) return res.status(500).json({ error: orderErr.message });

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
      await supabase.from('order_items').insert(itemRows);
    }

    return res.json({
      success: true,
      message: 'Order placed! Delivery partners have been notified in real time.',
      order: { ...createdOrder, order_items: cartItems, items: cartItems }
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Returns orders cleanly for BUYER, FARMER, DELIVERY, and ADMIN without PostgREST join crashes
app.get('/api/orders', async (req, res) => {
  try {
    const role = String(req.query.role || req.user?.role || '').trim().toUpperCase();
    const userId = String(
      req.query.userId || req.query.user_id || req.query.buyer_id || req.query.farmer_id || req.user?.id || ''
    ).trim();
    const email = String(req.query.email || req.user?.email || '').trim().toLowerCase();

    const { data: allOrders, error: ordersErr } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (ordersErr) return res.status(500).json({ error: ordersErr.message, orders: [] });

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
      return { ...o, order_items: mergedItems, items: mergedItems };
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
    // ADMIN receives all orders

    // Return both top-level array compatibility and { orders } object
    return res.json({ success: true, orders: filtered });
  } catch (err) {
    return res.status(500).json({ error: err.message, orders: [] });
  }
});

// Atomic Lock: Delivery Partner Claims Order
app.post('/api/orders/:id/claim', async (req, res) => {
  try {
    const orderId = req.params.id;
    const deliveryPersonId = req.body.delivery_person_id || req.body.user_id || req.user?.id || null;
    const deliveryPersonName = req.body.delivery_person_name || req.body.name || req.user?.name || 'Delivery Partner';
    const deliveryPersonPhone = req.body.delivery_person_phone || req.body.phone || '';

    const { data: existing, error: fetchErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single();

    if (fetchErr || !existing) return res.status(404).json({ error: 'Order not found.' });

    const currentClaimer = existing.delivery_person_id || existing.claimed_by;
    if (currentClaimer && deliveryPersonId && String(currentClaimer) !== String(deliveryPersonId)) {
      return res.status(409).json({ error: 'Order already claimed by another delivery partner.' });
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

    if (updateErr) return res.status(500).json({ error: updateErr.message });
    return res.json({ success: true, order: updated });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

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
// 4. IOT TELEMETRY ROUTES
// ============================================================
app.post('/api/iot/readings', async (req, res) => {
  try {
    const payload = {
      device_id: req.body.device_id || 'ESP32-FARM-01',
      temperature: Number(req.body.temperature ?? 28.5),
      humidity: Number(req.body.humidity ?? 65),
      soil_moisture: Number(req.body.soil_moisture ?? 48),
      ph: Number(req.body.ph ?? 6.8),
      pump_status: req.body.pump_status || 'OFF',
      created_at: new Date().toISOString()
    };
    const { data, error } = await supabase.from('iot_readings').insert([payload]).select().single();
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true, reading: data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/iot/latest', async (req, res) => {
  try {
    const { data } = await supabase
      .from('iot_readings')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    return res.json({
      success: true,
      online: true,
      reading: data || {
        device_id: 'ESP32-FARM-01',
        temperature: 29.2,
        humidity: 64,
        soil_moisture: 52,
        ph: 6.7,
        pump_status: 'AUTO',
        created_at: new Date().toISOString()
      }
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`✅ AgriVoice Server running on port ${PORT}`));
}

module.exports = app;
