const { DatabaseSync } = require("node:sqlite");
const { randomBytes, createHash, scryptSync, timingSafeEqual } = require("node:crypto");
const path = require("node:path");
const axios = require("axios");

module.exports = function setupAuth(app, { memberURL, membershipURL, port }) {
  const origin = "http://localhost:" + port;
  const loopback = "http://127.0.0.1:" + port;
  const publicOrigin = process.env.FITHUB_PUBLIC_ORIGIN ? new URL(process.env.FITHUB_PUBLIC_ORIGIN) : null;
  if (publicOrigin && publicOrigin.protocol !== "https:") throw new Error("FitHub public requires HTTPS.");
  const gmailUser = process.env.FITHUB_GMAIL_USER;
  const gmailPassword = process.env.FITHUB_GMAIL_PASSWORD;
  if (Boolean(gmailUser) !== Boolean(gmailPassword)) throw new Error("Konfigurasi Gmail belum lengkap.");
  const gmailTransport = gmailUser && require("nodemailer").createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: gmailUser, pass: gmailPassword },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
  });
  const mailKey = process.env.RESEND_API_KEY;
  const mailFrom = process.env.MAIL_FROM;
  const sendsMail = Boolean(gmailTransport || mailKey);
  if (publicOrigin && !sendsMail) throw new Error("FitHub public requires an email sender.");
  const adminEmail = process.env.FITHUB_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.FITHUB_ADMIN_PASSWORD;
  if (Boolean(mailKey) !== Boolean(mailFrom)) throw new Error("Isi RESEND_API_KEY dan MAIL_FROM bersama-sama.");
  if (Boolean(adminEmail) !== Boolean(adminPassword) || (adminPassword && adminPassword.length < 12)) {
    throw new Error("Isi email admin dan kata sandi admin minimal 12 karakter.");
  }

  const db = new DatabaseSync(path.join(__dirname, "../data/auth.sqlite"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      email TEXT PRIMARY KEY, salt TEXT NOT NULL, password TEXT NOT NULL,
      role TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, package TEXT,
      member_id TEXT UNIQUE, verified INTEGER NOT NULL DEFAULT 0,
      token TEXT UNIQUE, expires INTEGER, local_link TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES accounts(email), expires INTEGER NOT NULL
    );
  `);
  const getAccount = db.prepare("SELECT * FROM accounts WHERE email = ?");
  const findToken = db.prepare("SELECT * FROM accounts WHERE token = ? AND expires > ? AND verified = 0");
  const hash = value => createHash("sha256").update(value).digest("hex");
  const random = () => randomBytes(32).toString("hex");
  const derive = (value, salt) => scryptSync(value, salt, 64, {
    N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024
  });
  const validPassword = v => typeof v === "string" && v.length >= 12 && v.length <= 128;
  const equal = (a, b) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
  const validToken = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  const accountInfo = a => ({ role: a.role, id: a.member_id, nama: a.name });
  const secureRoute = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const pending = new Set();
  const limits = new Map();

  app.use((req, res, next) => {
    req.publicFitHub = Boolean(publicOrigin && req.headers.host === publicOrigin.host);
    if (!req.publicFitHub && !["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host)) {
      return res.sendStatus(400);
    }
    const allowedOrigins = req.publicFitHub ? [publicOrigin.origin] : [origin, loopback];
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    if (!["GET", "HEAD"].includes(req.method) && !allowedOrigins.includes(req.headers.origin)) {
      return res.status(403).json({ error: "Permintaan ditolak." });
    }
    const token = /(?:^|;\s*)fithub_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || "")?.[1];
    if (token) {
      req.sessionHash = hash(token);
      req.account = db.prepare(`SELECT a.* FROM accounts a JOIN sessions s ON s.email = a.email
        WHERE s.token = ? AND s.expires > ? AND a.verified = 1`).get(req.sessionHash, Date.now());
    }
    next();
  });

  function limit(req, res, next) {
    const now = Date.now();
    const prior = limits.get(req.path);
    const attempts = prior?.until > now ? prior : { until: now + 60000, count: 0 };
    limits.set(req.path, attempts);
    if (++attempts.count > 12) return res.status(429).json({ error: "Coba lagi dalam satu menit." });
    next();
  }

  app.get("/api/auth/mode", (req, res) => res.json({ local: !sendsMail }));
  app.get("/api/auth/outbox", (req, res) => {
    if (sendsMail) return res.sendStatus(404);
    res.json(db.prepare("SELECT email, local_link AS link FROM accounts WHERE local_link IS NOT NULL AND expires > ?")
      .all(Date.now()));
  });

  app.post("/api/register", limit, secureRoute(async (req, res) => {
    const { nama, telepon, paket, password } = req.body || {};
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validPassword(password)) {
      return res.status(400).json({ error: "Masukkan email yang valid dan kata sandi 12–128 karakter." });
    }
    const isAdmin = email === adminEmail;
    if (isAdmin && !equal(password, adminPassword)) return res.status(403).json({ error: "Kredensial admin salah." });
    if (!isAdmin && (typeof nama !== "string" || !nama.trim() || nama.length > 100 ||
        typeof telepon !== "string" || telepon.length > 40 || !["bronze", "silver", "gold"].includes(paket))) {
      return res.status(400).json({ error: "Isi nama dan pilih paket keanggotaan yang valid." });
    }

    const prior = getAccount.get(email);
    if (prior?.verified) return res.status(409).json({ error: "Email sudah terdaftar. Silakan masuk." });
    if (prior && !timingSafeEqual(derive(password, prior.salt), Buffer.from(prior.password, "hex"))) {
      return res.status(409).json({ error: "Gunakan kata sandi pendaftaran awal untuk mengirim ulang tautan." });
    }
    const salt = prior?.salt || randomBytes(16).toString("hex");
    const token = random();
    const linkOrigin = publicOrigin?.origin || "http://" + req.headers.host;
    const link = linkOrigin + "/verifikasi?token=" + token;
    db.prepare(`INSERT INTO accounts (email, salt, password, role, name, phone, package, token, expires, local_link)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET token = excluded.token, expires = excluded.expires,
      local_link = excluded.local_link`).run(
      email, salt, prior?.password || derive(password, salt).toString("hex"),
      isAdmin ? "server" : "client", isAdmin ? "Administrator" : nama.trim(),
      isAdmin ? "" : telepon.trim(), isAdmin ? "" : paket, hash(token), Date.now() + 3600000, sendsMail ? null : link
    );
    if (gmailTransport) {
      try {
        await gmailTransport.sendMail({
          from: { name: "FitHub Gym", address: gmailUser },
          to: [{ address: email }],
          subject: "Verifikasi email FitHub Gym",
          text: "Buka tautan berikut untuk memverifikasi alamat email FitHub. Berlaku satu jam.\n" + link
        });
      } catch (error) {
        console.error("Gmail send failed:", error.code || "UNKNOWN", error.responseCode || "");
        return res.status(502).json({
          error: "Email belum terkirim melalui Gmail. Periksa pengaturan pengirim lalu ulangi pendaftaran dengan kata sandi yang sama."
        });
      }
    } else if (mailKey) {
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: "Bearer " + mailKey, "Content-Type": "application/json" },
          body: JSON.stringify({ from: mailFrom, to: [email], subject: "Verifikasi email FitHub Gym",
            text: "Buka tautan ini dari laptop yang menjalankan FitHub. Berlaku selama satu jam.\n" + link }),
          signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) {
          const details = await response.json().catch(() => ({}));
          const reason = typeof details.message === "string" ? details.message : "";
          let error = "Resend menolak pengiriman (HTTP " + response.status + "). Cek dashboard Resend.";
          if (/only send testing emails/i.test(reason)) {
            error = "Pengirim uji Resend hanya bisa mengirim ke email akun Resend kamu. Gunakan email itu atau pengirim dari domain terverifikasi.";
          } else if (/domain.*not verified/i.test(reason)) {
            error = "Domain pengirim belum terverifikasi di Resend.";
          } else if (response.status === 401 || /api key.*(invalid|not active|suspended)|invalid.*api key/i.test(reason)) {
            error = "API key Resend ditolak. Jalankan kembali FitHub dengan key aktif yang punya izin mengirim email.";
          } else if (response.status === 429) {
            error = "Batas pengiriman Resend tercapai. Coba lagi nanti.";
          }
          return res.status(502).json({ error });
        }
      } catch {
        return res.status(502).json({ error: "FitHub tidak bisa terhubung ke Resend. Periksa koneksi laptop, lalu ulangi dengan data yang sama." });
      }
    }
    res.status(201).json({ message: sendsMail ? "Buka tautan di emailmu." : "Buka tautan di Kotak email uji." });
  }));

  app.post("/api/verify", limit, secureRoute(async (req, res) => {
    const token = req.body?.token;
    const account = validToken(token) && findToken.get(hash(token), Date.now());
    if (!account) return res.status(400).json({ error: "Tautan tidak valid atau sudah kedaluwarsa." });
    if (pending.has(account.email)) return res.status(409).json({ error: "Verifikasi sedang diproses." });
    pending.add(account.email);
    try {
      let memberId = account.member_id;
      if (account.role === "client") {
        const members = (await axios.get(memberURL + "/members", { timeout: 4000 })).data;
        const matches = members.filter(m => m.email?.trim().toLowerCase() === account.email);
        if (matches.length > 1) return res.status(409).json({ error: "Email dipakai beberapa profil. Hubungi admin." });
        if (matches.length) {
          memberId = matches[0].id;
        } else {
          const id = "M" + hash(account.email).slice(0, 32);
          const member = await axios.post(memberURL + "/members", {
            id, nama: account.name, email: account.email, telepon: account.phone
          }, { timeout: 4000 });
          memberId = member.data.id;
        }
        if (memberId === "M" + hash(account.email).slice(0, 32)) {
          await axios.post(membershipURL + "/memberships", {
            memberId, paket: account.package, registration: true
          }, { timeout: 4000 });
        }
      }
      const result = db.prepare(`UPDATE accounts SET verified = 1, member_id = ?, token = NULL,
        expires = NULL, local_link = NULL WHERE email = ? AND token = ?`).run(memberId, account.email, hash(token));
      if (!result.changes) return res.status(409).json({ error: "Gunakan tautan verifikasi yang terbaru." });
      res.json({ message: "Email terverifikasi. Silakan masuk." });
    } catch {
      res.status(503).json({ error: "Verifikasi belum selesai. Coba lagi sebentar." });
    } finally {
      pending.delete(account.email);
    }
  }));

  app.post("/api/login", limit, (req, res) => {
    const { email, password } = req.body || {};
    if (!validPassword(password) || typeof email !== "string") {
      return res.status(401).json({ error: "Email atau kata sandi salah." });
    }
    const account = getAccount.get(email.trim().toLowerCase());
    const derived = derive(password, account?.salt || "fithub-unused-salt");
    if (!account || !timingSafeEqual(derived, Buffer.from(account.password, "hex"))) {
      return res.status(401).json({ error: "Email atau kata sandi salah." });
    }
    if (!account.verified) return res.status(403).json({ error: "Verifikasi email sebelum masuk." });
    if (req.sessionHash) db.prepare("DELETE FROM sessions WHERE token = ?").run(req.sessionHash);
    db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
    const token = random();
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(hash(token), account.email, Date.now() + 28800000);
    res.cookie("fithub_session", token, { httpOnly: true, sameSite: "strict", secure: req.publicFitHub, maxAge: 28800000 });
    res.json(accountInfo(account));
  });
  app.post("/api/logout", (req, res) => {
    if (req.sessionHash) db.prepare("DELETE FROM sessions WHERE token = ?").run(req.sessionHash);
    res.clearCookie("fithub_session", { httpOnly: true, sameSite: "strict", secure: req.publicFitHub }).sendStatus(204);
  });
  app.get("/api/me", (req, res) => {
    if (!req.account) return res.sendStatus(401);
    res.json(accountInfo(req.account));
  });

  app.use("/api", (req, res, next) => {
    if (req.method === "GET" && req.path === "/packages") return next();
    if (!req.account) return res.status(401).json({ error: "Silakan masuk." });
    if (req.account.role === "server") return next();
    const id = encodeURIComponent(req.account.member_id);
    const canRead = req.method === "GET" && [
      "/members/" + id, "/memberships/" + id, "/attendance/pribadi"
    ].includes(req.path);
    const canCheckIn = req.method === "POST" && req.path === "/attendance/absen";
    if (!canRead && !canCheckIn) return res.status(403).json({ error: "Akses ditolak." });
    if (canCheckIn) req.body = { memberId: req.account.member_id };
    next();
  });
};
