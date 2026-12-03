CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  traveler_id TEXT NOT NULL,
  email TEXT NOT NULL,
  tour_id TEXT NOT NULL,
  tour_name TEXT NOT NULL,
  departure TEXT NOT NULL,
  destination TEXT NOT NULL,
  duration INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  sandbox INTEGER NOT NULL,
  capacity INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','paid','expired','review')),
  checkout_id TEXT UNIQUE,
  checkout_url TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT,
  emailed_at TEXT
);
CREATE INDEX bookings_by_traveler ON bookings (traveler_id, created_at);
CREATE INDEX bookings_capacity ON bookings (tour_id, departure, sandbox, status);
CREATE UNIQUE INDEX bookings_one_pending ON bookings (traveler_id, tour_id, departure, sandbox) WHERE status = 'pending';
