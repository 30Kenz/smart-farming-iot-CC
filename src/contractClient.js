// src/contractClient.js — Klien smart contract FarmData (ethers v6, CommonJS)
// Dipakai oleh chain.js (dipanggil gateway.js) dan semua file di folder tools/.
//
// Alamat kontrak dibaca dari config/contractInfo.json. Kalau isinya masih
// placeholder, otomatis dipakai alamat dari deployment.json (hasil deploy).
// ABI dibaca dari "abiPath" (default: deployment.json, yang sudah berisi "abi").
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const ROOT = path.join(__dirname, "..");

// Mnemonic bawaan Hardhat → akun #0. HANYA untuk blockchain lokal.
const DEFAULT_HARDHAT_MNEMONIC =
  "test test test test test test test test test test test junk";

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function loadContractInfo() {
  let info = {};
  try { info = readJson("config/contractInfo.json"); } catch (_) { /* opsional */ }

  const cfg = {
    networkUrl: "http://127.0.0.1:8545",
    chainId: 31337,
    abiPath: "deployment.json",
    ...info,
  };

  if (!ethers.isAddress(cfg.address)) {
    try {
      const dep = readJson("deployment.json");
      if (ethers.isAddress(dep.address)) cfg.address = dep.address;
    } catch (_) { /* ditangani di bawah */ }
  }
  if (!ethers.isAddress(cfg.address)) {
    throw new Error("Alamat kontrak belum ada. Jalankan dulu: npm run deploy");
  }
  return cfg;
}

function loadAbi(abiPath) {
  try {
    return readJson(abiPath).abi;
  } catch (_) {
    return readJson("deployment.json").abi; // cadangan
  }
}

function getFarmContract() {
  const { address, abiPath, networkUrl, chainId } = loadContractInfo();
  const abi = loadAbi(abiPath);

  // staticNetwork: jangan cek jaringan berulang-ulang (log berisik) saat node mati
  // cacheTimeout: -1 → matikan cache permintaan ethers v6. Tanpa ini, nonce bisa
  // "basi" saat transaksi dikirim beruntun ke Hardhat (error: nonce too low).
  const provider = new ethers.JsonRpcProvider(networkUrl, undefined, {
    staticNetwork: ethers.Network.from(chainId),
    cacheTimeout: -1,
  });
  const wallet = ethers.Wallet.fromPhrase(DEFAULT_HARDHAT_MNEMONIC).connect(provider);
  const contract = new ethers.Contract(address, abi, wallet);

  return { contract, provider, wallet, address };
}

module.exports = { getFarmContract };
