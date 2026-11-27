// ============================================================
// MEMBERSHIP SERVICE  (Microservice - Database per Service)
// Mengelola paket membership & pembayaran.
// Berkomunikasi dengan Member Service (inter-service communication)
// untuk memvalidasi bahwa anggota benar-benar ada.
// ============================================================
const express = require("express");
const cors = require("cors");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const registry = require("./registry");

const app = express();
app.use(cors());
app.use(express.json());

const SERVICE = registry.membership;
const MEMBER_URL = `http://${registry.member.host}:${registry.member.port}`;
const DB_FILE = path.join(__dirname, "..", "data", "memberships.json");

// Katalog paket membership
const PAKET = {
  bronze: { nama: "Bronze", durasiHari: 30, harga: 150000 },
  silver: { nama: "Silver", durasiHari: 90, harga: 400000 },
  gold: { nama: "Gold", durasiHari: 365, harga: 1200000 },
};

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

app.get("/packages", (req, res) => res.json(PAKET));

app.get("/memberships", (req, res) => res.json(readDb()));

// Daftar/aktivasi membership untuk seorang anggota
app.post("/memberships", async (req, res) => {
  const { memberId, paket, registration } = req.body;
  if (!Object.hasOwn(PAKET, paket)) return res.status(400).json({ error: "Paket tidak valid" });

  // --- Inter-service communication: validasi anggota ke Member Service ---
  let member;
  try {
    const resp = await axios.get(`${MEMBER_URL}/members/${encodeURIComponent(memberId)}`);
    member = resp.data;
  } catch (err) {
    if (err.response && err.response.status === 404)
      return res.status(404).json({ error: "Anggota tidak ditemukan di Member Service" });
    return res.status(503).json({ error: "Member Service tidak dapat dihubungi" });
  }

  const info = PAKET[paket];
  const mulai = new Date();
  const berakhir = new Date(mulai.getTime() + info.durasiHari * 24 * 60 * 60 * 1000);
  const record = {
    id: "MS" + Date.now(),
    memberId,
    namaAnggota: member.nama,
    paket: info.nama,
    harga: info.harga,
    status: "AKTIF",
    mulai: mulai.toISOString(),
    berakhir: berakhir.toISOString(),
  };
  const db = readDb();
  const registrationId = "REG-" + memberId;
  if (registration === true) {
    const existing = db.find(m => m.id === registrationId);
    if (existing) return res.json(existing);
    record.id = registrationId;
  }
  db.push(record);
  writeDb(db);
  res.status(201).json(record);
});

app.get("/memberships/:memberId", (req, res) => {
  const list = readDb().filter((m) => m.memberId === req.params.memberId);
  res.json(list);
});

// Hapus semua membership milik seorang anggota (dipakai saat anggota dihapus)
app.delete("/memberships/:memberId", (req, res) => {
  const db = readDb();
  const sisa = db.filter((m) => m.memberId !== req.params.memberId);
  const dihapus = db.length - sisa.length;
  writeDb(sisa);
  res.json({ deleted: dihapus });
});

app.listen(SERVICE.port, "127.0.0.1", () => {
  console.log(`[${SERVICE.name}] berjalan di http://localhost:${SERVICE.port}`);
});
