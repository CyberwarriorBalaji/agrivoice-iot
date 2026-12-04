-- AgriVoice Connect + 3D IoT (v3.9) Complete Supabase Schema
-- Run this in Supabase SQL Editor

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users Table (Buyer & Delivery require Email; same phone/email allowed across different roles)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  password TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'farmer', 'buyer', 'delivery')),
  farmer_id TEXT UNIQUE,
  address TEXT DEFAULT '',
  reset_otp TEXT,
  otp_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT users_phone_role_key UNIQUE (phone, role)
);

-- Upgrade existing tables safely
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_phone_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_phone_role_key'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT users_phone_role_key UNIQUE (phone, role);
  END IF;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS reset_otp TEXT,
  ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS users_email_role_unique_idx
  ON users (LOWER(email), role)
  WHERE email IS NOT NULL AND email <> '';

-- 2. Products Table (with Photo URL + Emoji Support)
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id TEXT NOT NULL,
  farmer_name TEXT NOT NULL,
  farmer_phone TEXT,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'Vegetables',
  price_per_kg NUMERIC(10,2) NOT NULL,
  stock_kg NUMERIC(10,2) NOT NULL DEFAULT 0,
  unit TEXT DEFAULT 'kg',
  image_emoji TEXT DEFAULT '🌾',
  photo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS photo_url TEXT;

-- 3. Orders Table (with Atomic Delivery Lock)
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  buyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  buyer_name TEXT NOT NULL,
  buyer_phone TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  farmer_id TEXT NOT NULL,
  farmer_name TEXT,
  farmer_phone TEXT,
  items JSONB NOT NULL,
  total_amount NUMERIC(10,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'claimed', 'picked_up', 'delivered', 'cancelled')),
  delivery_id UUID REFERENCES users(id) ON DELETE SET NULL,
  delivery_name TEXT,
  delivery_phone TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. IoT Readings Table (Soil, Climate, Pump, Wildlife, Soil pH/NPK, Pest Risk)
CREATE TABLE IF NOT EXISTS iot_readings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  farmer_id TEXT NOT NULL,
  soil_moisture NUMERIC(5,2) NOT NULL,
  temperature NUMERIC(5,2) NOT NULL,
  humidity NUMERIC(5,2) NOT NULL,
  pump_status TEXT NOT NULL DEFAULT 'OFF',
  wildlife_detected BOOLEAN DEFAULT FALSE,
  wildlife_type TEXT DEFAULT 'None',
  soil_ph NUMERIC(3,1) DEFAULT 6.5,
  soil_npk TEXT DEFAULT 'Healthy NPK',
  pest_risk TEXT DEFAULT 'Low',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE iot_readings
  ADD COLUMN IF NOT EXISTS wildlife_detected BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS wildlife_type TEXT DEFAULT 'None',
  ADD COLUMN IF NOT EXISTS soil_ph NUMERIC(3,1) DEFAULT 6.5,
  ADD COLUMN IF NOT EXISTS soil_npk TEXT DEFAULT 'Healthy NPK',
  ADD COLUMN IF NOT EXISTS pest_risk TEXT DEFAULT 'Low';

-- Default Admin & Sample Farmer Seed
INSERT INTO users (name, phone, email, password, role, farmer_id, address)
VALUES
  ('System Admin', '8072872240', 'admin@agrivoice.local', 'admin123', 'admin', NULL, 'AgriVoice HQ, Chennai'),
  ('Murugan Farmer', '9876543210', 'farmer@agrivoice.local', '123456', 'farmer', 'SEC25SC059', 'Kanchipuram Farm Sector 4')
ON CONFLICT (phone, role) DO NOTHING;

-- Sample Products Seed
INSERT INTO products (farmer_id, farmer_name, farmer_phone, name, category, price_per_kg, stock_kg, image_emoji)
SELECT 'SEC25SC059', 'Murugan Farmer', '9876543210', 'Organic Tomatoes (தக்காளி)', 'Vegetables', 35.00, 120, '🍅'
WHERE NOT EXISTS (SELECT 1 FROM products LIMIT 1);

NOTIFY pgrst, 'reload schema';
