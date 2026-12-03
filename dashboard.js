// dashboard.js — server dashboard Smart Irrigation + Blockchain.
// Jalankan: npm run dashboard   →   buka http://localhost:3000
//
// Endpoint:
//   GET /                → halaman dashboard (dashboard/index.html)
//   GET /api/data?limit= → N record terakhir + status blockchain
//   GET /api/verify      → cek keaslian SEMUA record (hash lokal, rantai, dan blockchain)

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 3000;
const RESULT_FILE = path.join(__dirname, "results.json");
const DEPLOYMENT_FILE = path.join(__dirname, "deployment.json");
const HTML_FILE = path.join(__dirname, "dashboard", "index.html");
const RPC_URL = "http://127.0.0.1:8545";
const HARDHAT_CHAIN_ID = 31337;
const MAX_LIMIT = 2000;

// ---------- Baca results.json (tahan terhadap file yang sedang ditulis) ----------
let lastGood = [];
function readResults() {
  try {
    const data = JSON.parse(fs.readFileSync(RESULT_FILE, "utf8"));
    if (Array.isArray(data)) lastGood = data;
  } catch (_) {
    // File sedang ditulis / belum ada → pakai hasil baca terakhir yang valid.
  }
  return lastGood;
}

// ---------- Blockchain ----------
let ethers = null;
try {
  ({ ethers } = require("ethers"));
} catch (_) {
  console.warn("⚠️  Paket 'ethers' tidak ada — status blockchain tidak ditampilkan.");
}

let provider = null;
function getProvider() {
  if (!ethers) return null;
  if (!provider) {
    // staticNetwork: jangan coba deteksi jaringan berulang-ulang saat node mati.
    provider = new ethers.JsonRpcProvider(RPC_URL, undefined, {
      staticNetwork: ethers.Network.from(HARDHAT_CHAIN_ID),
    });
  }
  return provider;
}

function readDeployment() {
  try {
    return JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, "utf8"));
  } catch (_) {
    return null;
  }
}

async function chainStatus() {
  const deployment = readDeployment();
  const p = getProvider();
  const status = {
    connected: false,
    address: deployment ? deployment.address : null,
    onchainCount: null,
    blockNumber: null,
    error: null,
  };
  if (!p) {
    status.error = "Paket ethers tidak terpasang";
    return status;
  }
  if (!deployment) {
    status.error = "deployment.json belum ada — jalankan npm run deploy";
    return status;
  }
  try {
    status.blockNumber = await p.getBlockNumber();
    const contract = new ethers.Contract(deployment.address, deployment.abi, p);
    status.onchainCount = Number(await contract.getCount());
    status.connected = true;
  } catch (err) {
    status.error = "Node blockchain tidak aktif (npm run chain)";
  }
  return status;
}

// ---------- Verifikasi keaslian ----------
// Rumus hash harus sama persis dengan createBlockchainLog() di gateway.js:
//   sha256(previous_hash + JSON.stringify(record tanpa blockchain_log))
function recomputeHash(rec) {
  const { blockchain_log, ...rest } = rec;
  return crypto
    .createHash("sha256")
    .update(blockchain_log.previous_hash + JSON.stringify(rest))
    .digest("hex");
}

// Cache bukti on-chain per transaksi. Dikosongkan saat node di-restart
// (hash blok genesis berubah) atau contract di-deploy ulang.
let receiptCache = new Map();
let cacheKey = null;

async function fetchOnchainHashes(txHashes, deployment) {
  const p = getProvider();
  const result = new Map(); // tx_hash → { dataHash } | null (tidak ada di sesi ini)
  if (!p || !deployment) return { available: false, result };

  let genesis;
  try {
    genesis = (await p.getBlock(0)).hash;
  } catch (_) {
    return { available: false, result };
  }
  const key = genesis + ":" + deployment.address.toLowerCase();
  if (key !== cacheKey) {
    receiptCache = new Map();
    cacheKey = key;
  }

  const iface = new ethers.Interface(deployment.abi);
  const contractAddr = deployment.address.toLowerCase();
  const todo = txHashes.filter((h) => !receiptCache.has(h));

  const BATCH = 25;
  for (let i = 0; i < todo.length; i += BATCH) {
    const chunk = todo.slice(i, i + BATCH);
    const receipts = await Promise.all(
      chunk.map((h) => p.getTransactionReceipt(h).catch(() => null))
    );
    receipts.forEach((rc, j) => {
      let entry = null;
      if (rc && rc.to && rc.to.toLowerCase() === contractAddr) {
        for (const log of rc.logs) {
          if (log.address.toLowerCase() !== contractAddr) continue;
          const parsed = iface.parseLog({ topics: log.topics, data: log.data });
          if (parsed && parsed.name === "DataStored") {
            entry = { dataHash: parsed.args.dataHash, block: rc.blockNumber };
          }
        }
      }
      receiptCache.set(chunk[j], entry);
    });
  }

  for (const h of txHashes) result.set(h, receiptCache.get(h) ?? null);
  return { available: true, result };
}

async function verifyAll() {
  const records = readResults();
  const deployment = readDeployment();

  const txHashes = records
    .map((r) => r.blockchain_log && r.blockchain_log.onchain && r.blockchain_log.onchain.tx_hash)
    .filter(Boolean);
  const { available: chainAvailable, result: onchainMap } =
    await fetchOnchainHashes(txHashes, deployment);

  let expectedPrev = "0".repeat(64);
  const items = records.map((rec, index) => {
    const log = rec.blockchain_log;
    if (!log || !log.hash) {
      return { index, status: "BUKAN_DATA_GATEWAY", detail: "Tidak ada blockchain_log" };
    }

    const recomputed = recomputeHash(rec);
    const localOk = recomputed === log.hash;
    const linkOk = log.previous_hash === expectedPrev;
    expectedPrev = log.hash;

    let onchain = "BELUM_ONCHAIN";
    let onchainHash = null;
    if (log.onchain && log.onchain.tx_hash) {
      if (!chainAvailable) onchain = "NODE_MATI";
      else {
        const found = onchainMap.get(log.onchain.tx_hash);
        if (!found) onchain = "SESI_LAMA";
        else {
          onchainHash = found.dataHash;
          onchain = onchainHash === log.hash && onchainHash === recomputed ? "COCOK" : "BEDA";
        }
      }
    }

    let status, detail;
    if (!localOk) {
      status = "DIUBAH";
      detail = "Isi record tidak cocok dengan hash-nya — data sudah diubah";
    } else if (onchain === "BEDA") {
      status = "DIUBAH";
      detail = "Hash di file berbeda dengan yang tercatat di blockchain";
    } else if (!linkOk) {
      status = "RANTAI_PUTUS";
      detail = "previous_hash tidak sama dengan hash record sebelumnya";
    } else if (onchain === "COCOK") {
      status = "ASLI";
      detail = "Hash cocok dengan data dan dengan blockchain";
    } else if (onchain === "BELUM_ONCHAIN") {
      status = "VALID_LOKAL";
      detail = "Hash cocok, tapi record ini dibuat sebelum dicatat ke blockchain";
    } else {
      status = "TIDAK_BISA_DICEK";
      detail =
        onchain === "NODE_MATI"
          ? "Hash cocok; node blockchain sedang mati"
          : "Hash cocok; transaksinya ada di sesi node lama (node sudah di-restart)";
    }

    return { index, status, detail, hash: log.hash, recomputed, onchainHash };
  });

  const counts = {};
  for (const it of items) counts[it.status] = (counts[it.status] || 0) + 1;

  return {
    checkedAt: new Date().toISOString(),
    total: records.length,
    chainAvailable,
    counts,
    items,
  };
}

// ---------- HTTP ----------
function sendJson(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/" || url.pathname === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(fs.readFileSync(HTML_FILE));
    }

    if (url.pathname === "/api/data") {
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 60, 1), MAX_LIMIT);
      const records = readResults();
      const sliceStart = Math.max(records.length - limit, 0);
      return sendJson(res, 200, {
        total: records.length,
        offset: sliceStart,
        records: records.slice(sliceStart),
        chain: await chainStatus(),
        serverTime: new Date().toISOString(),
      });
    }

    if (url.pathname === "/api/verify") {
      return sendJson(res, 200, await verifyAll());
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    console.error("❌", err);
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`📊 Dashboard jalan di http://localhost:${PORT}`);
});
