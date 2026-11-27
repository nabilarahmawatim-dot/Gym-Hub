const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const registry = require("./registry");

const app = express();
app.use(cors());
app.use(express.json());

const SERVICE = registry.member;
const DB_FILE = path.join(__dirname, "..", "data", "members.json");

// ---------- Helper database sederhana (JSON file) ----------
function ensureDb() {
  const dir = path.dirname(DB_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, "[]");
}
function readDb() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
}
function writeDb(data) {
  ensureDb();
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// ---------- Health check (dipakai gateway untuk monitoring) ----------
app.get("/health", (req, res) => {
  res.json({ service: SERVICE.name, status: "UP", time: new Date().toISOString() });
});

// ---------- CRUD Anggota ----------
app.get("/members", (req, res) => {
  res.json(readDb());
});

app.get("/members/:id", (req, res) => {
  const member = readDb().find((m) => m.id === req.params.id);
  if (!member) return res.status(404).json({ error: "Anggota tidak ditemukan" });
  res.json(member);
});

app.post("/members", (req, res) => {
  const { id, nama, email, telepon } = req.body;
  if (!nama) return res.status(400).json({ error: "Nama wajib diisi" });
  const db = readDb();
  const registrationId = typeof id === "string" && /^M[a-f0-9]{32}$/.test(id) ? id : null;
  const existing = registrationId && db.find(m => m.id === registrationId);
  if (existing) return res.json(existing);
  const member = {
    id: registrationId || "M" + Date.now(),
    nama,
    email: email || "-",
    telepon: telepon || "-",
    terdaftar: new Date().toISOString(),
  };
  db.push(member);
  writeDb(db);
  res.status(201).json(member);
});

app.delete("/members/:id", (req, res) => {
  const db = readDb();
  const idx = db.findIndex((m) => m.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Anggota tidak ditemukan" });
  const [removed] = db.splice(idx, 1);
  writeDb(db);
  res.json({ deleted: removed });
});

app.listen(SERVICE.port, "127.0.0.1", () => {
  console.log(`[${SERVICE.name}] berjalan di http://localhost:${SERVICE.port}`);
});
