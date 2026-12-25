// SmartKelontong versi GitHub Pages: aturan toko yang tadinya di server.js dijalankan di browser.
// Data tersimpan di perangkat pengunjung (localStorage), tidak dikirim ke mana pun.
(function () {
"use strict";
const KUNCI_DATA = "smartkelontong-data";
let cadangan = null; // dipakai kalau browser memblokir localStorage
const simpanan = {
  ambil() { if (cadangan !== null) return cadangan; try { return localStorage.getItem(KUNCI_DATA); } catch (e) { return null; } },
  taruh(teks) {
    if (cadangan !== null) { cadangan = teks; return; }
    try { localStorage.setItem(KUNCI_DATA, teks); }
    catch (e) {
      if (e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED") && localStorage.length) throw new Error("Penyimpanan perangkat penuh. Kurangi foto barang lalu coba lagi.");
      cadangan = teks;
    }
  }
};

// SHA-256 untuk mengacak PIN
function sha256(teks) {
  const K = [], H = [];
  const prima = (n) => { for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
  const pecahan = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
  for (let n = 2; K.length < 64; n++) if (prima(n)) { if (H.length < 8) H.push(pecahan(Math.sqrt(n))); K.push(pecahan(Math.cbrt(n))); }
  const isi = Array.from(new TextEncoder().encode(teks)), bit = isi.length * 8;
  isi.push(128);
  while (isi.length % 64 !== 56) isi.push(0);
  for (let i = 7; i >= 0; i--) isi.push(Math.floor(bit / Math.pow(2, 8 * i)) & 255);
  const putar = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < isi.length; o += 64) {
    const w = [];
    for (let t = 0; t < 64; t++) {
      if (t < 16) w[t] = (isi[o + t * 4] << 24) | (isi[o + t * 4 + 1] << 16) | (isi[o + t * 4 + 2] << 8) | isi[o + t * 4 + 3];
      else {
        const a = w[t - 15], b = w[t - 2];
        w[t] = (w[t - 16] + (putar(a, 7) ^ putar(a, 18) ^ (a >>> 3)) + w[t - 7] + (putar(b, 17) ^ putar(b, 19) ^ (b >>> 10))) | 0;
      }
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const t1 = (h + (putar(e, 6) ^ putar(e, 11) ^ putar(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
      const t2 = ((putar(a, 2) ^ putar(a, 13) ^ putar(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

// Pengganti Express: daftar rute yang dipanggil dari app.js
const rute = [];
const app = {};
for (const cara of ["get", "post", "put", "delete"]) {
  app[cara] = (pola, jalan) => rute.push({ cara: cara.toUpperCase(), bagian: pola.split("/"), jalan });
}
function cocok(bagian, jalur) {
  const j = jalur.split("/"), params = {};
  if (j.length !== bagian.length) return null;
  for (let i = 0; i < j.length; i++) {
    if (bagian[i][0] === ":") params[bagian[i].slice(1)] = decodeURIComponent(j[i]);
    else if (bagian[i] !== j[i]) return null;
  }
  return params;
}
window.panggilToko = function (url, cara, body) {
  const [jalur, tanya] = url.split("?");
  const jawab = { status: 200, data: null };
  const res = { status(k) { jawab.status = k; return res; }, json(d) { jawab.data = JSON.parse(JSON.stringify(d)); return res; } };
  for (const r of rute) {
    const params = r.cara === cara ? cocok(r.bagian, jalur) : null;
    if (!params) continue;
    try { r.jalan({ params, query: Object.fromEntries(new URLSearchParams(tanya || "")), body: body === undefined ? {} : JSON.parse(JSON.stringify(body)) }, res); }
    catch (e) { return { status: 500, data: { error: e.message } }; }
    return jawab;
  }
  return { status: 404, data: { error: "Alamat tidak ditemukan." } };
};

// ---------- Perhitungan harga (sama persis dengan yang ada di public/app.js) ----------
const harga = {};
(function (ekspor) {
  const SATUAN_TIMBANG = ["kg", "g", "gram", "ons", "liter", "l", "ml"];

  // 48000 -> "48.000"
  function titik(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  // Angka biasa dengan koma desimal: 2.5 -> "2,5"; 1200 -> "1.200"
  function angkaId(x) {
    const n = Math.round(Number(x) * 1000) / 1000;
    const bulat = Math.trunc(n);
    const sisa = Math.round(Math.abs(n - bulat) * 1000);
    let s = titik(bulat);
    if (n < 0 && bulat === 0) s = "-0";
    if (sisa) s += "," + String(sisa).padStart(3, "0").replace(/0+$/, "");
    return s;
  }

  function bolehPecahan(barang) {
    return SATUAN_TIMBANG.includes(String(barang.satuan || "").toLowerCase());
  }

  function kemasanJual(barang) {
    return (barang.kemasan || []).filter((k) => k.harga).sort((a, b) => b.isi - a.isi);
  }

  // rincian = { dasar: jumlah satuan terkecil, kemasan: { lusin: 1, papan: 0 } }
  function rapikanRincian(barang, rincian) {
    const r = rincian || {};
    const dasar = Number(r.dasar || 0);
    if (!Number.isFinite(dasar) || dasar < 0) return { error: "Jumlah " + barang.nama + " tidak valid." };
    if (!bolehPecahan(barang) && !Number.isInteger(dasar)) return { error: "Jumlah " + barang.nama + " harus bilangan bulat." };
    const kemasan = {};
    const jual = kemasanJual(barang);
    for (const [nama, nilai] of Object.entries(r.kemasan || {})) {
      const c = Number(nilai);
      if (!c) continue;
      if (!Number.isInteger(c) || c < 0) return { error: "Jumlah " + nama + " tidak valid." };
      if (!jual.some((k) => k.nama === nama)) return { error: "Satuan " + nama + " tidak dijual untuk " + barang.nama + "." };
      kemasan[nama] = c;
    }
    return { rincian: { dasar: Math.round(dasar * 1000) / 1000, kemasan } };
  }

  function hitungBaris(barang, rincian) {
    const jual = kemasanJual(barang);
    const dipakai = {};
    let subtotal = 0;
    let jumlah = rincian.dasar || 0;
    for (const k of jual) {
      const c = (rincian.kemasan || {})[k.nama] || 0;
      if (c) {
        dipakai[k.nama] = (dipakai[k.nama] || 0) + c;
        subtotal += c * k.harga;
        jumlah += c * k.isi;
      }
    }
    // Harga kemasan dipakai otomatis bila lebih murah (contoh: 12 butir telur = harga 1 lusin)
    let sisa = rincian.dasar || 0;
    for (const k of jual) {
      if (k.harga < k.isi * barang.hargaSatuan) {
        const c = Math.floor((sisa + 1e-9) / k.isi);
        if (c > 0) {
          dipakai[k.nama] = (dipakai[k.nama] || 0) + c;
          subtotal += c * k.harga;
          sisa = Math.round((sisa - c * k.isi) * 1000) / 1000;
        }
      }
    }
    subtotal += Math.round(sisa * barang.hargaSatuan);
    jumlah = Math.round(jumlah * 1000) / 1000;
    const normal = Math.round(jumlah * barang.hargaSatuan);
    const teksBaris = teksJumlah(barang, jumlah) + " " + barang.nama;
    const bagian = Object.entries(dipakai).filter(([, c]) => c > 0);
    let teksRiwayat = teksBaris;
    if (bagian.length === 1) {
      const [nama, c] = bagian[0];
      const isi = jual.find((k) => k.nama === nama).isi;
      teksRiwayat += c === 1 && jumlah === isi ? " (" + nama + ")" : " (" + c + " " + nama + ")";
    } else if (bagian.length > 1) {
      teksRiwayat += " (" + bagian.map(([n, c]) => c + " " + n).join(" + ") + ")";
    }
    return { jumlah, subtotal, normal, dipakai, teksBaris, teksRiwayat, label: bagian.length ? bagian[0][0] : null };
  }

  // 1 -> "1"; 0.25 kg -> "0,25 kg"
  function teksJumlah(barang, jumlah) {
    if (bolehPecahan(barang) && !Number.isInteger(jumlah)) return angkaId(jumlah) + " " + barang.satuan;
    return angkaId(jumlah);
  }

  function targetBulat(total) {
    return total % 1000 === 0 ? total - 1000 : Math.floor(total / 1000) * 1000;
  }

  function sisaKasbon(t) {
    const dibayar = (t.cicilan || []).reduce((s, c) => s + c.jumlah, 0);
    return Math.max(0, t.total - (t.uangMuka || 0) - dibayar);
  }

  function tanggalLokal(iso) {
    const d = new Date(iso);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  Object.assign(ekspor, { titik, angkaId, bolehPecahan, kemasanJual, rapikanRincian, hitungBaris, teksJumlah, targetBulat, sisaKasbon, tanggalLokal });
})(harga);

// ---------- Data awal (sesuai frame Figma) ----------
const BARANG_AWAL = [
  { id: 1, nama: "Gula", satuan: "kg", hargaSatuan: 16000, hargaBeli: 14500, kemasan: [{ nama: "karung", isi: 20, harga: null }], stok: 6, batasMin: 5, foto: "foto/gula.jpg", aktif: true },
  { id: 2, nama: "Teh", satuan: "bungkus", hargaSatuan: 5000, hargaBeli: 4000, kemasan: [], stok: 20, batasMin: 5, foto: "foto/teh.jpg", aktif: true },
  { id: 3, nama: "Telur", satuan: "butir", hargaSatuan: 2000, hargaBeli: 1700, kemasan: [{ nama: "lusin", isi: 12, harga: 22000 }, { nama: "papan", isi: 30, harga: 60000 }], stok: 30, batasMin: 12, foto: "foto/telur.jpg", aktif: true },
  { id: 4, nama: "Mi", satuan: "bungkus", hargaSatuan: 3500, hargaBeli: 2800, kemasan: [{ nama: "dus", isi: 40, harga: null }], stok: 24, batasMin: 6, foto: "foto/mi.jpg", aktif: true },
  { id: 5, nama: "Kopi", satuan: "sachet", hargaSatuan: 1500, hargaBeli: 1000, kemasan: [{ nama: "renceng", isi: 10, harga: null }], stok: 4, batasMin: 5, foto: "foto/kopi.jpg", aktif: true },
  { id: 6, nama: "Sabun", satuan: "batang", hargaSatuan: 4000, hargaBeli: 3000, kemasan: [{ nama: "pak", isi: 12, harga: null }], stok: 1, batasMin: 3, foto: "foto/sabun.jpg", aktif: true },
];

function dataBaru() {
  return { versi: 2, barang: JSON.parse(JSON.stringify(BARANG_AWAL)), transaksi: [], mutasi: [], nota: [] };
}

function bacaData() {
  let data = null;
  try { data = JSON.parse(simpanan.ambil() || "null"); } catch (e) { data = null; }
  if (!data || data.versi !== 2) { data = dataBaru(); simpanData(data); }
  for (const k of ["barang", "transaksi", "mutasi", "nota"]) if (!Array.isArray(data[k])) data[k] = [];
  return data;
}

function simpanData(data) { simpanan.taruh(JSON.stringify(data)); }

const rp = (n) => "Rp" + harga.titik(n);
const idBaru = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const bulat = (v, min) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min ? n : NaN;
};
const angka = (v, min) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? Math.round(n * 1000) / 1000 : NaN;
};
const teksBersih = (v, maks) => (typeof v === "string" ? v.trim().slice(0, maks) : "");

// ---------- Akun pemilik toko (masuk dengan nomor HP + PIN 6 angka) ----------
const PIN_MUDAH = ["123456", "654321", "000000", "111111", "222222", "333333", "444444", "555555", "666666", "777777", "888888", "999999", "121212", "112233"];
const hashPin = (pin, garam) => sha256(garam + ":" + pin);
const bersihHp = (v) => String(v || "").replace(/\D/g, "").replace(/^62/, "0");
const samarkanHp = (hp) => hp.slice(0, 4) + " •••• " + hp.slice(-3);
function cekPinBaru(pin) {
  if (!/^\d{6}$/.test(String(pin || ""))) return "PIN harus 6 angka.";
  if (PIN_MUDAH.includes(pin)) return "PIN ini terlalu mudah ditebak. Pilih kombinasi lain.";
  return null;
}
function infoAkun(a) {
  return a ? { terdaftar: true, nama: a.nama, toko: a.toko, jenis: a.jenis, hp: a.hp, hpSamar: samarkanHp(a.hp), dibuat: a.dibuat } : { terdaftar: false };
}
function sisaKunci(a) {
  return a && a.kunciSampai && a.kunciSampai > Date.now() ? Math.ceil((a.kunciSampai - Date.now()) / 1000) : 0;
}

app.get("/api/akun", (req, res) => {
  const data = bacaData();
  res.json({ ...infoAkun(data.akun), kunci: sisaKunci(data.akun) });
});

app.post("/api/akun/daftar", (req, res) => {
  const data = bacaData();
  if (data.akun && !req.body.ganti) return res.status(409).json({ error: "Toko ini sudah punya akun. Silakan masuk." });
  const nama = teksBersih(req.body.nama, 40);
  const toko = teksBersih(req.body.toko, 40);
  const jenis = teksBersih(req.body.jenis, 30) || "Warung kelontong";
  const hp = bersihHp(req.body.hp);
  const pin = String(req.body.pin || "");
  if (!nama) return res.status(400).json({ error: "Nama pemilik wajib diisi (maksimal 40 karakter)." });
  if (!toko) return res.status(400).json({ error: "Nama toko wajib diisi (maksimal 40 karakter)." });
  if (!/^08\d{8,11}$/.test(hp)) return res.status(400).json({ error: "Nomor HP harus diawali 08 dan berisi 10–13 angka." });
  const salahPin = cekPinBaru(pin);
  if (salahPin) return res.status(400).json({ error: salahPin });
  const garam = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  data.akun = { nama, toko, jenis, hp, garam, pin: hashPin(pin, garam), gagal: 0, kunciSampai: 0, dibuat: new Date().toISOString() };
  simpanData(data);
  res.json(infoAkun(data.akun));
});

app.post("/api/akun/masuk", (req, res) => {
  const data = bacaData();
  const a = data.akun;
  if (!a) return res.status(404).json({ error: "Belum ada akun. Daftarkan toko dulu." });
  const tunggu = sisaKunci(a);
  if (tunggu) return res.status(429).json({ error: `Terlalu banyak salah PIN. Coba lagi ${tunggu} detik lagi.`, kunci: tunggu });
  const hp = bersihHp(req.body.hp);
  const pin = String(req.body.pin || "");
  if (hp !== a.hp || hashPin(pin, a.garam) !== a.pin) {
    a.gagal = (a.gagal || 0) + 1;
    let pesan = "Nomor HP atau PIN salah.";
    let kunci = 0;
    if (a.gagal >= 5) { a.gagal = 0; a.kunciSampai = Date.now() + 30000; kunci = 30; pesan = "5 kali salah. Masuk dikunci 30 detik."; }
    else pesan += ` Sisa ${5 - a.gagal} kali percobaan.`;
    simpanData(data);
    return res.status(401).json({ error: pesan, kunci });
  }
  a.gagal = 0; a.kunciSampai = 0; a.terakhirMasuk = new Date().toISOString();
  simpanData(data);
  res.json(infoAkun(a));
});

app.post("/api/akun/lupa-pin", (req, res) => {
  const data = bacaData();
  const a = data.akun;
  if (!a) return res.status(404).json({ error: "Belum ada akun." });
  const hp = bersihHp(req.body.hp);
  const toko = teksBersih(req.body.toko, 40).toLowerCase();
  if (hp !== a.hp || toko !== a.toko.toLowerCase()) return res.status(400).json({ error: "Nomor HP atau nama toko tidak cocok dengan akun." });
  if (req.body.cekSaja) return res.json({ ok: true });
  const salahPin = cekPinBaru(String(req.body.pin || ""));
  if (salahPin) return res.status(400).json({ error: salahPin });
  a.pin = hashPin(String(req.body.pin), a.garam); a.gagal = 0; a.kunciSampai = 0;
  simpanData(data);
  res.json(infoAkun(a));
});

app.put("/api/akun", (req, res) => {
  const data = bacaData();
  const a = data.akun;
  if (!a) return res.status(404).json({ error: "Belum ada akun." });
  if ("nama" in req.body) { const v = teksBersih(req.body.nama, 40); if (!v) return res.status(400).json({ error: "Nama pemilik wajib diisi (maksimal 40 karakter)." }); a.nama = v; }
  if ("toko" in req.body) { const v = teksBersih(req.body.toko, 40); if (!v) return res.status(400).json({ error: "Nama toko wajib diisi (maksimal 40 karakter)." }); a.toko = v; }
  if ("hp" in req.body) { const v = bersihHp(req.body.hp); if (!/^08\d{8,11}$/.test(v)) return res.status(400).json({ error: "Nomor HP harus diawali 08 dan berisi 10–13 angka." }); a.hp = v; }
  if ("pinBaru" in req.body) {
    if (hashPin(String(req.body.pinLama || ""), a.garam) !== a.pin) return res.status(400).json({ error: "PIN lama salah." });
    const salahPin = cekPinBaru(String(req.body.pinBaru));
    if (salahPin) return res.status(400).json({ error: salahPin });
    a.pin = hashPin(String(req.body.pinBaru), a.garam);
  }
  simpanData(data);
  res.json(infoAkun(a));
});

// ---------- Barang ----------
app.get("/api/barang", (req, res) => {
  res.json(bacaData().barang);
});

app.get("/api/mutasi", (req, res) => {
  res.json([...bacaData().mutasi].reverse().slice(0, 200));
});

function validasiBarang(body, data, idSendiri) {
  const nama = teksBersih(body.nama, 40);
  if (nama === "") return { error: "Nama barang wajib diisi (maksimal 40 huruf)." };
  if (data.barang.some((b) => b.id !== idSendiri && b.nama.toLowerCase() === nama.toLowerCase())) {
    return { error: "Nama " + nama + " sudah dipakai barang lain." };
  }
  const hargaSatuan = bulat(body.hargaSatuan, 1);
  if (!hargaSatuan) return { error: "Harga satuan harus angka lebih dari 0." };
  const batasMin = angka(body.batasMin, 0);
  if (batasMin === null || Number.isNaN(batasMin)) return { error: "Batas minimum harus angka 0 atau lebih." };
  const hasil = { nama, hargaSatuan, batasMin };
  if (body.satuan !== undefined) {
    const satuan = teksBersih(body.satuan, 15).toLowerCase();
    if (satuan === "") return { error: "Nama satuan terkecil wajib diisi." };
    hasil.satuan = satuan;
  }
  if (body.kemasan !== undefined) {
    if (!Array.isArray(body.kemasan)) return { error: "Data satuan tidak valid." };
    const kemasan = [];
    for (const k of body.kemasan) {
      const nm = teksBersih(k && k.nama, 15).toLowerCase();
      const isi = angka(k && k.isi, 0);
      const hj = k && (k.harga === "" || k.harga === null || k.harga === undefined) ? null : bulat(k.harga, 1);
      if (nm === "") return { error: "Nama satuan wajib diisi." };
      if (!isi || Number.isNaN(isi) || isi <= 1) return { error: "Isi " + nm + " harus lebih dari 1." };
      if (Number.isNaN(hj)) return { error: "Harga " + nm + " harus angka lebih dari 0 atau dikosongkan." };
      if (kemasan.some((x) => x.nama === nm) || nm === (hasil.satuan || body.satuanLama)) return { error: "Satuan " + nm + " ditulis dua kali." };
      kemasan.push({ nama: nm, isi, harga: hj });
    }
    hasil.kemasan = kemasan;
  }
  if (body.hargaLusin !== undefined) {
    const hl = body.hargaLusin === "" || body.hargaLusin === null ? null : bulat(body.hargaLusin, 1);
    if (Number.isNaN(hl)) return { error: "Harga lusin harus angka lebih dari 0 atau dikosongkan." };
    hasil.hargaLusin = hl;
  }
  return { ok: hasil };
}

function terapkanHargaLusin(barang, hl) {
  const ada = barang.kemasan.find((k) => k.nama === "lusin");
  if (hl === null) {
    if (ada) ada.harga = null;
    barang.kemasan = barang.kemasan.filter((k) => !(k.nama === "lusin" && k.harga === null && k.isi === 12));
  } else if (ada) ada.harga = hl;
  else barang.kemasan.unshift({ nama: "lusin", isi: 12, harga: hl });
}

// ID barang tidak pernah dipakai ulang, walau barang lama sudah dihapus
function idBarangBaru(data) {
  const terpakai = [data.barang.map((b) => b.id), data.mutasi.map((m) => m.barangId || 0), ...data.transaksi.map((t) => t.item.map((it) => it.barangId || 0))].flat();
  data.idBarangTerakhir = Math.max(data.idBarangTerakhir || 0, ...terpakai, 0) + 1;
  return data.idBarangTerakhir;
}
app.post("/api/barang", (req, res) => {
  const data = bacaData();
  const body = req.body || {};
  const v = validasiBarang({ ...body, satuan: body.satuan || "pcs", kemasan: [] }, data, null);
  if (v.error) return res.status(400).json({ error: v.error });
  const stok = angka(body.stok, 0);
  if (stok === null || Number.isNaN(stok)) return res.status(400).json({ error: "Stok harus angka 0 atau lebih." });
  const barang = {
    id: idBarangBaru(data),
    nama: v.ok.nama, satuan: v.ok.satuan, hargaSatuan: v.ok.hargaSatuan, hargaBeli: null,
    kemasan: [], stok, batasMin: v.ok.batasMin, foto: null, aktif: true
  };
  if (v.ok.hargaLusin) terapkanHargaLusin(barang, v.ok.hargaLusin);
  data.barang.push(barang);
  data.mutasi.push({ id: idBaru(), waktu: new Date().toISOString(), barangId: barang.id, jenis: "baru", dari: 0, ke: stok, ket: "barang baru" });
  simpanData(data);
  res.status(201).json(barang);
});

app.put("/api/barang/:id", (req, res) => {
  const data = bacaData();
  const barang = data.barang.find((b) => b.id === Number(req.params.id));
  if (!barang) return res.status(404).json({ error: "Barang tidak ditemukan." });
  const body = req.body || {};
  const v = validasiBarang({ ...body, satuanLama: barang.satuan }, data, barang.id);
  if (v.error) return res.status(400).json({ error: v.error });
  barang.nama = v.ok.nama;
  barang.hargaSatuan = v.ok.hargaSatuan;
  barang.batasMin = v.ok.batasMin;
  if (v.ok.satuan) barang.satuan = v.ok.satuan;
  if (v.ok.kemasan) barang.kemasan = v.ok.kemasan;
  if (v.ok.hargaLusin !== undefined) terapkanHargaLusin(barang, v.ok.hargaLusin);
  if (body.aktif === true) barang.aktif = true;
  simpanData(data);
  res.json(barang);
});

// Tidak dijual lagi (sembunyikan) atau hapus permanen
app.post("/api/barang/:id/sembunyikan", (req, res) => {
  const data = bacaData();
  const barang = data.barang.find((b) => b.id === Number(req.params.id));
  if (!barang) return res.status(404).json({ error: "Barang tidak ditemukan." });
  barang.aktif = false;
  simpanData(data);
  res.json(barang);
});

app.delete("/api/barang/:id", (req, res) => {
  const data = bacaData();
  const i = data.barang.findIndex((b) => b.id === Number(req.params.id));
  if (i < 0) return res.status(404).json({ error: "Barang tidak ditemukan." });
  const [b] = data.barang.splice(i, 1);
  data.idBarangTerakhir = Math.max(data.idBarangTerakhir || 0, b.id);
  // putuskan catatan lama dari ID ini supaya tidak tertukar dengan barang lain
  for (const t of data.transaksi) for (const it of t.item) if (it.barangId === b.id) it.barangId = null;
  for (const n of data.nota) for (const it of n.item) if (it.barangId === b.id) it.barangId = null;
  for (const m of data.mutasi) if (m.barangId === b.id) m.barangId = null;
  simpanData(data);
  res.json({ ok: true });
});

// Foto barang dikirim sebagai data URL (tanpa library upload)
app.post("/api/barang/:id/foto", (req, res) => {
  const data = bacaData();
  const barang = data.barang.find((b) => b.id === Number(req.params.id));
  if (!barang) return res.status(404).json({ error: "Barang tidak ditemukan." });
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec((req.body && req.body.dataUrl) || "");
  if (!m) return res.status(400).json({ error: "Foto harus JPG, PNG, atau WEBP." });
  barang.foto = m[0];
  simpanData(data);
  res.json(barang);
});

// ---------- Stok: barang datang, nota, koreksi ----------
function terimaBarang(data, it, ket, ref) {
  const barang = data.barang.find((b) => b.id === Number(it.barangId));
  if (!barang) return { error: "Barang tidak ditemukan." };
  const jumlah = angka(it.jumlah, 0);
  if (!jumlah || Number.isNaN(jumlah)) return { error: "Jumlah " + barang.nama + " datang minimal 1." };
  if (!harga.bolehPecahan(barang) && !Number.isInteger(jumlah)) return { error: "Jumlah " + barang.nama + " harus bilangan bulat." };
  const hb = it.hargaBeli === undefined || it.hargaBeli === null || it.hargaBeli === "" ? null : bulat(it.hargaBeli, 1);
  if (Number.isNaN(hb)) return { error: "Harga beli " + barang.nama + " harus angka lebih dari 0." };
  const hj = it.hargaJual === undefined || it.hargaJual === null || it.hargaJual === "" ? null : bulat(it.hargaJual, 1);
  if (Number.isNaN(hj)) return { error: "Harga jual " + barang.nama + " harus angka lebih dari 0." };
  return { barang, jumlah, hb, hj, ket, ref };
}

function bukukanDatang(data, t, waktu) {
  const dari = t.barang.stok;
  t.barang.stok = Math.round((t.barang.stok + t.jumlah) * 1000) / 1000;
  if (t.hb) t.barang.hargaBeli = t.hb;
  if (t.hj) t.barang.hargaSatuan = t.hj;
  t.barang.aktif = true;
  const m = { id: idBaru(), waktu, barangId: t.barang.id, nama: t.barang.nama, jenis: "datang", dari, ke: t.barang.stok, ket: t.ket || "barang datang", ref: t.ref || null,
    belanja: Math.round(t.jumlah * (t.hb || t.barang.hargaBeli || 0)) };
  data.mutasi.push(m);
  return { barangId: t.barang.id, nama: t.barang.nama, dari, ke: t.barang.stok, mutasiId: m.id };
}

app.post("/api/stok/datang", (req, res) => {
  const data = bacaData();
  const t = terimaBarang(data, req.body || {}, (req.body && req.body.ket) || "barang datang");
  if (t.error) return res.status(400).json({ error: t.error });
  const hasil = bukukanDatang(data, t, new Date().toISOString());
  simpanData(data);
  res.json(hasil);
});

// Urungkan barang datang (salah input) — stok dikurangi lagi
function kurangiStok(data, barangId, jumlah, ket, ref, waktu) {
  const b = data.barang.find((x) => x.id === barangId);
  if (!b) return null;
  const dari = b.stok;
  b.stok = Math.round((b.stok - jumlah) * 1000) / 1000;
  data.mutasi.push({ id: idBaru(), waktu, barangId: b.id, jenis: "urung", dari, ke: b.stok, ket, ref: ref || null });
  return { barangId: b.id, nama: b.nama, dari, ke: b.stok };
}
app.post("/api/stok/datang/:mutasiId/urungkan", (req, res) => {
  const data = bacaData();
  const m = data.mutasi.find((x) => x.id === req.params.mutasiId && x.jenis === "datang");
  if (!m) return res.status(404).json({ error: "Catatan barang datang tidak ditemukan." });
  if (m.urung) return res.status(400).json({ error: "Barang datang ini sudah diurungkan." });
  if (m.ref && data.nota.some((n) => n.id === m.ref)) return res.status(400).json({ error: "Barang ini masuk lewat nota. Batalkan notanya di halaman Nota." });
  const b = data.barang.find((x) => x.id === m.barangId);
  const jumlah = Math.round((m.ke - m.dari) * 1000) / 1000;
  if (!b) return res.status(404).json({ error: "Barang tidak ditemukan." });
  if (b.stok < jumlah) return res.status(400).json({ error: "Sebagian stok sudah terjual. Pakai Koreksi stok untuk membetulkannya." });
  m.urung = new Date().toISOString();
  const hasil = kurangiStok(data, b.id, jumlah, "urungkan barang datang", m.id, m.urung);
  simpanData(data);
  res.json(hasil);
});
app.post("/api/nota/:id/batal", (req, res) => {
  const data = bacaData();
  const n = data.nota.find((x) => x.id === req.params.id);
  if (!n) return res.status(404).json({ error: "Nota tidak ditemukan." });
  if (n.batal) return res.status(400).json({ error: "Nota " + n.asal + " sudah dibatalkan." });
  for (const it of n.item) {
    const b = data.barang.find((x) => x.id === it.barangId);
    const jumlah = Math.round((it.ke - it.dari) * 1000) / 1000;
    if (b && b.stok < jumlah) return res.status(400).json({ error: "Stok " + b.nama + " sudah terpakai sebagian (sisa " + b.stok + "). Pakai Koreksi stok." });
  }
  const waktu = new Date().toISOString();
  for (const it of n.item) kurangiStok(data, it.barangId, Math.round((it.ke - it.dari) * 1000) / 1000, "batal nota " + n.asal, n.id, waktu);
  n.batal = { waktu };
  simpanData(data);
  res.json(n);
});

// Salah satuan terkecil: ubah ke satuan yang lebih kecil, semua angka dihitung ulang
app.post("/api/barang/:id/pecah-satuan", (req, res) => {
  const data = bacaData();
  const b = data.barang.find((x) => x.id === Number(req.params.id));
  if (!b) return res.status(404).json({ error: "Barang tidak ditemukan." });
  const body = req.body || {};
  const baru = teksBersih(body.satuan, 15).toLowerCase();
  const isi = angka(body.isi, 0);
  const hj = bulat(body.harga, 1);
  if (baru === "") return res.status(400).json({ error: "Tulis nama satuan yang lebih kecil, mis. batang." });
  if (baru === b.satuan || b.kemasan.some((k) => k.nama === baru)) return res.status(400).json({ error: "Satuan " + baru + " sudah dipakai di barang ini." });
  if (!isi || Number.isNaN(isi) || isi <= 1 || !Number.isInteger(isi)) return res.status(400).json({ error: "Isi 1 " + b.satuan + " harus bilangan bulat lebih dari 1." });
  if (!hj || Number.isNaN(hj)) return res.status(400).json({ error: "Harga jual per " + baru + " harus lebih dari 0." });
  const lama = { satuan: b.satuan, harga: b.hargaSatuan };
  const kali = (x) => Math.round(x * isi * 1000) / 1000;
  const dari = b.stok;
  b.kemasan = [{ nama: lama.satuan, isi, harga: body.tetapJualLama === false ? null : lama.harga }, ...b.kemasan.map((k) => ({ ...k, isi: kali(k.isi) }))];
  b.satuan = baru;
  b.hargaSatuan = hj;
  b.stok = kali(b.stok);
  b.batasMin = kali(b.batasMin);
  if (b.hargaBeli) b.hargaBeli = Math.round(b.hargaBeli / isi);
  // catatan lama ikut dihitung ulang supaya batal transaksi / batal nota tetap benar
  for (const t of data.transaksi) for (const it of t.item) if (it.barangId === b.id && typeof it.jumlah === "number") it.jumlah = kali(it.jumlah);
  for (const n of data.nota) for (const it of n.item) if (it.barangId === b.id) { it.dari = kali(it.dari); it.ke = kali(it.ke); }
  for (const m of data.mutasi) if (m.barangId === b.id) { m.dari = kali(m.dari); m.ke = kali(m.ke); }
  data.mutasi.push({ id: idBaru(), waktu: new Date().toISOString(), barangId: b.id, jenis: "satuan", dari: b.stok, ke: b.stok, ket: "satuan diubah: 1 " + lama.satuan + " = " + isi + " " + baru + " (stok " + dari + " " + lama.satuan + ")" });
  simpanData(data);
  res.json(b);
});

// Kasbon: batalkan pembayaran terakhir (salah catat)
app.post("/api/transaksi/:id/kasbon/urungkan", (req, res) => {
  const data = bacaData();
  const t = data.transaksi.find((x) => x.id === req.params.id);
  if (!t || t.metode !== "kasbon" || t.batal) return res.status(404).json({ error: "Kasbon tidak ditemukan." });
  if (!t.cicilan || !t.cicilan.length) return res.status(400).json({ error: "Belum ada pembayaran untuk dibatalkan." });
  t.cicilan.pop();
  simpanData(data);
  res.json(t);
});

// Uang keluar untuk belanja stok (barang datang + nota), yang dibatalkan tidak dihitung
app.get("/api/belanja", (req, res) => {
  const data = bacaData();
  const idNota = new Set(data.nota.map((n) => n.id));
  const daftar = [];
  for (const m of data.mutasi) {
    if (m.jenis !== "datang" || m.urung || (m.ref && idNota.has(m.ref))) continue;
    const b = data.barang.find((x) => x.id === m.barangId);
    const jumlah = Math.round((m.ke - m.dari) * 1000) / 1000;
    const perkiraan = m.belanja === undefined;
    const total = perkiraan ? Math.round(jumlah * ((b && b.hargaBeli) || 0)) : m.belanja;
    if (perkiraan && !total) continue; // catatan lama tanpa harga & barangnya sudah dihapus
    daftar.push({ waktu: m.waktu, jenis: "datang", nama: m.nama || (b ? b.nama : "Barang terhapus"), teks: m.ket === "barang datang" ? angkaTeks(jumlah) + " " + (b ? b.satuan : "") : m.ket, total, perkiraan });
  }
  for (const n of data.nota) {
    if (n.batal) continue;
    daftar.push({ waktu: n.waktu, jenis: "nota", nama: "Nota " + n.asal, teks: n.item.length + " baris barang", total: n.total, perkiraan: false });
  }
  const { dari, sampai } = req.query;
  res.json(daftar.filter((x) => (!dari || harga.tanggalLokal(x.waktu) >= dari) && (!sampai || harga.tanggalLokal(x.waktu) <= sampai))
    .sort((a, b) => (a.waktu < b.waktu ? 1 : -1)));
});
function angkaTeks(n) { return String(n).replace(".", ","); }

app.get("/api/nota", (req, res) => {
  res.json([...bacaData().nota].reverse());
});

app.post("/api/stok/nota", (req, res) => {
  const data = bacaData();
  const body = req.body || {};
  const asal = teksBersih(body.asal, 40);
  if (asal === "") return res.status(400).json({ error: "Isi nama agen atau toko asal nota." });
  if (!Array.isArray(body.item) || body.item.length === 0) return res.status(400).json({ error: "Nota belum berisi barang." });
  const daftar = [];
  for (const it of body.item) {
    const t = terimaBarang(data, it, "nota " + asal);
    if (t.error) return res.status(400).json({ error: t.error });
    daftar.push({ t, teks: teksBersih(it.teks, 60), subtotal: bulat(it.subtotal, 0) || 0 });
  }
  const waktu = new Date().toISOString();
  const nota = { id: idBaru(), waktu, asal, item: [], total: 0 };
  for (const d of daftar) {
    d.t.ref = nota.id;
    const h = bukukanDatang(data, d.t, waktu);
    nota.item.push({ ...h, teks: d.teks, subtotal: d.subtotal });
    nota.total += d.subtotal;
  }
  data.nota.push(nota);
  simpanData(data);
  res.json(nota);
});

app.post("/api/stok/koreksi", (req, res) => {
  const data = bacaData();
  const body = req.body || {};
  const barang = data.barang.find((b) => b.id === Number(body.barangId));
  if (!barang) return res.status(400).json({ error: "Barang tidak ditemukan." });
  const stokBaru = angka(body.stok, 0);
  if (stokBaru === null || Number.isNaN(stokBaru)) return res.status(400).json({ error: "Stok sebenarnya harus angka 0 atau lebih." });
  if (!harga.bolehPecahan(barang) && !Number.isInteger(stokBaru)) return res.status(400).json({ error: "Stok " + barang.nama + " harus bilangan bulat." });
  if (stokBaru === barang.stok) return res.status(400).json({ error: "Stok sebenarnya sama dengan stok tercatat." });
  const ALASAN = ["rusak", "kedaluwarsa", "hilang", "dipakai sendiri", "salah hitung"];
  const alasan = teksBersih(body.alasan, 20).toLowerCase();
  if (!ALASAN.includes(alasan)) return res.status(400).json({ error: "Pilih alasan koreksi stok." });
  const catatan = teksBersih(body.catatan, 80);
  const dari = barang.stok;
  barang.stok = stokBaru;
  data.mutasi.push({ id: idBaru(), waktu: new Date().toISOString(), barangId: barang.id, jenis: "koreksi", dari, ke: stokBaru, ket: alasan + (catatan ? " · " + catatan : "") });
  simpanData(data);
  res.json({ barangId: barang.id, nama: barang.nama, dari, ke: stokBaru, alasan });
});

// ---------- Transaksi ----------
app.get("/api/transaksi", (req, res) => {
  const data = bacaData();
  let daftar = [...data.transaksi].reverse();
  const { dari, sampai } = req.query;
  if (dari) daftar = daftar.filter((t) => harga.tanggalLokal(t.waktu) >= dari);
  if (sampai) daftar = daftar.filter((t) => harga.tanggalLokal(t.waktu) <= sampai);
  res.json(daftar);
});

app.post("/api/transaksi", (req, res) => {
  const data = bacaData();
  const body = req.body || {};
  const daftar = body.item;
  if (!Array.isArray(daftar) || daftar.length === 0) {
    return res.status(400).json({ error: "Belum ada barang. Ketuk tombol barang." });
  }
  const item = [];
  const barangBaru = [];
  const terpakai = {};
  for (const it of daftar) {
    if (it && it.lain) {
      const nama = teksBersih(it.nama, 40);
      const hs = bulat(it.harga, 1);
      const jumlah = bulat(it.jumlah, 1);
      if (nama === "") return res.status(400).json({ error: "Nama barang lain wajib diisi (maksimal 40 huruf)." });
      if (!hs) return res.status(400).json({ error: "Harga " + nama + " harus angka lebih dari 0." });
      if (!jumlah) return res.status(400).json({ error: "Jumlah " + nama + " tidak valid." });
      item.push({ barangId: null, nama, satuan: "pcs", jumlah, teks: jumlah + " " + nama, subtotal: hs * jumlah, modal: 0, lain: true });
      if (it.simpan) barangBaru.push({ nama, harga: hs });
      continue;
    }
    const barang = data.barang.find((b) => b.id === Number(it && it.barangId));
    if (!barang || !barang.aktif) return res.status(400).json({ error: "Barang tidak ditemukan." });
    const r = harga.rapikanRincian(barang, it.rincian);
    if (r.error) return res.status(400).json({ error: r.error });
    const h = harga.hitungBaris(barang, r.rincian);
    if (h.jumlah <= 0) return res.status(400).json({ error: "Jumlah " + barang.nama + " tidak valid." });
    terpakai[barang.id] = Math.round(((terpakai[barang.id] || 0) + h.jumlah) * 1000) / 1000;
    if (terpakai[barang.id] > barang.stok + 1e-9) {
      return res.status(400).json({ error: "Stok " + barang.nama + " tidak cukup. Sisa " + harga.angkaId(barang.stok) + " " + barang.satuan });
    }
    item.push({
      barangId: barang.id, nama: barang.nama, satuan: barang.satuan, jumlah: h.jumlah, rincian: r.rincian,
      teks: h.teksRiwayat, subtotal: h.subtotal, modal: Math.round((barang.hargaBeli || 0) * h.jumlah)
    });
  }
  const subtotal = item.reduce((s, it) => s + it.subtotal, 0);

  // Potongan harga
  let potongan = 0;
  if (body.potongan) {
    const p = body.potongan;
    if (p.jenis === "bulat") potongan = subtotal - harga.targetBulat(subtotal);
    else if (p.jenis === "rp") potongan = bulat(p.nilai, 1);
    else if (p.jenis === "persen") {
      const persen = angka(p.nilai, 0);
      potongan = persen && persen < 100 ? Math.round((subtotal * persen) / 100) : NaN;
    } else potongan = NaN;
    if (!potongan || Number.isNaN(potongan) || potongan >= subtotal) {
      return res.status(400).json({ error: "Potongan harus lebih dari 0 dan kurang dari total belanja." });
    }
  }
  const total = subtotal - potongan;

  const metode = ["tunai", "qris", "transfer", "kasbon"].includes(body.metode) ? body.metode : "tunai";
  let bayar = total;
  let kembalian = 0;
  let pelanggan = null;
  let uangMuka = 0;
  if (metode === "tunai") {
    bayar = bulat(body.bayar, 0);
    if (bayar === null || Number.isNaN(bayar)) return res.status(400).json({ error: "Isi uang diterima dengan angka." });
    if (bayar < total) return res.status(400).json({ error: "Uang kurang. Total " + rp(total) });
    kembalian = bayar - total;
  } else if (metode === "kasbon") {
    pelanggan = teksBersih(body.pelanggan, 30);
    if (pelanggan === "") return res.status(400).json({ error: "Isi nama pelanggan yang berutang." });
    uangMuka = body.uangMuka === "" || body.uangMuka === null || body.uangMuka === undefined ? 0 : bulat(body.uangMuka, 0);
    if (Number.isNaN(uangMuka)) return res.status(400).json({ error: "Uang muka harus angka." });
    if (uangMuka >= total) return res.status(400).json({ error: "Uang muka sudah menutup total. Pilih cara bayar Tunai." });
    bayar = uangMuka;
  }

  // Barang lain yang dicentang "Simpan juga ke daftar barang"
  for (const bb of barangBaru) {
    if (!data.barang.some((b) => b.nama.toLowerCase() === bb.nama.toLowerCase())) {
      const id = data.barang.reduce((m, b) => Math.max(m, b.id), 0) + 1;
      data.barang.push({ id, nama: bb.nama, satuan: "pcs", hargaSatuan: bb.harga, hargaBeli: null, kemasan: [], stok: 0, batasMin: 0, foto: null, aktif: true });
    }
  }

  const waktu = new Date().toISOString();
  const nomorTerakhir = data.transaksi.reduce((m, t) => Math.max(m, parseInt(t.nomor.slice(1), 10) || 0), 0);
  const transaksi = {
    id: idBaru(), nomor: "#" + String(nomorTerakhir + 1).padStart(3, "0"), waktu, item,
    subtotal, potongan, total, metode, bayar, kembalian, pelanggan, uangMuka, cicilan: [], batal: null
  };
  for (const it of item) {
    if (!it.barangId) continue;
    const b = data.barang.find((x) => x.id === it.barangId);
    const dari = b.stok;
    b.stok = Math.round((b.stok - it.jumlah) * 1000) / 1000;
    data.mutasi.push({ id: idBaru(), waktu, barangId: b.id, jenis: "jual", dari, ke: b.stok, ket: it.teks, ref: transaksi.nomor });
  }
  data.transaksi.push(transaksi);
  simpanData(data);
  res.status(201).json(transaksi);
});

app.post("/api/transaksi/:id/batal", (req, res) => {
  const data = bacaData();
  const t = data.transaksi.find((x) => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: "Transaksi tidak ditemukan." });
  if (t.batal) return res.status(400).json({ error: "Transaksi " + t.nomor + " sudah dibatalkan." });
  const waktu = new Date().toISOString();
  for (const it of t.item) {
    const b = it.barangId && data.barang.find((x) => x.id === it.barangId);
    if (!b) continue;
    const dari = b.stok;
    b.stok = Math.round((b.stok + it.jumlah) * 1000) / 1000;
    data.mutasi.push({ id: idBaru(), waktu, barangId: b.id, jenis: "batal", dari, ke: b.stok, ket: "batal " + t.nomor, ref: t.nomor });
  }
  t.batal = { waktu };
  simpanData(data);
  res.json(t);
});

// ---------- Kasbon ----------
app.post("/api/transaksi/:id/kasbon", (req, res) => {
  const data = bacaData();
  const t = data.transaksi.find((x) => x.id === req.params.id);
  if (!t || t.metode !== "kasbon" || t.batal) return res.status(404).json({ error: "Kasbon tidak ditemukan." });
  const sisa = harga.sisaKasbon(t);
  if (sisa <= 0) return res.status(400).json({ error: "Kasbon " + t.pelanggan + " sudah lunas." });
  const jumlah = bulat((req.body || {}).jumlah, 1);
  if (!jumlah || Number.isNaN(jumlah)) return res.status(400).json({ error: "Jumlah dibayar harus lebih dari 0." });
  if (jumlah > sisa) return res.status(400).json({ error: "Jumlah dibayar lebih dari sisa utang " + rp(sisa) + "." });
  t.cicilan.push({ waktu: new Date().toISOString(), jumlah });
  simpanData(data);
  res.json(t);
});
})();
