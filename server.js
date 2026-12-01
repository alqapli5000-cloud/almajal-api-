const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "alqapli5000@gmail.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const JWT_SECRET = process.env.JWT_SECRET;

const wrap = fn => (req, res) =>
  fn(req, res).catch(err => {
    console.error(err);
    res.status(500).json({ error: "حدث خطأ في السيرفر" });
  });

async function initDB() {
  await pool.query(`CREATE TABLE IF NOT EXISTS service_requests (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    service TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT DEFAULT 'جديد',
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS price_quotes (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    service TEXT NOT NULL,
    quantity NUMERIC NOT NULL DEFAULT 1,
    unit_price NUMERIC NOT NULL DEFAULT 0,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    vat NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    details TEXT,
    signature TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);
}

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  try {
    req.admin = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "غير مصرح بالدخول" });
  }
}

app.get("/", (req, res) => res.json({ status: "مؤسسة المجل API يعمل" }));

app.post("/api/requests", wrap(async (req, res) => {
  const { name, phone, email, service, details } = req.body || {};
  if (!name || !phone || !service || !details) {
    return res.status(400).json({ error: "يرجى إكمال الحقول المطلوبة" });
  }
  const result = await pool.query(
    `INSERT INTO service_requests (name, phone, email, service, details)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [name, phone, email || null, service, details]
  );
  res.json({ success: true, id: result.rows[0].id });
}));

app.post("/api/quotes", wrap(async (req, res) => {
  const { name, phone, email, service, quantity, unit_price, details, signature } = req.body || {};
  if (!name || !phone || !service) {
    return res.status(400).json({ error: "يرجى إكمال الحقول المطلوبة" });
  }
  const qty = Number(quantity) || 0;
  const price = Number(unit_price) || 0;
  const subtotal = qty * price;
  const vat = subtotal * 0.15;
  const total = subtotal + vat;

  const result = await pool.query(
    `INSERT INTO price_quotes
     (name, phone, email, service, quantity, unit_price, subtotal, vat, total, details, signature)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [name, phone, email || null, service, qty, price, subtotal, vat, total, details || null, signature || null]
  );
  res.json({ success: true, id: result.rows[0].id });
}));

app.post("/api/admin/login", wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (!ADMIN_PASSWORD || !JWT_SECRET || email !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "بيانات الدخول غير صحيحة" });
  }
  const token = jwt.sign({ email: ADMIN_EMAIL }, JWT_SECRET, { expiresIn: "12h" });
  res.json({ token });
}));

app.get("/api/admin/requests", auth, wrap(async (req, res) => {
  const result = await pool.query("SELECT * FROM service_requests ORDER BY created_at DESC");
  res.json(result.rows);
}));

app.get("/api/admin/quotes", auth, wrap(async (req, res) => {
  const result = await pool.query("SELECT * FROM price_quotes ORDER BY created_at DESC");
  res.json(result.rows);
}));

const PORT = process.env.PORT || 3000;
initDB()
  .then(() => app.listen(PORT, () => console.log("Server running on port " + PORT)))
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
