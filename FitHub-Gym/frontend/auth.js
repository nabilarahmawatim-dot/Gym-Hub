const element = id => document.getElementById(id);
const message = text => { element("message").textContent = text; };
const mode = location.pathname;
const token = new URLSearchParams(location.search).get("token");

function selectForm(register) {
  element("register").hidden = !register;
  element("login").hidden = register;
  element("show-register").classList.toggle("active", register);
  element("show-login").classList.toggle("active", !register);
  message("");
}

function bindForm(id, route, getBody, success) {
  const form = element(id);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const response = await fetch("/api/" + route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(getBody(form))
      });
      const result = await response.json();
      if (!response.ok) return message(result.error || "Permintaan gagal.");
      success(result);
    } catch {
      message("Sistem belum dapat dihubungi. Coba lagi.");
    } finally {
      button.disabled = false;
    }
  });
}

async function init() {
  if (mode === "/kotak-uji" || mode === "/verifikasi") {
    element("actions").hidden = true;
    element("login").hidden = true;
    if (mode === "/verifikasi") {
      element("verify").hidden = false;
      element("back").hidden = false;
      bindForm("verify", "verify", () => ({ token }), result => {
        history.replaceState(null, "", "/verifikasi");
        element("verify").hidden = true;
        message(result.message);
      });
      return;
    }
    element("outbox").hidden = false;
    const response = await fetch("/api/auth/outbox");
    if (!response.ok) return message("Kotak email uji sedang dinonaktifkan.");
    const emails = await response.json();
    if (!emails.length) message("Belum ada email verifikasi.");
    for (const email of emails) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = email.link;
      link.textContent = email.email;
      item.append(link);
      element("outbox-list").append(item);
    }
    return;
  }

  element("show-login").onclick = () => selectForm(false);
  element("show-register").onclick = () => selectForm(true);
  element("account-type").onchange = event => {
    const fields = element("member-fields");
    fields.disabled = fields.hidden = event.target.value === "server";
  };
  const formData = form => Object.fromEntries(new FormData(form));
  bindForm("login", "login", formData, result => location.assign(result.role === "server" ? "/admin" : "/"));
  bindForm("register", "register", formData, result => message(result.message));
  const responses = await Promise.all([fetch("/api/auth/mode"), fetch("/api/packages")]);
  const [config, packages] = await Promise.all(responses.map(response => response.json()));
  element("outbox-link").hidden = !config.local;
  for (const [key, value] of Object.entries(packages)) {
    element("package").add(new Option(value.nama + " • Rp" + value.harga.toLocaleString("id-ID"), key));
  }
}
init().catch(() => message("Sistem belum dapat dihubungi. Muat ulang halaman."));
