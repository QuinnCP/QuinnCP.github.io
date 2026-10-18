CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  stripe_checkout_session_id TEXT NOT NULL UNIQUE,
  stripe_payment_intent_id TEXT,
  product_id TEXT NOT NULL,
  price_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  customer_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ,
  design_json JSONB NOT NULL,
  width_mm INTEGER NOT NULL,
  height_mm INTEGER NOT NULL,
  control_1_x DOUBLE PRECISION NOT NULL,
  control_1_y DOUBLE PRECISION NOT NULL,
  control_2_x DOUBLE PRECISION NOT NULL,
  control_2_y DOUBLE PRECISION NOT NULL,
  manufacturing_svg TEXT,
  email_status TEXT NOT NULL DEFAULT 'pending',
  email_last_error TEXT,
  email_retries INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS orders_stripe_session_idx
  ON orders (stripe_checkout_session_id);

CREATE INDEX IF NOT EXISTS orders_email_status_idx
  ON orders (email_status);

CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  stripe_event_id TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS order_events_order_idx
  ON order_events (order_id, event_type);
