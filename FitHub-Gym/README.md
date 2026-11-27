# FitHub Gym

FitHub adalah aplikasi manajemen gym dengan dashboard anggota dan admin, pendaftaran akun, verifikasi email, pilihan paket, dan pencatatan kehadiran.

## Menjalankan lokal

Gunakan Node.js 22.17 atau lebih baru. Dari folder yang berisi package.json:

```sh
npm ci
npm start
```

Buka http://127.0.0.1:5051/login. Untuk mencoba tanpa akun pengirim, daftar sebagai anggota lalu buka **Kotak email uji**. Klik tautan, konfirmasi email, dan masuk.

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

## Push ke GitHub

Buat repo kosong di GitHub. Ekstrak ZIP, lalu buka terminal di folder FitHub-Gym yang memuat package.json.

```sh
git init -b main
git add .
git commit -m "Tambah FitHub Gym"
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```

Ganti USERNAME dan NAMA-REPO dengan milikmu.