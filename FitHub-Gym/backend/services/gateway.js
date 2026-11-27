const express = require("express");
const axios = require("axios");
const path = require("path");
const registry = require("./registry");

const app = express();
app.use(express.json({ limit: "12kb" }));

const SERVICE = registry.gateway;
const memberURL = `http://${registry.member.host}:${registry.member.port}`;
const membershipURL = `http://${registry.membership.host}:${registry.membership.port}`;
const attendanceURL = `http://${registry.attendance.host}:${registry.attendance.port}`;

async function forward(res, method, url, data) {
  try {
    const resp = await axios({ method, url, data });
    return res.status(resp.status).json(resp.data);
  } catch (err) {
    if (err.response) return res.status(err.response.status).json(err.response.data);
    return res.status(503).json({ error: `Service tidak tersedia: ${url}` });
  }
}

require("./auth")(app, { memberURL, membershipURL, port: SERVICE.port });

// ---------- Health monitoring seluruh sistem ----------
app.get("/api/health", async (req, res) => {
  const targets = [registry.member, registry.membership, registry.attendance];
  const results = await Promise.all(
    targets.map(async (t) => {
      try {
        const r = await axios.get(`http://${t.host}:${t.port}/health`, { timeout: 2000 });
        return { name: t.name, port: t.port, status: r.data.status };
      } catch {
        return { name: t.name, port: t.port, status: "DOWN" };
      }
    })
  );
  res.json({ gateway: "UP", services: results });
});

// ---------- Routing ke Member Service ----------
app.get("/api/members", (req, res) => forward(res, "get", `${memberURL}/members`));
app.get("/api/members/:id", (req, res) => forward(res, "get", `${memberURL}/members/${encodeURIComponent(req.params.id)}`));
app.post("/api/members", (req, res) => forward(res, "post", `${memberURL}/members`, req.body));

// Hapus anggota + CASCADE: hapus juga membership & kehadiran miliknya
// (koordinasi antar-service dilakukan oleh gateway)
app.delete("/api/members/:id", async (req, res) => {
  const id = req.params.id;
  let member;
  // 1) Hapus di Member Service
  try {
    const r = await axios.delete(`${memberURL}/members/${id}`);
    member = r.data;
  } catch (err) {
    if (err.response) return res.status(err.response.status).json(err.response.data);
    return res.status(503).json({ error: "Member Service tidak tersedia" });
  }

  // 2) Hapus membership terkait (best-effort, tidak menggagalkan proses)
  let membershipDeleted = 0;
  try {
    const r = await axios.delete(`${membershipURL}/memberships/${id}`);
    membershipDeleted = r.data.deleted;
  } catch { /* biarkan jika service sedang mati */ }

  // 3) Hapus kehadiran terkait (best-effort)
  let attendanceDeleted = 0;
  try {
    const r = await axios.delete(`${attendanceURL}/attendance/${id}`);
    attendanceDeleted = r.data.deleted;
  } catch { /* biarkan jika service sedang mati */ }

  res.json({ deleted: member.deleted, membershipDeleted, attendanceDeleted });
});

// ---------- Routing ke Membership Service ----------
app.get("/api/packages", (req, res) => forward(res, "get", `${membershipURL}/packages`));
app.get("/api/memberships", (req, res) => forward(res, "get", `${membershipURL}/memberships`));
app.get("/api/memberships/:memberId", (req, res) => forward(res, "get", `${membershipURL}/memberships/${encodeURIComponent(req.params.memberId)}`));
app.post("/api/memberships", (req, res) => forward(res, "post", `${membershipURL}/memberships`, req.body));

// ---------- Routing ke Attendance Service ----------
app.get("/api/attendance/pribadi", (req, res) => forward(res, "get",
  attendanceURL + "/attendance/" + encodeURIComponent(req.account.member_id)));
app.get("/api/attendance", (req, res) => forward(res, "get", `${attendanceURL}/attendance`));
app.get("/api/attendance/count", (req, res) => forward(res, "get", `${attendanceURL}/attendance/count`));
app.get("/api/attendance/count/:memberId", (req, res) => forward(res, "get", `${attendanceURL}/attendance/count/${encodeURIComponent(req.params.memberId)}`));
app.post("/api/attendance/absen", (req, res) => forward(res, "post", `${attendanceURL}/attendance/absen`, req.body));
app.put("/api/attendance/record/:id", (req, res) => forward(res, "put", `${attendanceURL}/attendance/record/${encodeURIComponent(req.params.id)}`, req.body));
app.delete("/api/attendance/record/:id", (req, res) => forward(res, "delete", `${attendanceURL}/attendance/record/${encodeURIComponent(req.params.id)}`));

const publicDir = path.join(__dirname, "..", "..", "frontend");
const send = file => (req, res) => res.sendFile(path.join(publicDir, file));
app.get("/style.css", send("style.css"));
app.get("/auth.js", send("auth.js"));
app.get(["/login", "/verifikasi", "/kotak-uji", "/index.html"], send("index.html"));
app.get(["/admin", "/server.html"], (req, res) => {
  if (!req.account) return res.redirect("/login");
  if (req.account.role !== "server") return res.redirect("/");
  send("server.html")(req, res);
});
app.get(["/", "/client.html"], (req, res) => {
  if (!req.account) return res.redirect("/login");
  if (req.account.role === "server") return res.redirect("/admin");
  send("client.html")(req, res);
});
app.listen(SERVICE.port, "127.0.0.1", () => {
  console.log(`[${SERVICE.name}] http://localhost:${SERVICE.port}`);
});
