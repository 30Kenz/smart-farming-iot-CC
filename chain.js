// chain.js — jembatan gateway.js -> blockchain (Hardhat lokal).
// Sekarang memakai src/contractClient.js + config/contractInfo.json (struktur sesi 21-22).
// Menyediakan storeOnChain() yang menanam hash ke smart contract FarmData.
//
// Didesain "aman": kalau node blockchain / deployment belum ada,
// gateway tetap jalan — pencatatan on-chain hanya di-skip.
// Fungsi yang diekspor SAMA seperti sebelumnya, jadi gateway.js tidak perlu diubah.

let contract = null; // instance contract, null = blockchain tidak aktif
let enabled = false;

async function initChain() {
  try {
    const { getFarmContract } = require("./src/contractClient");
    const c = getFarmContract();

    await c.provider.getBlockNumber(); // tes koneksi ke node

    // Hardhat node yang di-restart = chain kosong, alamat lama tidak berisi kontrak lagi
    const code = await c.provider.getCode(c.address);
    if (code === "0x") {
      console.warn("⚠️  Tidak ada kontrak di " + c.address + " (node di-restart?).");
      console.warn("    Jalankan lagi: npm run deploy. Pencatatan on-chain di-skip.");
      enabled = false;
      return false;
    }

    contract = c.contract;
    enabled = true;
    console.log("⛓️  Blockchain aktif — contract FarmData:", c.address);
    return true;
  } catch (err) {
    console.warn("⚠️  Blockchain tidak aktif (" + err.message + ")");
    console.warn("    Pastikan `npm run chain` berjalan dan sudah `npm run deploy`. Pencatatan on-chain di-skip.");
    enabled = false;
    return false;
  }
}

// Kirim satu record ke blockchain. Mengembalikan info tx, atau null jika di-skip.
// storeData(deviceId, dataHash, previousHash, decision) — 4 argumen string.
async function storeOnChain({ deviceId, dataHash, previousHash, decision }) {
  if (!enabled || !contract) return null;
  try {
    const tx = await contract.storeData(deviceId, dataHash, previousHash, decision);
    const receipt = await tx.wait();
    const count = await contract.getCount();
    return {
      tx_hash: receipt.hash,
      block_number: receipt.blockNumber,
      onchain_index: Number(count) - 1,
    };
  } catch (err) {
    console.error("❌ Gagal menyimpan ke blockchain:", err.message);
    return null;
  }
}

module.exports = { initChain, storeOnChain, isEnabled: () => enabled };
