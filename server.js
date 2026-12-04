require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'agrivoice_secret_2026';

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://placeholder.supabase.co').trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder_key').trim();

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});

app.use(cors());
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function createGmailTransporter() {
  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').trim().replace(/\s+/g, '');
  if (!gmailUser || !gmailPass) {
    return null;
  }
  return {
    gmailUser,
    transporter: nodemailer.createTransport({
      service: 'gmail',
      auth: { user: gmailUser, pass: gmailPass }
    })
  };
}

function calculatePestRisk(temperature, humidity) {
  if (humidity > 75 && temperature > 28) return 'High (Fungal/Aphid Alert)';
  if (humidity > 65 || temperature > 32) return 'Moderate (Monitor Leaves)';
  return 'Low';
}

// Health & Email OTP Diagnostic Endpoint
app.get('/api/health', (req, res) => {
  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').trim().replace(/\s+/g, '');
  res.json({
    status: 'ok',
    version: '3.9.0',
    supabaseConfigured: !SUPABASE_URL.includes('placeholder'),
    emailOtpConfigured: Boolean(gmailUser && gmailPass),
    configuredSender: gmailUser ? gmailUser.replace(/(.{2}).+(@.+)/, '$1****$2') : null
  });
});

// Optional Test Email Endpoint (Verify Gmail App Password connection)
app.post('/api/test-email-setup', async (req, res) => {
  try {
    const { toEmail } = req.body;
    const mailer = createGmailTransporter();
    if (!mailer) {
      return res.status(400).json({
        error: 'GMAIL_USER or GMAIL_APP_PASSWORD is missing in .env / Vercel Environment Variables.'
      });
    }
    const target = isValidEmail(toEmail) ? toEmail.trim() : mailer.gmailUser;
    await mailer.transporter.verify();
    await mailer.transporter.sendMail({
      from: `"AgriVoice Connect" <${mailer.gmailUser}>`,
      to: target,
      subject: '✅ AgriVoice Gmail OTP Setup Connected!',
      html: `<p>Your AgriVoice Connect server is successfully linked to <strong>${mailer.gmailUser}</strong> for free unlimited Email OTPs!</p>`
    });
    res.json({ message: `Test email sent successfully to ${target}!` });
  } catch (err) {
    res.status(500).json({ error: `Gmail connection error: ${err.message}` });
  }
});

// Register (Buyers & Delivery Persons — Email ID is MANDATORY)
app.post('/api/register', async (req, res) => {
  try {
    const { name, phone, email, password, role, address } = req.body;
    if (!name || !phone || !email || !password || !role) {
      return res.status(400).json({ error: 'Name, Phone Number, Email ID, Password, and Role are all required' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid Email ID (e.g., name@gmail.com)' });
    }
    if (!['buyer', 'delivery'].includes(role)) {
      return res.status(403).json({ error: 'Only Buyers and Delivery Persons can self-register' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    // Check duplicate Email within the same role
    const { data: existingEmail } = await supabase
      .from('users')
      .select('id')
      .ilike('email', cleanEmail)
      .eq('role', role)
      .maybeSingle();

    if (existingEmail) {
      return res.status(409).json({ error: `This Email ID is already registered as a ${role}. Please log in or reset password.` });
    }

    // Check duplicate Phone within the same role
    const { data: existingPhone } = await supabase
      .from('users')
      .select('id')
      .eq('phone', cleanPhone)
      .eq('role', role)
      .maybeSingle();

    if (existingPhone) {
      return res.status(409).json({ error: `This phone number is already registered as a ${role}` });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const { data: newUser, error } = await supabase
      .from('users')
      .insert([{
        name: name.trim(),
        phone: cleanPhone,
        email: cleanEmail,
        password: hashedPassword,
        role,
        address: (address || '').trim()
      }])
      .select()
      .single();

    if (error) throw error;

    const token = jwt.sign(
      { id: newUser.id, role: newUser.role, name: newUser.name, phone: newUser.phone, email: newUser.email },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      message: 'Registration successful',
      token,
      user: {
        id: newUser.id,
        name: newUser.name,
        phone: newUser.phone,
        email: newUser.email,
        role: newUser.role,
        address: newUser.address
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Registration failed' });
  }
});

// Login (Buyer & Delivery MUST login with Email ID; Farmer uses Farmer ID / Email; Admin uses Email / Phone)
app.post('/api/login', async (req, res) => {
  try {
    const { role, identifier, password } = req.body;
    if (!role || !identifier || !password) {
      return res.status(400).json({ error: 'Role, Login ID / Email, and Password are required' });
    }

    const cleanId = identifier.trim();
    let query = supabase.from('users').select('*').eq('role', role);

    if (role === 'buyer' || role === 'delivery') {
      if (!isValidEmail(cleanId)) {
        return res.status(400).json({
          error: `${role === 'buyer' ? 'Buyers' : 'Delivery Persons'} must log in using their registered Email ID (e.g., name@gmail.com).`
        });
      }
      query = query.ilike('email', cleanId.toLowerCase());
    } else if (role === 'farmer') {
      query = query.or(`farmer_id.ilike.${cleanId},email.ilike.${cleanId},phone.eq.${cleanId}`);
    } else {
      query = query.or(`email.ilike.${cleanId},phone.eq.${cleanId}`);
    }

    const { data: users, error } = await query;
    if (error) throw error;

    if (!users || users.length === 0) {
      return res.status(401).json({
        error: (role === 'buyer' || role === 'delivery')
          ? `No ${role} account found with this Email ID`
          : role === 'farmer'
          ? 'Invalid Farmer ID, Email, or Phone'
          : 'Invalid Admin Email or Phone'
      });
    }

    const user = users[0];
    let validPassword = false;
    if (user.password.startsWith('$2a$') || user.password.startsWith('$2b$')) {
      validPassword = await bcrypt.compare(password, user.password);
    } else {
      validPassword = user.password === password;
    }

    if (!validPassword) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
        name: user.name,
        phone: user.phone,
        email: user.email,
        farmer_id: user.farmer_id
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
        farmer_id: user.farmer_id,
        address: user.address
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Login failed' });
  }
});

// Forgot Password - Send 6-Digit Email OTP via Gmail
app.post('/api/forgot-password/send-otp', async (req, res) => {
  try {
    const { role, identifier } = req.body;
    if (!role || !identifier) {
      return res.status(400).json({ error: 'Role and Email ID / Farmer ID are required' });
    }

    const mailer = createGmailTransporter();
    if (!mailer) {
      return res.status(500).json({
        error: 'GMAIL_USER and GMAIL_APP_PASSWORD are not configured in .env / Vercel Environment Variables.'
      });
    }

    const cleanId = identifier.trim();
    let query = supabase.from('users').select('*').eq('role', role);

    if (role === 'buyer' || role === 'delivery') {
      if (!isValidEmail(cleanId)) {
        return res.status(400).json({ error: 'Please enter your registered Email ID (e.g., name@gmail.com)' });
      }
      query = query.ilike('email', cleanId.toLowerCase());
    } else if (role === 'farmer') {
      query = query.or(`farmer_id.ilike.${cleanId},email.ilike.${cleanId},phone.eq.${cleanId}`);
    } else {
      query = query.or(`email.ilike.${cleanId},phone.eq.${cleanId}`);
    }

    const { data: users, error } = await query;
    if (error) throw error;

    if (!users || users.length === 0) {
      return res.status(404).json({
        error: `No ${role.toUpperCase()} account found with "${cleanId}"`
      });
    }

    const user = users[0];
    if (!isValidEmail(user.email)) {
      return res.status(400).json({
        error: 'No valid Email ID is linked to this account. Ask Admin to add your Email ID.'
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error: updateErr } = await supabase
      .from('users')
      .update({ reset_otp: otp, otp_expires_at: expiresAt })
      .eq('id', user.id);

    if (updateErr) throw updateErr;

    await mailer.transporter.sendMail({
      from: `"AgriVoice Support" <${mailer.gmailUser}>`,
      to: user.email,
      subject: 'AgriVoice Password Reset OTP',
      html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: auto; padding: 24px; border: 1px solid #d1fae5; border-radius: 12px; background: #f0fdf4;">
          <h2 style="color: #065f46; margin-top: 0;">🌾 AgriVoice Password Reset</h2>
          <p style="color: #1f2937;">Hello <strong>${user.name}</strong> (${user.role.toUpperCase()}),</p>
          <p style="color: #374151;">Your 6-digit One-Time Password (OTP) to reset your AgriVoice password is:</p>
          <div style="background: #ffffff; border: 2px dashed #10b981; border-radius: 10px; padding: 14px; text-align: center; margin: 18px 0;">
            <span style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #059669;">${otp}</span>
          </div>
          <p style="color: #4b5563; font-size: 13px;">This OTP is valid for <strong>10 minutes</strong>. Do not share this code with anyone.</p>
        </div>
      `
    });

    const maskedEmail = user.email.replace(/(.{2}).+(@.+)/, '$1****$2');
    res.json({
      message: `6-digit OTP sent to ${maskedEmail}`,
      maskedEmail
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to send Email OTP' });
  }
});

// Forgot Password - Verify OTP & Reset
app.post('/api/forgot-password/reset', async (req, res) => {
  try {
    const { role, identifier, otp, newPassword } = req.body;
    if (!role || !identifier || !otp || !newPassword) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const cleanId = identifier.trim();
    let query = supabase.from('users').select('*').eq('role', role);

    if (role === 'buyer' || role === 'delivery') {
      query = query.ilike('email', cleanId.toLowerCase());
    } else if (role === 'farmer') {
      query = query.or(`farmer_id.ilike.${cleanId},email.ilike.${cleanId},phone.eq.${cleanId}`);
    } else {
      query = query.or(`email.ilike.${cleanId},phone.eq.${cleanId}`);
    }

    const { data: users, error } = await query;
    if (error) throw error;
    if (!users || users.length === 0) return res.status(404).json({ error: 'Account not found' });

    const user = users[0];
    if (!user.reset_otp || user.reset_otp !== otp.trim()) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }
    if (user.otp_expires_at && new Date(user.otp_expires_at) < new Date()) {
      return res.status(400).json({ error: 'OTP expired. Please request a new OTP.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const { error: resetErr } = await supabase
      .from('users')
      .update({ password: hashedPassword, reset_otp: null, otp_expires_at: null })
      .eq('id', user.id);

    if (resetErr) throw resetErr;
    res.json({ message: 'Password updated successfully!' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to reset password' });
  }
});

// Admin: Create Farmer or User (Email mandatory for Buyer/Delivery, recommended for Farmer/Admin)
app.post('/api/admin/users', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    const { name, phone, email, password, role, farmer_id, address } = req.body;
    if (!name || !phone || !password || !role) {
      return res.status(400).json({ error: 'Name, phone, password, and role are required' });
    }
    if ((role === 'buyer' || role === 'delivery') && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Valid Email ID is mandatory for Buyer and Delivery accounts' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const { data, error } = await supabase
      .from('users')
      .insert([{
        name: name.trim(),
        phone: phone.trim(),
        email: email ? email.trim().toLowerCase() : null,
        password: hashedPassword,
        role,
        farmer_id: role === 'farmer' ? (farmer_id || `FRM${Date.now().toString().slice(-5)}`).toUpperCase().trim() : null,
        address: (address || '').trim()
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ message: 'User created', user: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: List All Users & Stats
app.get('/api/admin/users', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    const { data, error } = await supabase
      .from('users')
      .select('id, name, phone, email, role, farmer_id, address, created_at')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Delete User
app.delete('/api/admin/users/:id', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    const { error } = await supabase.from('users').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ message: 'User removed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Products: Get Marketplace Catalog
app.get('/api/products', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Products: Farmer Adds Crop Listing (with Photo Upload support)
app.post('/api/products', authenticateToken, async (req, res) => {
  try {
    if (!['farmer', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Only farmers can list crops' });
    }
    const { name, category, price_per_kg, stock_kg, image_emoji, photo_url, farmer_id } = req.body;
    const targetFarmerId = req.user.farmer_id || farmer_id || 'SEC25SC059';

    const { data, error } = await supabase
      .from('products')
      .insert([{
        farmer_id: targetFarmerId,
        farmer_name: req.user.name,
        farmer_phone: req.user.phone,
        name,
        category: category || 'Vegetables',
        price_per_kg: Number(price_per_kg),
        stock_kg: Number(stock_kg),
        image_emoji: image_emoji || '🌾',
        photo_url: photo_url || null
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Products: Delete Crop Listing
app.delete('/api/products/:id', authenticateToken, async (req, res) => {
  try {
    if (!['farmer', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Not authorized' });
    }
    const { error } = await supabase.from('products').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ message: 'Product deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Orders: Place Order (Buyer)
app.post('/api/orders', authenticateToken, async (req, res) => {
  try {
    const { items, delivery_address } = req.body;
    if (!items || !items.length || !delivery_address) {
      return res.status(400).json({ error: 'Cart items and delivery address are required' });
    }

    const grouped = {};
    for (const item of items) {
      const fId = item.farmer_id || 'SEC25SC059';
      if (!grouped[fId]) grouped[fId] = [];
      grouped[fId].push(item);
    }

    const createdOrders = [];
    for (const [fId, farmerItems] of Object.entries(grouped)) {
      const { data: farmerUser } = await supabase
        .from('users')
        .select('name, phone, address')
        .eq('farmer_id', fId)
        .maybeSingle();

      const total = farmerItems.reduce((sum, i) => sum + Number(i.price_per_kg) * Number(i.qty), 0);

      const { data: order, error } = await supabase
        .from('orders')
        .insert([{
          buyer_id: req.user.id,
          buyer_name: req.user.name,
          buyer_phone: req.user.phone,
          delivery_address: delivery_address.trim(),
          farmer_id: fId,
          farmer_name: farmerUser?.name || farmerItems[0].farmer_name || 'Farmer',
          farmer_phone: farmerUser?.phone || farmerItems[0].farmer_phone || '9876543210',
          items: farmerItems,
          total_amount: total,
          status: 'pending'
        }])
        .select()
        .single();

      if (error) throw error;
      createdOrders.push(order);
    }

    res.status(201).json({ message: 'Order placed successfully', orders: createdOrders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Orders: Role-Filtered Order Feed
app.get('/api/orders', authenticateToken, async (req, res) => {
  try {
    let query = supabase.from('orders').select('*').order('created_at', { ascending: false });

    if (req.user.role === 'buyer') {
      query = query.eq('buyer_id', req.user.id);
    } else if (req.user.role === 'farmer') {
      query = query.eq('farmer_id', req.user.farmer_id);
    } else if (req.user.role === 'delivery') {
      query = query.or(`status.eq.pending,delivery_id.eq.${req.user.id}`);
    }

    const { data, error } = await query;
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Orders: Atomic Delivery Lock
app.post('/api/orders/:id/claim', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'delivery') {
      return res.status(403).json({ error: 'Only Delivery Persons can claim orders' });
    }

    const { data: claimedOrder, error } = await supabase
      .from('orders')
      .update({
        status: 'claimed',
        delivery_id: req.user.id,
        delivery_name: req.user.name,
        delivery_phone: req.user.phone,
        updated_at: new Date().toISOString()
      })
      .eq('id', req.params.id)
      .eq('status', 'pending')
      .is('delivery_id', null)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!claimedOrder) {
      return res.status(409).json({ error: 'Order already claimed by another delivery partner!' });
    }

    res.json({ message: 'Order exclusively locked to you!', order: claimedOrder });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Orders: Update Delivery Status
app.patch('/api/orders/:id/status', authenticateToken, async (req, res) => {
  try {
    const { status } = req.body;
    if (!['picked_up', 'delivered', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    let query = supabase
      .from('orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', req.params.id);

    if (req.user.role === 'delivery') {
      query = query.eq('delivery_id', req.user.id);
    }

    const { data, error } = await query.select().maybeSingle();
    if (error) throw error;
    if (!data) return res.status(403).json({ error: 'Not authorized to update this order' });

    res.json({ message: `Order marked as ${status}`, order: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// IoT: Receive Live Sensor Data from ESP32
app.post('/api/iot-data', async (req, res) => {
  try {
    const {
      farmer_id = 'SEC25SC059',
      soil_moisture,
      temperature,
      humidity,
      pump_status,
      wildlife_detected = false,
      wildlife_type = 'None',
      soil_ph = 6.5,
      soil_npk = 'Healthy NPK'
    } = req.body;

    const moisture = Number(soil_moisture ?? 45);
    const temp = Number(temperature ?? 28.0);
    const hum = Number(humidity ?? 60.0);
    const pump = pump_status || (moisture < 35 ? 'ON' : 'OFF');
    const pest_risk = calculatePestRisk(temp, hum);

    const { data, error } = await supabase
      .from('iot_readings')
      .insert([{
        farmer_id: farmer_id.toUpperCase(),
        soil_moisture: moisture,
        temperature: temp,
        humidity: hum,
        pump_status: pump,
        wildlife_detected: Boolean(wildlife_detected),
        wildlife_type: wildlife_detected ? (wildlife_type || 'Nocturnal Intrusion') : 'None',
        soil_ph: Number(soil_ph),
        soil_npk,
        pest_risk
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// IoT: Get Latest Reading
app.get('/api/iot-data/:farmerId', async (req, res) => {
  try {
    const fId = req.params.farmerId.toUpperCase();
    const { data, error } = await supabase
      .from('iot_readings')
      .select('*')
      .eq('farmer_id', fId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.json({
        farmer_id: fId,
        soil_moisture: 47,
        temperature: 27.3,
        humidity: 60.8,
        pump_status: 'OFF',
        wildlife_detected: false,
        wildlife_type: 'None',
        soil_ph: 6.5,
        soil_npk: 'Healthy NPK',
        pest_risk: 'Low'
      });
    }
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// IoT: Simulate ESP32 Telemetry
app.post('/api/iot-simulate', async (req, res) => {
  try {
    const farmer_id = (req.body.farmer_id || 'SEC25SC059').toUpperCase();
    const soil_moisture = +(25 + Math.random() * 45).toFixed(0);
    const temperature = +(24 + Math.random() * 12).toFixed(1);
    const humidity = +(48 + Math.random() * 38).toFixed(1);
    const pump_status = soil_moisture < 35 ? 'ON' : 'OFF';

    const wildlife_detected = Math.random() < 0.35;
    const wildlife_type = wildlife_detected
      ? ['Monkey Troop', 'Wild Boar', 'Nocturnal Deer'][Math.floor(Math.random() * 3)]
      : 'None';

    const soil_ph = +(5.7 + Math.random() * 1.9).toFixed(1);
    const soil_npk =
      soil_ph < 6.0
        ? 'Acidic — Low N (Add Lime/Urea)'
        : soil_ph > 7.3
        ? 'Alkaline — Low P (Add Gypsum)'
        : 'Optimal (N:P:K Balanced)';

    const pest_risk = calculatePestRisk(temperature, humidity);

    const { data, error } = await supabase
      .from('iot_readings')
      .insert([{
        farmer_id,
        soil_moisture,
        temperature,
        humidity,
        pump_status,
        wildlife_detected,
        wildlife_type,
        soil_ph,
        soil_npk,
        pest_risk
      }])
      .select()
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`AgriVoice v3.9 server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
