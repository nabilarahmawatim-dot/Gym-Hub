const express = require("express");
const cors = require("cors");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const registry = require("./registry");

const app = express();
app.use(cors());
app.use(express.json());

const SERVICE = registry.attendance;
const MEMBERSHIP_URL = `http://${registry.membership.host}:${registry.membership.port}`;
const DB_FILE = path.join(__dirname, "..", "data", "attendance.json");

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

app.get("/health", (req, res) => {
  res.json({ service: SERVICE.name, status: "UP", time: new Date().toISOString() });
});

app.get("/attendance", (req, res) => res.json(readDb()));

// Jumlah kehadiran per anggota (rekap semua anggota)
app.get("/attendance/count", (req, res) => {
  const db = readDb();
  const rekap = {};
  db.forEach((a) => {
    rekap[a.memberId] = (rekap[a.memberId] || 0) + 1;
  });
  res.json(rekap);
});

// Jumlah kehadiran satu anggota
app.get("/attendance/:memberId", (req, res) => {
  res.json(readDb().filter(a => a.memberId === req.params.memberId));
});

app.get("/attendance/count/:memberId", (req, res) => {
  const db = readDb();
  const total = db.filter((a) => a.memberId === req.params.memberId).length;
  res.json({ memberId: req.params.memberId, total });
});

// Hapus semua kehadiran milik seorang anggota (dipakai saat anggota dihapus)
app.delete("/attendance/:memberId", (req, res) => {
  const db = readDb();
  const sisa = db.filter((a) => a.memberId !== req.params.memberId);
  const dihapus = db.length - sisa.length;
  writeDb(sisa);
  res.json({ deleted: dihapus });
});

// Edit waktu satu catatan kehadiran (berdasarkan ID record)
app.put("/attendance/record/:id", (req, res) => {
  const { waktu } = req.body;
  if (!waktu) return res.status(400).json({ error: "waktu wajib diisi" });
  const t = new Date(waktu);
  if (isNaN(t.getTime())) return res.status(400).json({ error: "Format waktu tidak valid" });
  const db = readDb();
  const rec = db.find((a) => a.id === req.params.id);
  if (!rec) return res.status(404).json({ error: "Catatan kehadiran tidak ditemukan" });
  rec.waktu = t.toISOString();
  writeDb(db);
  res.json(rec);
});

// Hapus satu catatan kehadiran (berdasarkan ID record)
app.delete("/attendance/record/:id", (req, res) => {
  const db = readDb();
  const idx = db.findIndex((a) => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Catatan kehadiran tidak ditemukan" });
  const [removed] = db.splice(idx, 1);
  writeDb(db);
  res.json({ deleted: removed });
});

// Absen: catat satu kehadiran (cek dulu membership aktif via Membership Service)
app.post("/attendance/absen", async (req, res) => {
  const { memberId } = req.body;
  if (!memberId) return res.status(400).json({ error: "memberId wajib diisi" });

  // --- Inter-service communication: cek membership aktif ---
  let memberships;
  try {
    const resp = await axios.get(`${MEMBERSHIP_URL}/memberships/${memberId}`);
    memberships = resp.data;
  } catch (err) {
    return res.status(503).json({ error: "Membership Service tidak dapat dihubungi" });
  }

  const aktif = memberships.find(
    (m) => m.status === "AKTIF" && new Date(m.berakhir) > new Date()
  );
  if (!aktif)
    return res.status(403).json({ error: "Anggota tidak memiliki membership AKTIF" });

  const record = {
    id: "A" + Date.now(),
    memberId,
    namaAnggota: aktif.namaAnggota,
    waktu: new Date().toISOString(),
  };
  const db = readDb();
  db.push(record);
  writeDb(db);

  // hitung total kehadiran anggota ini
  const total = db.filter((a) => a.memberId === memberId).length;
  res.status(201).json({ ...record, total });
});

app.listen(SERVICE.port, "127.0.0.1", () => {
  console.log(`[${SERVICE.name}] berjalan di http://localhost:${SERVICE.port}`);
});
