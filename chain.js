// chain.js — jembatan gateway.js -> blockchain (Hardhat lokal).
<<<<<<< HEAD
// Sekarang memakai src/contractClient.js + config/contractInfo.json (struktur sesi 21-22).
// Menyediakan storeOnChain() yang menanam hash ke smart contract FarmData.
//
// Didesain "aman": kalau node blockchain / deployment belum ada,
// gateway tetap jalan — pencatatan on-chain hanya di-skip.
// Fungsi yang diekspor SAMA seperti sebelumnya, jadi gateway.js tidak perlu diubah.
=======
// Membaca deployment.json (hasil scripts/deploy.js), lalu menyediakan
// fungsi storeOnChain() untuk menanam hash ke smart contract FarmData.
//
// Didesain "aman": kalau node blockchain / deployment belum ada,
// gateway tetap jalan — pencatatan on-chain hanya di-skip.

const fs = require("fs");
const path = require("path");

const RPC_URL = "http://127.0.0.1:8545";
const DEPLOYMENT_FILE = path.join(__dirname, "deployment.json");
>>>>>>> e6cc6dd6708666406a0c20ca29ba446166e18217

let contract = null; // instance contract, null = blockchain tidak aktif
let enabled = false;

async function initChain() {
<<<<<<< HEAD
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
=======
  let ethers;
  try {
    ({ ethers } = require("ethers"));
  } catch (_) {
    console.warn("⚠️  Paket 'ethers' belum terpasang — pencatatan blockchain dimatikan.");
    return false;
  }

  if (!fs.existsSync(DEPLOYMENT_FILE)) {
    console.warn("⚠️  deployment.json tidak ditemukan — jalankan deploy dulu. Blockchain dimatikan.");
    return false;
  }

  try {
    const deployment = JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, "utf8"));
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    // Hardhat node menyediakan akun default yang sudah terisi dana.
    const signer = await provider.getSigner(0);
    contract = new ethers.Contract(deployment.address, deployment.abi, signer);

    // Tes koneksi
    await provider.getBlockNumber();
    enabled = true;
    console.log("⛓️  Blockchain aktif — contract FarmData:", deployment.address);
    return true;
  } catch (err) {
    console.warn("⚠️  Gagal konek ke blockchain (" + RPC_URL + "):", err.message);
    console.warn("    Pastikan `npx hardhat node` berjalan. Pencatatan on-chain di-skip.");
>>>>>>> e6cc6dd6708666406a0c20ca29ba446166e18217
    enabled = false;
    return false;
  }
}

// Kirim satu record ke blockchain. Mengembalikan info tx, atau null jika di-skip.
<<<<<<< HEAD
// storeData(deviceId, dataHash, previousHash, decision) — 4 argumen string.
=======
>>>>>>> e6cc6dd6708666406a0c20ca29ba446166e18217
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
