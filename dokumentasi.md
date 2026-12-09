# Dokumentasi Integrasi: Blockchain-IoT → Project Smart Farming

> **Tujuan dokumen ini:** menjelaskan modul Blockchain-IoT (smart energy) yang sudah jadi, agar bisa **digabungkan ke project Smart Farming**. Copy file ini ke project smart farming Anda, lalu paste kembali ke Claude saat mau mulai integrasi — supaya Claude langsung paham konteksnya.

---

## 1. Apa yang sudah ada (modul sumber)

Sebuah pipeline **IoT → hash → blockchain** yang sudah berjalan:

- **Sensor virtual (`sensor.js`)** — mengirim data lewat MQTT setiap 5 detik.
- **Processor (`processor.js`)** — menerima data, membuat hash **SHA256**, menyiapkan payload.
- **Smart contract (`EnergyData.sol`)** — menyimpan `deviceId + dataHash + timestamp` di blockchain lokal (Hardhat).
- **Script deploy & test** — `deploy.js`, `testStore.js`.

Yang disimpan di blockchain adalah **hash** data, bukan data mentah. Jika data asli diubah, hash tidak akan cocok → ketahuan dipalsukan. **Inilah inti yang akan dibawa ke smart farming: jaminan keaslian data sensor.**

---

## 2. Konsep yang dipindahkan ke Smart Farming

Arsitektur tetap sama, hanya **jenis data** yang berubah:

| Modul smart energy (sumber) | Versi smart farming (tujuan) |
|---|---|
| `sensor.js` kirim `watt` | Sensor kirim `suhu, kelembaban_tanah, ph, kelembaban_udara, cahaya` |
| `processor.js` hash SHA256 | **Sama** — hashing tidak berubah |
| `EnergyData.sol` | Jadi `FarmData.sol` (struktur record sama) |
| topic `.../energy/data` | topic `.../farm/data` |

**± 90% kode bisa dipakai ulang.** Yang berubah hanya isi payload dan nama.

---

## 3. Rencana integrasi (pilih salah satu)

### Opsi A — Jaminan keaslian data sensor (REKOMENDASI, paling mirip materi)
Sensor pertanian → hash → simpan di blockchain. Narasi: "Data sensor kebun tidak bisa dipalsukan" (untuk sertifikasi organik / asuransi / audit).
**Usaha: kecil.** Tinggal ganti payload & nama contract.

### Opsi B — Ketertelusuran panen (traceability)
Catat tiap tahap di blockchain: tanam → panen → distribusi → toko. Konsumen scan QR → lihat riwayat asli.
**Usaha: sedang.** Perlu tambah fungsi `addStage()` di contract.

### Opsi C — Smart contract irigasi/pupuk otomatis
Jika `kelembaban_tanah < 30%` → trigger pompa, kejadian tercatat permanen.
**Usaha: sedang–besar.** Perlu logika kondisi + aktuator.

---

## 4. Yang perlu disesuaikan saat integrasi

- [ ] **Payload sensor** — ganti field `watt` dengan field pertanian
- [ ] **Nama contract** — `EnergyData` → `FarmData` (opsional, bisa tetap)
- [ ] **Topic MQTT** — samakan antara sensor & processor di project smart farming
- [ ] **Struktur folder** — pastikan contract ada di `contracts/`, config di root
- [ ] **Dependensi** — `mqtt`, `hardhat@^2`, `@nomicfoundation/hardhat-toolbox@hh2`
- [ ] **Hindari konflik** — jika project smart farming sudah punya `package.json`/sensor sendiri, perlu digabungkan hati-hati

---

## 5. Cara pengerjaan (langkah-langkah)

### Bagian Blockchain
```bash
npx hardhat compile                                           # compile contract
npx hardhat node                                              # jalankan node lokal (biarkan terbuka)
npx hardhat run scripts/deploy.js --network localhost        # deploy → dapat CONTRACT_ADDRESS
# tempel CONTRACT_ADDRESS ke scripts/testStore.js baris 4
npx hardhat run scripts/testStore.js --network localhost     # test
```

### Bagian IoT
```bash
node processor.js    # terminal 1 (penerima + hashing)
node sensor.js       # terminal 2 (pengirim data)
```

> Setiap restart `npx hardhat node` → deploy ulang → perbarui `CONTRACT_ADDRESS`.

---

## 6. Contoh smart contract untuk Smart Farming (FarmData.sol)

Struktur sama dengan `EnergyData.sol`, hanya penamaan yang disesuaikan:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract FarmData {
    struct Record {
        string deviceId;
        string dataHash;
        uint256 timestamp;
    }

    Record[] public records;

    event DataStored(string deviceId, string dataHash, uint256 timestamp);

    function storeData(string memory _deviceId, string memory _dataHash) public {
        records.push(Record(_deviceId, _dataHash, block.timestamp));
        emit DataStored(_deviceId, _dataHash, block.timestamp);
    }

    function getRecord(uint256 index) public view
        returns (string memory, string memory, uint256) {
        Record memory r = records[index];
        return (r.deviceId, r.dataHash, r.timestamp);
    }

    function getCount() public view returns (uint256) {
        return records.length;
    }
}
```

---

## 7. Catatan / masalah yang diketahui

- `subscriber.js` di modul sumber punya **bug**: `if/else` memakai `( )` bukan `{ }` → error saat dijalankan. Belum diperbaiki (tidak dipakai di alur utama). Hati-hati jika mau menyalin file ini.
- Broker MQTT yang dipakai **publik** (`broker.hivemq.com`) — cocok untuk belajar, tapi untuk project nyata sebaiknya broker sendiri.

---

## 8. Template pesan untuk dikirim balik ke Claude

Setelah dokumen ini ada di project smart farming, salin dan isi template di bawah, lalu kirim ke Claude:

```
Saya mau menggabungkan modul Blockchain-IoT ke project smart farming saya.
Dokumentasinya ada di file DOKUMENTASI-INTEGRASI.md (terlampir / isinya di atas).

Kondisi project smart farming saya saat ini:
- Sensor yang dipakai: [mis. ESP32 + DHT22 + soil moisture / masih simulasi]
- Sudah pakai MQTT? : [ya/tidak, broker apa]
- Data yang dihasilkan: [mis. suhu, kelembaban tanah, pH]
- Sudah ada blockchain/Hardhat? : [ya/tidak]
- Struktur folder sekarang: [tempel hasil `ls` / `dir`]

Saya mau pilih: [Opsi A / B / C dari dokumen]

Tolong bantu gabungkan.
```
