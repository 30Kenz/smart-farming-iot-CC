
// dashboard.js
// Server dashboard Smart Irrigation + Blockchain.
//
// Jalankan:
// npm run dashboard
//
// Buka:
// http://localhost:3000
//
// API:
// GET /              -> Dashboard
// GET /api/data      -> Data sensor + status blockchain
// GET /api/verify    -> Verifikasi hash lokal dan blockchain

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// ==================================================
// CONFIGURATION
// ==================================================

const PORT = Number(process.env.PORT) || 3000;

const RESULT_FILE = path.join(__dirname, "results.json");
const DEPLOYMENT_FILE = path.join(__dirname, "deployment.json");
const HTML_FILE = path.join(__dirname, "dashboard", "index.html");

const RPC_URL = "http://127.0.0.1:8545";
const HARDHAT_CHAIN_ID = 31337;

const MAX_LIMIT = 2000;
const DEFAULT_LIMIT = 60;

// ==================================================
// READ RESULTS.JSON
// ==================================================

let lastGood = [];

function readResults() {
    try {
        if (!fs.existsSync(RESULT_FILE)) {
            return lastGood;
        }

        const rawData = fs.readFileSync(RESULT_FILE, "utf8");
        const data = JSON.parse(rawData);

        if (Array.isArray(data)) {
            lastGood = data;
        }
    } catch (err) {
        console.warn(
            "Warning: Gagal membaca results.json:",
            err.message
        );
    }

    return lastGood;
}

// ==================================================
// BLOCKCHAIN CONFIGURATION
// ==================================================

let ethers = null;

try {
    ({ ethers } = require("ethers"));
} catch (err) {
    console.warn(
        "Warning: Paket ethers tidak tersedia. Blockchain dinonaktifkan."
    );
}

let provider = null;

function getProvider() {
    if (!ethers) return null;

    if (!provider) {
        provider = new ethers.JsonRpcProvider(
            RPC_URL,
            undefined,
            {
                staticNetwork: ethers.Network.from(
                    HARDHAT_CHAIN_ID
                )
            }
        );
    }

    return provider;
}

// ==================================================
// READ DEPLOYMENT
// ==================================================

function readDeployment() {
    try {
        if (!fs.existsSync(DEPLOYMENT_FILE)) {
            return null;
        }

        const deployment = JSON.parse(
            fs.readFileSync(DEPLOYMENT_FILE, "utf8")
        );

        if (
            !deployment.address ||
            !Array.isArray(deployment.abi)
        ) {
            return null;
        }

        return deployment;

    } catch (err) {
        console.warn(
            "Warning: Gagal membaca deployment.json:",
            err.message
        );

        return null;
    }
}

// ==================================================
// BLOCKCHAIN STATUS
// ==================================================

async function chainStatus() {
    const deployment = readDeployment();
    const p = getProvider();

    const status = {
        connected: false,
        address: deployment ? deployment.address : null,
        onchainCount: null,
        blockNumber: null,
        error: null
    };

    if (!p) {
        status.error = "Paket ethers tidak terpasang";
        return status;
    }

    if (!deployment) {
        status.error =
            "deployment.json belum tersedia. Jalankan npm run deploy";

        return status;
    }

    try {
        const network = await p.getNetwork();

        if (Number(network.chainId) !== HARDHAT_CHAIN_ID) {
            status.error = "Chain ID tidak sesuai dengan Hardhat";
            return status;
        }

        status.blockNumber = await p.getBlockNumber();

        const code = await p.getCode(deployment.address);

        if (code === "0x") {
            status.error = "Smart contract tidak ditemukan";
            return status;
        }

        const contract = new ethers.Contract(
            deployment.address,
            deployment.abi,
            p
        );

        status.onchainCount = Number(
            await contract.getCount()
        );

        status.connected = true;

    } catch (err) {
        status.error =
            "Node blockchain tidak aktif atau kontrak tidak dapat diakses";
    }

    return status;
}

// ==================================================
// HASH VERIFICATION
// ==================================================

// Rumus hash harus sama dengan gateway.js:
//
// sha256(
//   previous_hash + JSON.stringify(record tanpa blockchain_log)
// )

function recomputeHash(rec) {
    if (!rec || typeof rec !== "object") {
        return null;
    }

    const { blockchain_log, ...rest } = rec;

    if (
        !blockchain_log ||
        typeof blockchain_log.previous_hash !== "string"
    ) {
        return null;
    }

    return crypto
        .createHash("sha256")
        .update(
            blockchain_log.previous_hash + JSON.stringify(rest)
        )
        .digest("hex");
}

// ==================================================
// BLOCKCHAIN RECEIPT CACHE
// ==================================================

let receiptCache = new Map();
let cacheKey = null;

// ==================================================
// FETCH ON-CHAIN HASHES
// ==================================================

async function fetchOnchainHashes(txHashes, deployment) {
    const p = getProvider();

    const result = new Map();

    if (!p || !deployment) {
        return {
            available: false,
            result
        };
    }

    let genesis;

    try {
        const block = await p.getBlock(0);

        if (!block || !block.hash) {
            return {
                available: false,
                result
            };
        }

        genesis = block.hash;

    } catch (err) {
        return {
            available: false,
            result
        };
    }

    // Reset cache jika Hardhat node di-restart
    // atau kontrak di-deploy ulang.

    const key =
        genesis + ":" + deployment.address.toLowerCase();

    if (key !== cacheKey) {
        receiptCache = new Map();
        cacheKey = key;
    }

    const iface = new ethers.Interface(deployment.abi);

    const contractAddr = deployment.address.toLowerCase();

    // Ambil transaksi yang belum tersimpan dalam cache.

    const todo = [
        ...new Set(txHashes)
    ].filter(hash => !receiptCache.has(hash));

    const BATCH_SIZE = 25;

    for (
        let i = 0;
        i < todo.length;
        i += BATCH_SIZE
    ) {
        const chunk = todo.slice(i, i + BATCH_SIZE);

        const receipts = await Promise.all(
            chunk.map(hash =>
                p.getTransactionReceipt(hash).catch(() => null)
            )
        );

        receipts.forEach((receipt, index) => {
            let entry = null;

            if (
                receipt &&
                receipt.to &&
                receipt.to.toLowerCase() === contractAddr
            ) {
                for (const log of receipt.logs) {
                    if (
                        log.address.toLowerCase() !== contractAddr
                    ) {
                        continue;
                    }

                    try {
                        const parsed = iface.parseLog({
                            topics: log.topics,
                            data: log.data
                        });

                        if (
                            parsed &&
                            parsed.name === "DataStored"
                        ) {
                            entry = {
                                dataHash: parsed.args.dataHash,
                                block: receipt.blockNumber
                            };

                            break;
                        }

                    } catch (err) {
                        // Abaikan log yang tidak sesuai ABI.
                        continue;
                    }
                }
            }

            receiptCache.set(chunk[index], entry);
        });
    }

    for (const hash of txHashes) {
        result.set(
            hash,
            receiptCache.get(hash) ?? null
        );
    }

    return {
        available: true,
        result
    };
}

// ==================================================
// VERIFY ALL RECORDS
// ==================================================

async function verifyAll() {
    const records = readResults();
    const deployment = readDeployment();

    // Kumpulkan transaction hash.

    const txHashes = records
        .map(record =>
            record.blockchain_log &&
            record.blockchain_log.onchain &&
            record.blockchain_log.onchain.tx_hash
        )
        .filter(hash => typeof hash === "string" && hash.length > 0);

    // Periksa blockchain.

    const {
        available: chainAvailable,
        result: onchainMap
    } = await fetchOnchainHashes(txHashes, deployment);

    let expectedPrev = "0".repeat(64);

    const items = records.map((rec, index) => {

        const log = rec && rec.blockchain_log;

        // Record tanpa blockchain log.

        if (!log || !log.hash) {
            return {
                index,
                status: "BUKAN_DATA_GATEWAY",
                detail: "Tidak ada blockchain_log"
            };
        }

        // Hitung ulang hash lokal.

        const recomputed = recomputeHash(rec);

        const localOk =
            recomputed !== null &&
            recomputed === log.hash;

        // Periksa hubungan hash antar-record.

        const linkOk =
            log.previous_hash === expectedPrev;

        expectedPrev = log.hash;

        // Periksa blockchain.

        let onchain = "BELUM_ONCHAIN";
        let onchainHash = null;

        if (
            log.onchain &&
            log.onchain.tx_hash
        ) {
            if (!chainAvailable) {
                onchain = "NODE_MATI";

            } else {
                const found = onchainMap.get(
                    log.onchain.tx_hash
                );

                if (!found) {
                    onchain = "SESI_LAMA";

                } else {
                    onchainHash = found.dataHash;

                    onchain =
                        onchainHash === log.hash &&
                        onchainHash === recomputed
                            ? "COCOK"
                            : "BEDA";
                }
            }
        }

        // Tentukan hasil verifikasi.

        let status;
        let detail;

        if (!localOk) {
            status = "DIUBAH";

            detail =
                "Isi record tidak cocok dengan hash-nya. Data mungkin telah diubah.";

        } else if (onchain === "BEDA") {
            status = "DIUBAH";

            detail =
                "Hash pada file berbeda dengan hash blockchain.";

        } else if (!linkOk) {
            status = "RANTAI_PUTUS";

            detail =
                "previous_hash tidak cocok dengan hash record sebelumnya.";

        } else if (onchain === "COCOK") {
            status = "ASLI";

            detail =
                "Hash cocok dengan data dan blockchain.";

        } else if (onchain === "BELUM_ONCHAIN") {
            status = "VALID_LOKAL";

            detail =
                "Hash valid secara lokal, tetapi belum tercatat di blockchain.";

        } else {
            status = "TIDAK_BISA_DICEK";

            detail =
                onchain === "NODE_MATI"
                    ? "Hash cocok, tetapi node blockchain sedang mati."
                    : "Transaksi tidak ditemukan pada sesi blockchain saat ini.";
        }

        return {
            index,
            status,
            detail,
            hash: log.hash,
            recomputed,
            onchainHash
        };
    });

    // Hitung jumlah setiap status.

    const counts = {};

    for (const item of items) {
        counts[item.status] =
            (counts[item.status] || 0) + 1;
    }

    return {
        checkedAt: new Date().toISOString(),
        total: records.length,
        chainAvailable,
        counts,
        items
    };
}

// ==================================================
// HTTP RESPONSE HELPERS
// ==================================================

function sendJson(res, code, body) {
    if (res.destroyed) return;

    res.writeHead(code, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
    });

    res.end(JSON.stringify(body));
}

// ==================================================
// HTTP SERVER
// ==================================================

const server = http.createServer(async (req, res) => {

    try {
        // Hanya izinkan GET.

        if (req.method !== "GET") {
            return sendJson(res, 405, {
                error: "Method not allowed"
            });
        }

        const url = new URL(
            req.url,
            `http://localhost:${PORT}`
        );

        // ------------------------------------------
        // DASHBOARD PAGE
        // ------------------------------------------

        if (
            url.pathname === "/" ||
            url.pathname === "/index.html"
        ) {
            if (!fs.existsSync(HTML_FILE)) {
                return sendJson(res, 404, {
                    error: "Dashboard HTML tidak ditemukan"
                });
            }

            res.writeHead(200, {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff"
            });

            return res.end(
                fs.readFileSync(HTML_FILE)
            );
        }

        // ------------------------------------------
        // API DATA
        // ------------------------------------------

        if (url.pathname === "/api/data") {

            const requestedLimit = Number(
                url.searchParams.get("limit")
            );

            const limit = Math.min(
                Math.max(
                    Number.isFinite(requestedLimit) &&
                    requestedLimit > 0
                        ? Math.floor(requestedLimit)
                        : DEFAULT_LIMIT,
                    1
                ),
                MAX_LIMIT
            );

            const records = readResults();

            const sliceStart = Math.max(
                records.length - limit,
                0
            );

            const selectedRecords = records.slice(
                sliceStart
            );

            return sendJson(res, 200, {
                total: records.length,
                offset: sliceStart,
                records: selectedRecords,
                chain: await chainStatus(),
                serverTime: new Date().toISOString()
            });
        }

        // ------------------------------------------
        // API VERIFY
        // ------------------------------------------

        if (url.pathname === "/api/verify") {

            const verification = await verifyAll();

            return sendJson(
                res,
                200,
                verification
            );
        }

        // ------------------------------------------
        // 404 NOT FOUND
        // ------------------------------------------

        return sendJson(res, 404, {
            error: "Endpoint tidak ditemukan"
        });

    } catch (err) {

        console.error(
            "Dashboard server error:",
            err
        );

        return sendJson(res, 500, {
            error: "Internal server error"
        });
    }
});

// ==================================================
// START SERVER
// ==================================================

server.listen(PORT, () => {
    console.log("------------------------------------");
    console.log(" Smart Irrigation Dashboard");
    console.log("------------------------------------");

    console.log(
        `Dashboard : http://localhost:${PORT}`
    );

    console.log(
        `Blockchain: ${RPC_URL}`
    );

    console.log("------------------------------------");
});

// ==================================================
// GRACEFUL SHUTDOWN
// ==================================================

function shutdown() {
    console.log("\nShutting down dashboard server...");

    server.close(() => {
        if (provider) {
            provider.destroy();
        }

        console.log("Dashboard server stopped.");

        process.exit(0);
    });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
