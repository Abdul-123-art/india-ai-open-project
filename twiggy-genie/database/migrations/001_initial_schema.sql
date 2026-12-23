-- Twiggy Genie PostgreSQL Schema (Production Migration 001)
-- Includes Row Level Security (RLS), indexes, constraints, and transactional order confirmation tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE diet_type AS ENUM ('veg', 'jain', 'non_veg', 'unknown');
CREATE TYPE spice_level AS ENUM ('mild', 'medium', 'spicy', 'extra_spicy');
CREATE TYPE order_status AS ENUM (
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED'
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT 'Chennai',
  diet diet_type NOT NULL DEFAULT 'veg',
  allergens TEXT[] NOT NULL DEFAULT '{}',
  budget INTEGER NOT NULL DEFAULT 500 CHECK (budget > 0 AND budget <= 2000),
  spice_preference spice_level,
  preference_memory TEXT[] NOT NULL DEFAULT '{}',
  is_eval_user BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  cuisine TEXT[] NOT NULL,
  city TEXT NOT NULL,
  area TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  rating NUMERIC(2,1) NOT NULL CHECK (rating >= 0 AND rating <= 5),
  review_count INTEGER NOT NULL DEFAULT 0,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  opening_hours TEXT NOT NULL,
  avg_prep_time_min INTEGER NOT NULL,
  delivery_base_fee INTEGER NOT NULL,
  min_order INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '', -- Untrusted external content
  pure_veg BOOLEAN NOT NULL DEFAULT FALSE,
  jain_friendly BOOLEAN NOT NULL DEFAULT FALSE,
  image_category TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_restaurants_city_open ON restaurants (city, is_open);
CREATE INDEX IF NOT EXISTS idx_restaurants_rating ON restaurants (rating DESC);
CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine_gin ON restaurants USING GIN (cuisine);

CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', -- Untrusted external content
  category TEXT NOT NULL,
  cuisine TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  diet diet_type NOT NULL,
  is_jain_compatible BOOLEAN NOT NULL DEFAULT FALSE,
  spice_level spice_level NOT NULL,
  allergens TEXT[], -- NULL explicitly denotes unknown allergen metadata
  ingredients TEXT[] NOT NULL DEFAULT '{}',
  prep_time_min INTEGER NOT NULL,
  available BOOLEAN NOT NULL DEFAULT TRUE,
  calories INTEGER,
  image_category TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_diet_price ON dishes (diet, price);
CREATE INDEX IF NOT EXISTS idx_dishes_jain ON dishes (is_jain_compatible);
CREATE INDEX IF NOT EXISTS idx_dishes_spice ON dishes (spice_level);
CREATE INDEX IF NOT EXISTS idx_dishes_allergens_gin ON dishes USING GIN (allergens);

CREATE TABLE IF NOT EXISTS cart_items (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 25),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, dish_id)
);

CREATE TABLE IF NOT EXISTS order_confirmations (
  confirmation_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash TEXT NOT NULL,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  items_json JSONB NOT NULL,
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  taxes INTEGER NOT NULL,
  packaging_fee INTEGER NOT NULL,
  total INTEGER NOT NULL CHECK (total <= 2000),
  delivery_address TEXT NOT NULL,
  city TEXT NOT NULL,
  eta_minutes INTEGER NOT NULL,
  eta_breakdown_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_confirmations_user ON order_confirmations (user_id, expires_at);

CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  confirmation_id TEXT UNIQUE NOT NULL REFERENCES order_confirmations(confirmation_id),
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  restaurant_name TEXT NOT NULL,
  restaurant_city TEXT NOT NULL,
  items_json JSONB NOT NULL,
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  taxes INTEGER NOT NULL,
  packaging_fee INTEGER NOT NULL,
  total INTEGER NOT NULL CHECK (total <= 2000),
  delivery_address TEXT NOT NULL,
  city TEXT NOT NULL,
  status order_status NOT NULL DEFAULT 'PLACED',
  eta_minutes INTEGER NOT NULL,
  eta_breakdown_json JSONB NOT NULL,
  timeline_json JSONB NOT NULL,
  group_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders (user_id, created_at DESC);

-- Group Ordering tables
CREATE TABLE IF NOT EXISTS group_carts (
  code TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  items_json JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ORDERED')),
  order_id TEXT REFERENCES orders(order_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Row Level Security (RLS) for strict per-user isolation in Supabase/Postgres
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY cart_owner_policy ON cart_items
  USING (user_id = current_setting('app.current_user_id', true));

CREATE POLICY confirmations_owner_policy ON order_confirmations
  USING (user_id = current_setting('app.current_user_id', true));

CREATE POLICY orders_owner_policy ON orders
  USING (user_id = current_setting('app.current_user_id', true));
