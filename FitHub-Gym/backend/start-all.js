const { spawn } = require("child_process");
const path = require("path");

const services = [
  "member-service.js",
  "membership-service.js",
  "attendance-service.js",
  "gateway.js",
];

console.log("=== Menjalankan Sistem Manajemen Gym (Terdistribusi) ===\n");

services.forEach((file) => {
  const proc = spawn("node", [path.join(__dirname, "services", file)], {
    stdio: "inherit",
  });
  proc.on("exit", (code) =>
    console.log(`[${file}] berhenti dengan kode ${code}`)
  );
});
