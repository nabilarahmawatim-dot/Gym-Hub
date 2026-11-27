# FitHub Gym

FitHub adalah aplikasi manajemen gym dengan dashboard anggota dan admin, pendaftaran akun, verifikasi email, pilihan paket, dan pencatatan kehadiran.

**[Buka FitHub Gym online](https://fithub.168-110-207-5.sslip.io/login)**

## Menjalankan lokal

Gunakan Node.js 22.17 atau lebih baru. Dari folder yang berisi package.json:

```sh
npm ci
npm start
```

Setelah server lokal berjalan, buka [FitHub di laptop ini](http://127.0.0.1:5051/login). Untuk mencoba tanpa akun pengirim, daftar sebagai anggota lalu buka **Kotak email uji**. Klik tautan, konfirmasi email, dan masuk.

## Integrasi email dan admin

Atur FITHUB_GMAIL_USER dan FITHUB_GMAIL_PASSWORD untuk SMTP Gmail. Nilai sandi adalah Sandi Aplikasi Google. Alternatif Resend menggunakan RESEND_API_KEY dan MAIL_FROM. Untuk admin, atur FITHUB_ADMIN_EMAIL dan FITHUB_ADMIN_PASSWORD (minimal 12 karakter), lalu daftarkan dan verifikasi akun itu.

## Struktur

- frontend/ berisi halaman, CSS, dan JavaScript browser.
- backend/services/ berisi gateway, autentikasi, dan tiga layanan internal.
- backend/data/ diisi saat aplikasi berjalan. Gunakan folder yang bisa ditulis oleh akun aplikasi.
- backend/start-all.js menjalankan semua layanan.
- deploy/ berisi contoh Nginx, systemd, dan variabel lingkungan.

## Menjalankan server publik

Sesuaikan templat di deploy/ dengan nama host, sertifikat HTTPS, lokasi Node.js dan source, serta akun Linux yang akan menjalankan FitHub. Atur FITHUB_PUBLIC_ORIGIN ke alamat HTTPS tanpa path. Nginx harus meneruskan header Host sesuai alamat publik ke gateway di 127.0.0.1:5051. Mode publik memerlukan pengirim email. Simpan kredensial di luar folder repositori.

## Clone dari GitHub

```sh
git clone https://github.com/nabilarahmawatim-dot/Gym-Hub.git
cd Gym-Hub/FitHub-Gym
npm ci
npm start
```
