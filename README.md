# Luna Finance

Aplikasi desktop Windows untuk keuangan Lunatopup dan Lunapremium. Data tersimpan lokal di komputer kamu (SQLite), jadi jalan tanpa internet.

Nama "Luna Finance" masih sementara. Logonya cuma tulisan, belum ada logo sungguhan.

## Isi rilis pertama

- **Lunatopup > Data Keuangan**: catat saldo akhir tiap channel (Seabank, Flip, Jago, Gopay, Duitku, Digiflazz), profit harian dihitung otomatis dari selisih saldo, dashboard, data utang-piutang, laporan + ekspor CSV.
- **Lunapremium App**: pricelist, data customer (nama, kontak, email opsional), rekap langganan per aplikasi (termasuk tim Canva), pengingat langganan hampir habis, dan **Template WhatsApp**: isi produk, durasi, dan link tim atau akun, teks pesan langsung jadi dan tinggal disalin. Template bisa diubah, dan tiap aplikasi bisa punya **langkah** sendiri (cara bergabung, cara login, dan sebagainya) yang otomatis masuk ke pesan lewat isian `{langkah}`. Di Rekap, tombol **Pesan WhatsApp** di tiap langganan menyusun pesan dari datanya (nama, aplikasi, tanggal berakhir asli, akun dan password dari PIN, langkah aplikasi, link tim), bisa diedit, disalin, atau langsung dibuka di WhatsApp. Link undangan disimpan **per tim** (tombol Isi link tim di header tim), jadi cukup diisi sekali. Nomor yang ditempel dari WhatsApp (+62 812-3456) otomatis jadi angka saja.
- **Pribadi**: kalender kegiatan dengan kategori berwarna (Pribadi, Kuliah, Momentum, Mahesa, Lunatopup) dan pengingat H-1 atau 5 jam sebelumnya lewat notifikasi Windows. Agenda hari ini juga tampil di Beranda.
- **Bisnis > Mahesa**: pekerjaan sebagai social media manager untuk wedding organizer, khusus TikTok dan Instagram. **Konten** punya kalender bulanan dan daftar per **pilar konten** (edukasi, behind the scene, dan sebagainya), dengan tahap Ide, Brief, Produksi, Review, Terjadwal, Terposting. Tiap konten menyimpan platform, format, jadwal dan jam, brief, caption, hashtag, dan link posting. Konten yang sama bisa disalin ke platform lain. Konten yang belum terposting padahal tanggalnya lewat ditandai Terlambat. Pengingat lewat notifikasi desktop jam 09.00 untuk konten yang belum terposting dan sudah punya tanggal: H-1 dan hari H, lalu tiap hari bila terlambat (sampai 7 hari). **Caption dan hashtag** disimpan sebagai bank teks yang bisa disisipkan dari form konten. **Insight** diisi manual: angka tiap konten terposting (tayangan, jangkauan, suka, komentar, dibagikan, disimpan, dihitung jadi persen interaksi) dan catatan akun per minggu (pengikut, jangkauan, selisih dari catatan sebelumnya). **Inquiry** mencatat calon klien yang tanya lewat WhatsApp dari tanya, pricelist terkirim, survei, sampai deal atau batal, dengan jadwal follow up yang diingatkan jam 09.00 di hari jadwalnya, lalu tiap hari bila terlewat (sampai 14 hari), dan tombol WhatsApp yang membawa pesan follow up. Tidak ada koneksi otomatis ke akun TikTok atau Instagram, tidak ada posting otomatis, tidak ada tagihan, dan data Mahesa tidak masuk bot Telegram.
- **Lunatopup > Data Top Spender**: top spender tiap bulan (peringkat 1 sampai 3) dengan total spend dan kode voucher hadiah. Tombol "Buat kode" memakai pola `T{bulan-1}P{peringkat}XXXX` dan menolak kode yang sudah pernah dipakai. Ada pratinjau email yang disensor untuk poster, hadiah bisa diubah, dan daftar voucher satu bulan bisa disalin sekali klik untuk dipasang di website.
- **Lunatopup > Data Voucher**: nama voucher default tiap bulan dan berapa kali terpakai, lengkap dengan total, rata-rata, dan bulan terbanyak.
- **Lunatopup > Data Keuangan > Operasional**: catat biaya usaha (server, iklan, langganan, gaji, dan lain-lain) satu kali, bulanan, atau tahunan, lengkap dengan **tagihan rutin**. Tagihan rutin diingatkan lewat notifikasi desktop 3 hari sebelum dan di hari jatuh tempo, dan tombol **Sudah dibayar** langsung mencatat biayanya lalu memajukan jatuh tempo berikutnya (tanggal 31 kembali ke 31 setelah bulan yang pendek). Tiap biaya dipilih dibayar dari saldo channel mana, atau **di luar saldo aplikasi**. Biaya tahunan dibagi rata ke 12 bulan di laporan. Hanya untuk Lunatopup, belum ada pemisahan per bisnis.
- **Bisnis > Momentum**: project klien dari inquiry sampai selesai (klien, tanggal acara, lokasi, tenggat serah hasil, paket dan item, diskon), arus kas (uang masuk dari klien dan biaya project atau umum), **invoice klien** (DP 30%, pelunasan, pembayaran penuh, atau termin lain) dengan nomor otomatis `INV/MOM/tahun/bulan/urut`, **PDF invoice** yang dibuat di komputer sendiri, teks **WhatsApp** siap kirim, dan laporan bulanan atau tahunan + ekspor CSV. Menandai invoice lunas otomatis mencatat pembayarannya di project. Acara dan tenggat serah hasil otomatis masuk ke kalender Pribadi (kategori Momentum). Invoice yang sudah dikirim diingatkan lewat notifikasi desktop H-1, di hari jatuh tempo, lalu tiap hari bila terlambat. **Worker** punya data kontak dan rekening, lalu ditugaskan ke project dengan peran, tanggal kerja, dan honor. Menandai honor **dibayar** otomatis mencatat biaya "Honor crew" di project itu, jadi laba project ikut berkurang, dan membatalkannya menghapus biaya tersebut lagi. **Slip honor** per worker per bulan (PDF dan teks WhatsApp) dibuat saat dibutuhkan dari data penugasan. Momentum juga punya **tagihan rutin** sendiri (bulanan atau tahunan) yang diingatkan lewat notifikasi dan tampil di dashboard. Nama usaha, alamat, rekening, logo, awalan nomor, dan persen DP diatur di **Identitas invoice**.
- **Lunatopup > Data Investor** *(fitur baru, belum dirilis, ada di cabang `fitur/investor`)*: catat investor, **setoran** (otomatis jadi modal masuk, bukan profit) dan **penarikan** dengan tanggal berlaku (bawaan 3 hari setelah permintaan; uangnya baru tercatat sebagai modal keluar saat ditandai dibayar). Tiap bulan, **Bagi hasil** dihitung dari profit bersih (profit harian dikurangi biaya operasional) dengan rumus di bawah, disimpan sebagai **draf**, dicek, ditandai **terkirim** (salinan laporan disimpan dan tidak berubah lagi), lalu **ditambahkan ke modal** investor (catatan buku saja, tidak ada uang bergerak). Laporan bulanan berupa **PDF** dan teks **WhatsApp** (pola yang sama dengan invoice Momentum, memakai Identitas invoice untuk nama dan logo). Kamu yang mengirimnya sendiri, aplikasi tidak mengirim apa pun. Ada **ekspor CSV** riwayat dana, **ringkasan kesepakatan** (PDF, bukan nasihat hukum), dan **pengingat** notifikasi desktop untuk tanggal hitung dan penarikan yang jatuh tempo. Semua angka kesepakatan (modal pengelola, batas profit, persen, tanggal hitung, lama pemberitahuan, usulan setoran) bisa diubah di **Pengaturan investor**.
- PIN, tema terang/gelap/ikut Windows, cadangan harian otomatis (30 terakhir), backup dan restore manual, ikon tray.
- **Buka otomatis** bersama Windows (ala Steam): jendela langsung terbuka saat Windows menyala, supaya ingat mencatat. Diatur di Pengaturan, Aplikasi desktop. Kalau gagal, pesan error aslinya ditampilkan di sana.
- **Notifikasi desktop Windows** untuk pengingat kegiatan dan langganan customer yang hampir habis. Tombol **Tes notifikasi** di Pengaturan untuk mengecek.

- **Sinkron cloud** ke Supabase milikmu sendiri (project `luna-finance`), otomatis saat aplikasi dibuka dan tiap 10 menit, plus tombol **Perbarui data** di pojok atas.
- **Bot Telegram** untuk catat dan cek utang-piutang dari HP.

Poster Top Spender dan Voucher bulanan tetap dibuat lewat chat Claude, aplikasi hanya mencatat datanya.

## Rumus profit

```
Profit = (saldo akhir - saldo awal) - modal masuk + modal keluar
         + piutang baru - piutang dibayar - utang baru + utang dibayar
```

Dihitung saat ditampilkan, tidak disimpan. Contoh: saldo awal Rp1.000.000, akhir Rp850.000, piutang baru Rp200.000, maka profit Rp50.000.

Uang utang-piutang dan setor/tarik modal tidak ikut dihitung sebagai profit.

### Biaya operasional

Biaya yang dibayar **dari saldo channel** menurunkan saldo, jadi di rumus di atas ditambahkan kembali supaya profit harian tetap murni hasil jualan:

```
Profit = ... + biaya operasional yang dibayar dari saldo channel pada hari itu
```

Biaya yang dibayar **di luar saldo aplikasi** tidak mengubah saldo, jadi tidak ikut rumus harian sama sekali. Pengurangannya muncul di Laporan dan Dashboard sebagai **profit bersih**:

```
Profit bersih bulan = jumlah profit harian (profit kotor) - beban operasional bulan itu
```

Biaya tahunan (misalnya domain) dibagi rata ke 12 bulan mulai bulan dibayar, sisa pembagian masuk ke bulan-bulan paling awal. Laporan punya tampilan **Bulanan** dan **Tahunan**.

### Bagi hasil investor

```
Profit bersih bulan  = jumlah profit harian di periode - biaya operasional bulan itu
Porsi investor       = modal investor / (modal pengelola + modal investor)
Bagian tingkat 1     = min(profit bersih, batas) x persen tingkat 1      (bawaan batas Rp1.000.000, 30%)
Bagian tingkat 2     = (profit bersih - batas) x persen tingkat 2        (bawaan 40%), hanya bila di atas batas
Bagi hasil investor  = porsi investor x (bagian tingkat 1 + bagian tingkat 2)
Profit bersih <= 0   -> bagi hasil Rp0, modal investor tidak dikurangi
```

Pembulatan ke rupiah terdekat (setengah ke atas), dihitung dengan bilangan bulat besar (BigInt) supaya tidak ada selisih desimal. Hasilnya **ditambahkan ke modal investor**, bukan uang baru, jadi ikut dihitung di bulan berikutnya. Contoh: modal investor Rp1.000.000, modal pengelola Rp7.600.000, profit bersih Rp1.500.000 menghasilkan Rp58.140. Lima contoh dari PRD ada di `src/lib/investor.test.ts`.

Aturan waktu: dihitung tiap tanggal hitung (bawaan 30, di bulan pendek hari terakhir bulan). Periode sebuah bulan dimulai sehari setelah tanggal hitung bulan sebelumnya. Setoran dan penarikan baru ikut modal bulan berikutnya setelah tanggal hitung. Bulan harus dihitung berurutan: bulan sebelumnya harus sudah ditambahkan ke modal. Laporan baru bisa ditandai terkirim setelah tanggal hitung, dan setelah itu setoran dan penarikan yang masuk ke periode itu terkunci sampai dikembalikan ke draf. Pengaturan yang dipakai (persen, batas) disimpan di hitungan, jadi mengubah Pengaturan investor tidak mengubah hitungan yang sudah terkirim. Biaya operasional memakai bulan kalender penuh, sedangkan profit harian memakai periode tanggal hitung, jadi tanggal 31 masuk periode bulan berikutnya.

Data investor hanya ada di komputer ini, cadangan, dan Supabase milikmu. Pengaturan investor ikut sinkron seperti data lain.

## Cara paling gampang: rilis lewat GitHub (tanpa install apa-apa)

1. Kode ada di repo GitHub (repo harus **public** supaya update otomatis bisa jalan).
2. Buka tab **Actions**, pilih **Rilis Windows**, klik **Run workflow**.
3. Tunggu sekitar 10 menit. Hasilnya muncul di **Releases** sebagai `Luna Finance v<versi>`, berisi installer `.exe`.
4. Jalankan installer. SmartScreen akan memperingatkan karena aplikasi belum ditandatangani Microsoft. Klik **More info**, lalu **Run anyway**.

Prasyarat sekali saja: tambah secret `TAURI_SIGNING_PRIVATE_KEY` di Settings repo, Secrets and variables, Actions. Isinya kunci penandatangan update (jangan dibagikan ke siapa pun).

## Update aplikasi

Aplikasi mengecek Releases saat dibuka. Kalau ada versi baru, muncul pemberitahuan, lalu pasang lewat **Pengaturan, Pembaruan aplikasi, Pasang dan mulai ulang**. Data tidak terhapus.

Untuk merilis versi baru: naikkan angka versi di `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, dan `src-tauri/tauri.conf.json` (semuanya sama), push, lalu jalankan workflow **Rilis Windows**.

## Build di laptop sendiri

Perlu dipasang dulu:

1. [Node.js](https://nodejs.org) 20 atau lebih baru.
2. [Rust](https://rustup.rs).
3. **Microsoft C++ Build Tools** (pilih workload "Desktop development with C++"). WebView2 sudah ada di Windows 11.

Lalu di folder proyek:

```
npm install
npm run tauri dev       # mode pengembangan
npm run tauri build     # bikin installer, hasilnya di src-tauri/target/release/bundle/nsis
```

Build pertama lama (Rust mengompilasi banyak paket). Build berikutnya jauh lebih cepat.

## Coba tampilannya di browser saja

```
npm install
npm run dev
```

Buka http://localhost:1420. Di browser data disimpan di localStorage, cocok buat coba-coba. Tombol jendela, notifikasi Windows, buka otomatis, dan cadangan harian hanya aktif di aplikasi desktop.

### Momentum

```
Nilai project   = jumlah (jumlah x harga satuan) semua item - diskon
Sisa tagihan    = nilai project - pembayaran klien yang sudah masuk
DP              = persen DP (bawaan 30%) x nilai project, dibulatkan ke rupiah
Pelunasan       = sisa tagihan saat invoice dibuat
Laba project    = nilai project - biaya yang dikaitkan ke project (termasuk honor yang sudah dibayar)
Honor           = belum dibayar sampai ditandai dibayar; baru saat itu jadi biaya Honor crew
Laba bersih     = uang masuk bulan itu - biaya bulan itu   (per tanggal bayar)
```

Status bayar klien (Belum bayar, Sudah DP, Lunas, Kelebihan bayar) dihitung dari pembayaran yang tercatat, tidak disimpan. Tahap project hanya Inquiry, Booking, Produksi, Selesai, atau Batal. Invoice menyimpan **salinan** isi project saat dibuat, jadi invoice yang sudah dikirim tidak berubah diam-diam bila project diubah. Invoice draft bisa diperbarui dari project lewat kotak centang di form ubah. Project yang sudah punya pembayaran atau biaya tidak bisa dihapus, ubah tahapnya jadi Batal. Biaya project selalu dihitung penuh di bulan dibayar, biaya umum boleh dibagi 12 bulan.

Identitas invoice (termasuk logo) disimpan di komputer ini dan ikut berkas cadangan, tapi **tidak ikut sinkron cloud**. Di komputer lain perlu diisi sekali lagi.

## Perintah lain

```
npm test       # 376 tes (parser nominal, profit, utang, premium, kalender dan pengingat, template dan langkah, nomor WhatsApp, backup, sinkron, top spender, voucher, sensor, biaya operasional dan tagihan rutin, Momentum: project, pembayaran, invoice, pengingat, PDF, CSV, worker, honor, slip, tagihan rutin Momentum, Mahesa: konten, pilar, insight, inquiry, pengingat, Investor: rumus bagi hasil dengan 5 contoh PRD, periode dan modal, status, sinkron, PDF, CSV, pengingat)
npm run build  # cek tipe + build web
```

## Catatan keamanan

- PIN mengunci tampilan dan mengenkripsi password customer yang disimpan (AES-GCM, kunci dari PIN). Lupa PIN berarti password tersimpan tidak bisa dibuka lagi.
- PIN tidak mengenkripsi file database. Kalau laptop dipakai bareng orang lain, aktifkan BitLocker.
- Pengingat dan notifikasi hanya jalan selama aplikasi hidup. Tombol tutup (X) menyembunyikan aplikasi ke tray supaya tetap jalan. Keluar penuh lewat klik kanan ikon tray, pilih **Keluar**.
- Aplikasi tidak ditandatangani, jadi SmartScreen akan muncul saat pertama install.

## Memasang fitur Investor ke Supabase (langkah 1 dan 2 sudah dijalankan di project luna-finance pada 2026-12-07)

Fitur Investor memakai enam tabel baru, jadi server perlu diperbarui **sebelum** aplikasi barunya dirilis. Urutannya:

1. Jalankan `supabase/migrations/0010_v0_10_investor.sql` di Supabase (SQL Editor). Isinya membuat enam tabel (RLS aktif, tanpa kebijakan) dan memperbarui fungsi `sync_push` supaya mengenal tabel itu. Tidak mengubah atau menghapus data yang ada.
2. Deploy ulang Edge Function `sync` dari `supabase/functions/sync`.
3. Baru rilis aplikasinya (naikkan versi dan jalankan workflow rilis Windows).

Kalau aplikasi baru terlanjur sinkron sebelum langkah 1 dan 2, data investor tetap aman di komputer dan menunggu di antrean sampai server siap. Klien lama tidak terpengaruh.

## Lokasi data (Windows)

- Database: `%APPDATA%\id.lunatopup.finance\luna.db`
- Cadangan harian: `%APPDATA%\id.lunatopup.finance\backups\`

## Sinkron cloud dan bot Telegram

Kode server ada di `supabase/functions` (`sync` dan `telegram`). Tabel dan fungsi `sync_push` sudah dibuat di project Supabase. Semua tabel memakai RLS tanpa kebijakan, jadi hanya Edge Function (service role) yang bisa membaca atau menulis. Akses ke fungsi dijaga `SYNC_KEY`.

Secret yang dibutuhkan (Supabase, Edge Functions, Secrets):

- `SYNC_KEY`: kunci panjang acak, sama dengan yang diisi di aplikasi (Pengaturan, Sinkron cloud).
- `TELEGRAM_BOT_TOKEN`: dari @BotFather.
- `TELEGRAM_OWNER_ID`: ID Telegram kamu. Sebelum diisi, bot hanya membalas `/start` dengan ID pengirim.

Setelah secret terisi, buka sekali `https://<project>.supabase.co/functions/v1/telegram?setup=<SYNC_KEY>` di browser untuk memasang webhook dan daftar perintah bot.

Perintah bot: `/piutang Budi 200rb`, `/utang Budi 200rb`, `/terima Budi 50rb`, `/bayar Budi 50rb`, `/saldo [nama]`, `/daftar`, `/bantuan`. Catatan lewat bot ikut menghitung profit hari itu setelah aplikasi sinkron.

Klien lama (0.2.0) tetap bisa sinkron: fungsi `sync` mengenali versi klien lewat field `v`, tidak mengirim tabel `events` dan kolom `email` ke klien lama, dan tidak membiarkannya menimpa email yang sudah terisi. Versi klien dikirim lewat field `v` (0.2.0 tanpa `v`, 0.3.0 = 2, 0.4.0 = 3, 0.5.0 = 4, 0.6.0 = 5, 0.7.0 = 6, 0.8.0 = 7, 0.9.0 = 8, Investor = 9, versi aplikasi untuk fitur ini belum ditentukan). Tabel `top_spenders` dan `monthly_vouchers` hanya dikirim ke klien v3 ke atas, tabel `team_links` dan kolom `products.wa_steps` hanya ke klien v4, tabel `expenses` dan `recurring_expenses` hanya ke klien v5, lima tabel Momentum (`mom_projects`, `mom_items`, `mom_payments`, `mom_invoices`, `mom_expenses`) hanya ke klien v6, tiga tabel Momentum berikutnya (`mom_workers`, `mom_assignments`, `mom_recurring`) hanya ke klien v7, lima tabel Mahesa (`mah_pillars`, `mah_posts`, `mah_snippets`, `mah_weekly`, `mah_inquiries`) hanya ke klien v8, enam tabel Investor (`investors`, `investor_deposits`, `investor_withdrawals`, `investor_payouts`, `investor_reports`, `investor_settings`) hanya ke klien v9. Kolom baru yang tidak dikenal klien lama tidak ikut dikirim dan tidak ditimpa (parameter `keep` pada `sync_push`). Migrasi ada di `supabase/migrations`.

Aturan konflik sinkron: catatan dengan waktu ubah terbaru menang. Salah catat di bot dikoreksi lewat aplikasi desktop.

## Belum ada

- Logo dan nama final untuk aplikasi ini sendiri (logo invoice Momentum bisa diunggah di Identitas invoice).
- Momentum: slip honor dibuat saat dibutuhkan dan tidak menyimpan nomor slip. Bot Telegram belum menyentuh Momentum.
- Mahesa: insight diisi manual karena tidak ada koneksi ke akun TikTok atau Instagram, dan konten tidak diposting dari aplikasi. Pengingat jalan selama aplikasi menyala.
- Investor: laporan bulanan tidak memuat omzet karena aplikasi hanya mencatat saldo dan profit. Belum ada bot Telegram untuk investor, dan tidak ada pengiriman otomatis ke WhatsApp.
- Bot belum bisa mengisi saldo channel atau menampilkan profit, hanya utang-piutang.
- Aplikasi ini belum pernah dijalankan di Windows asli. Seluruh logika dan tampilan sudah dites di browser, tapi bagian cangkang desktop (tray, buka otomatis, notifikasi, jendela kustom) baru bisa dibuktikan setelah build pertama di Windows. Kalau ada yang error di sana, kirim pesan errornya.
