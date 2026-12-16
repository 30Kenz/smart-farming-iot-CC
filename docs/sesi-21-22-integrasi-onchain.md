# Integrasi Gateway ke Smart Contract FarmData (Sesi 21-22)

Dokumen ini menjelaskan bagaimana data sensor yang diterima gateway otomatis dicatat ke blockchain lokal (Hardhat), dan bagaimana keasliannya diverifikasi.

## 1. Tujuan

Setiap data sensor yang masuk lewat MQTT:
1. diproses oleh gateway (aturan irigasi, Multi-Sig, verifikasi pompa),
2. dihitung hash SHA-256-nya (berantai dengan hash sebelumnya),
3. langsung disimpan ke smart contract lewat `storeData()`.

Yang disimpan di blockchain hanya **hash dan metadata**, bukan data sensor mentah. Data lengkap tetap di `results.json`.

## 2. Alur data

![System Architecture](System_Architecture_Diagram.png)

## 3. Data Structure

### 3.1. Payload dari sensor
Dikirim oleh `sensor.js` ke topic `ioteam/irrigation/telemetry` setiap 5 detik.

{
  "device_id": "ESP32_NODE_01",
  "timestamp": 1797405348,
  "telemetry": {
    "soil_moisture_percent": 67,
    "soil_temperature_celsius": 23.2,
    "air_temperature_celsius": 34.8,
    "air_humidity_percent": 69.5,
    "water_ph": 6.2
  },
  "actuator_verification": {
    "pump_status": true,
    "water_flow_liters": 6.5
  }
}

### 3.2. Record di results.json

{
  "device_id": "ESP32_NODE_01",
  "sensor_timestamp": "2026-11-18T18:22:20.000Z",
  "processed_at": "2026-11-18T18:22:20.652Z",
  "telemetry": {
    "soil_moisture_percent": 42,
    "soil_temperature_celsius": 34.3,
    "air_temperature_celsius": 27.1,
    "air_humidity_percent": 60.7,
    "water_ph": 5.5
  },
  "decision": "STANDBY",
  "actuator_verification": {
    "pump_command": "OFF",
    "pump_status_reported": false,
    "water_flow_liters": 0,
    "status": "IDLE"
  },
  "blockchain_log": {
    "previous_hash": "0000000000000000000000000000000000000000000000000000000000000000",
    "hash": "55e2de3a127bdcf0c1616c05c266ef39053750fce14e41d57fd2b721bf974f0e"
  }
}


Ini adalah record pertama di `results.json`, sehingga `previous_hash` berisi 64 angka nol.

### 3.3. Data di smart contract (FarmData)
Setiap record disimpan sebagai struct dengan field berikut:

| Field | Tipe | Isi |
|---|---|---|
| `deviceId` | string | ID perangkat, contoh `ESP32_NODE_01` |
| `dataHash` | string | hash SHA-256 record |
| `previousHash` | string | hash record sebelumnya |
| `decision` | string | `STANDBY`, `IRRIGATE`, atau `REJECTED_BY_MULTISIG` |
| `timestamp` | uint256 | waktu blok, diisi otomatis oleh kontrak |

Data sensor mentah tidak disimpan di blockchain.

### 3.4. Cara hash dibuat
```
hash = SHA256( previous_hash + JSON.stringify(record tanpa blockchain_log) )
```
Hash pertama memakai `previous_hash` berisi 64 angka nol. Karena setiap hash bergantung pada hash sebelumnya, mengubah satu record membuat semua record sesudahnya tidak valid.

## 4. Komponen

| File | Fungsi |
|---|---|
| `gateway.js` | Menerima MQTT, memproses data, membuat hash, memanggil `chain.js` |
| `processor.js` | Pintu masuk yang menjalankan `gateway.js` (sesuai langkah di slide) |
| `chain.js` | Mengirim `storeData()` ke kontrak. Jika blockchain mati, pencatatan di-skip dan gateway tetap jalan |
| `src/contractClient.js` | Membuat koneksi ke kontrak (ethers v6) dari `config/contractInfo.json` atau `deployment.json` |
| `config/contractInfo.json` | Alamat kontrak, lokasi ABI, dan URL node |
| `tools/` | Alat cek: signature `storeData`, bytecode kontrak, jumlah record, dan audit `results.json` |
| `contracts/FarmData.sol` | Smart contract penyimpan hash |

## 5. Menjalankan

```
npm run chain          # terminal 1: blockchain lokal (biarkan hidup)
npm run deploy         # terminal 2: deploy kontrak
node processor.js      # terminal 3: terima data + simpan ke blockchain
node sensor.js         # terminal 4: kirim data sensor
npm run dashboard      # opsional: http://localhost:3000
```

## 6. Verifikasi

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

## 7. Penanganan kegagalan

| Kondisi | Perilaku |
|---|---|
| Node Hardhat mati | Gateway tetap menyimpan ke `results.json`, pencatatan on-chain di-skip |
| Node di-restart (chain kosong) | `chain.js` mendeteksi tidak ada kontrak di alamat lama dan meminta deploy ulang |
| Transaksi beruntun | Pesan diproses berurutan, dan cache nonce dimatikan untuk menghindari `nonce too low` |

## 8. Batasan

- Ini simulasi lokal. Data hilang saat Hardhat node ditutup.
- Multi-Sig masih simulasi acak, belum berupa kontrak.
- Broker MQTT yang dipakai bersifat publik.
- Blockchain hanya membuktikan data tidak berubah setelah disimpan, bukan bahwa sensornya benar.

## 9. Bukti pengujian
### 9.1 Deploy kontrak
Alamat kontrak hasil deploy di laptop kami: `0x5FbDB2315678afecb367f032d93F642f64180aa3`

![Output deploy](bukti-deploy.png)

### 9.2 Data masuk ke blockchain
Terminal `processor.js` menampilkan `Tersimpan on-chain` untuk setiap data sensor.

![Processor tersimpan on-chain](bukti-processor.png)

### 9.3 Audit sebelum modifikasi
Hasil `node tools/verifyOnChain.js` sebelum data diubah:
Ringkasan: { VALID_LOKAL: 484}, total record 484, rantai utuh.

![Audit awal](bukti-audit-awal.png)

### 9.4 Audit setelah modifikasi
Satu angka di `results.json` diubah, lalu `node tools/verifyOnChain.js` menandai record tersebut sebagai `DIUBAH`.

![Audit setelah tamper](bukti-audit-tamper.png)
