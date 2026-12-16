# Integrasi Gateway ke Smart Contract FarmData (Sesi 21-22)

Dokumen ini menjelaskan bagaimana data sensor yang diterima gateway otomatis dicatat ke blockchain lokal (Hardhat), dan bagaimana keasliannya diverifikasi.

## 1. Tujuan

Setiap data sensor yang masuk lewat MQTT:
1. diproses oleh gateway (aturan irigasi, Multi-Sig, verifikasi pompa),
2. dihitung hash SHA-256-nya (berantai dengan hash sebelumnya),
3. langsung disimpan ke smart contract lewat `storeData()`.

Yang disimpan di blockchain hanya **hash dan metadata**, bukan data sensor mentah. Data lengkap tetap di `results.json`.

## 2. Alur data

```
sensor.js ──MQTT──▶ gateway.js / processor.js
                         │  1. validasi payload
                         │  2. aturan irigasi + Multi-Sig + verifikasi aliran air
                         │  3. SHA-256 (previous_hash + data)
                         ├──▶ results.json            (data lengkap + hash)
                         └──▶ chain.js ─▶ contract FarmData.storeData(
                                            deviceId, dataHash, previousHash, decision)
                                                   │
dashboard.js ◀── membaca results.json + event DataStored dari blockchain
```

## 3. Komponen

| File | Fungsi |
|---|---|
| `gateway.js` | Menerima MQTT, memproses data, membuat hash, memanggil `chain.js` |
| `processor.js` | Pintu masuk yang menjalankan `gateway.js` (sesuai langkah di slide) |
| `chain.js` | Mengirim `storeData()` ke kontrak. Jika blockchain mati, pencatatan di-skip dan gateway tetap jalan |
| `src/contractClient.js` | Membuat koneksi ke kontrak (ethers v6) dari `config/contractInfo.json` atau `deployment.json` |
| `config/contractInfo.json` | Alamat kontrak, lokasi ABI, dan URL node |
| `tools/` | Alat cek: signature `storeData`, bytecode kontrak, jumlah record, dan audit `results.json` |
| `contracts/FarmData.sol` | Smart contract penyimpan hash |

## 4. Menjalankan

```
npm run chain          # terminal 1: blockchain lokal (biarkan hidup)
npm run deploy         # terminal 2: deploy kontrak
node processor.js      # terminal 3: terima data + simpan ke blockchain
node sensor.js         # terminal 4: kirim data sensor
npm run dashboard      # opsional: http://localhost:3000
```

## 5. Verifikasi

```
node tools/printStoreSig.js       # storeData(string,string,string,string)
node tools/checkCode.js           # memastikan kontrak ada di alamat tersebut
node tools/verifyCountAndLast.js  # jumlah record dan record terakhir di blockchain
node tools/verifyOnChain.js       # audit results.json terhadap blockchain
```

Status hasil audit:

| Status | Arti |
|---|---|
| `ASLI` | Hash cocok dengan datanya dan tercatat di blockchain yang aktif |
| `VALID_LOKAL` | Hash cocok dengan datanya, tapi tidak ada di blockchain yang aktif (data lama atau dibuat saat node mati) |
| `DIUBAH` | Isi record tidak cocok dengan hash-nya, berarti data sudah dimodifikasi |
| `RANTAI_PUTUS` | `previous_hash` tidak sama dengan hash record sebelumnya |

### Pengujian modifikasi data
1. Hentikan `processor.js` dan `sensor.js`.
2. Ubah satu angka di salah satu record pada `results.json` (misalnya `water_flow_liters`).
3. Jalankan `node tools/verifyOnChain.js`.
4. Record yang diubah muncul sebagai `DIUBAH`, dan dashboard juga menandainya.

## 6. Penanganan kegagalan

| Kondisi | Perilaku |
|---|---|
| Node Hardhat mati | Gateway tetap menyimpan ke `results.json`, pencatatan on-chain di-skip |
| Node di-restart (chain kosong) | `chain.js` mendeteksi tidak ada kontrak di alamat lama dan meminta deploy ulang |
| Transaksi beruntun | Pesan diproses berurutan, dan cache nonce dimatikan untuk menghindari `nonce too low` |

## 7. Batasan

- Ini simulasi lokal. Data hilang saat Hardhat node ditutup.
- Multi-Sig masih simulasi acak, belum berupa kontrak.
- Broker MQTT yang dipakai bersifat publik.
- Blockchain hanya membuktikan data tidak berubah setelah disimpan, bukan bahwa sensornya benar.

## 8. Bukti pengujian
### 8.1 Deploy kontrak
Alamat kontrak hasil deploy di laptop kami: `0x5FbDB2315678afecb367f032d93F642f64180aa3`

![Output deploy](bukti-deploy.png)

### 8.2 Data masuk ke blockchain
Terminal `processor.js` menampilkan `Tersimpan on-chain` untuk setiap data sensor.

![Processor tersimpan on-chain](bukti-processor.png)

### 8.3 Audit sebelum modifikasi
Hasil `node tools/verifyOnChain.js` sebelum data diubah: semua record `VALID_LOKAL`, rantai utuh.

![Audit awal](bukti-audit-awal.png)

### 8.4 Audit setelah modifikasi
Satu angka di `results.json` diubah, lalu `node tools/verifyOnChain.js` menandai record tersebut sebagai `DIUBAH`.

![Audit setelah tamper](bukti-audit-tamper.png)
_Tambahkan screenshot di sini: output deploy, terminal processor (`Tersimpan on-chain`), `verifyCountAndLast`, `verifyOnChain` sebelum dan sesudah modifikasi data, serta tampilan dashboard._
