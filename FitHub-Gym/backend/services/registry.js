// ============================================================
// SERVICE REGISTRY (Service Discovery)
// Daftar semua microservice yang ada di dalam sistem terdistribusi.
// Gateway menggunakan ini untuk menemukan & meneruskan request.
// ============================================================
module.exports = {
  gateway: { name: "API Gateway", host: "127.0.0.1", port: 5051 },
  member: { name: "Member Service", host: "127.0.0.1", port: 5001 },
  membership: { name: "Membership Service", host: "127.0.0.1", port: 5002 },
  attendance: { name: "Attendance Service", host: "127.0.0.1", port: 5003 },
};
