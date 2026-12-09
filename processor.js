// processor.js — langkah sesi 21-22: "Connect processor.js to Deployed Contract (Auto storeData())"
//
// Di proyek Smart Farming, tugas processor di slide (terima MQTT → buat hash SHA-256
// → otomatis storeData() ke smart contract) SUDAH dikerjakan oleh gateway.js lewat chain.js,
// bahkan lebih lengkap (aturan irigasi, Multi-Sig, verifikasi pompa, rantai hash).
// Jadi di sini tidak ada logika yang diduplikasi: file ini hanya pintu masuk
// supaya langkah di slide (`node processor.js`) tetap bisa dijalankan.
//
// Alur: sensor.js ─MQTT─▶ gateway.js (processor) ─▶ chain.js ─▶ contract FarmData.storeData()
//
// ⚠️ Jalankan SALAH SATU saja: `node processor.js` ATAU `node gateway.js`.
require("./gateway");
