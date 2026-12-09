// tools/verifyOnChain.js — Audit results.json terhadap blockchain (tambahan, khusus Smart Farming)
//  1) Hash tiap record dihitung ulang (SHA-256) — sama seperti createBlockchainLog() di gateway.js
//  2) Rantai previous_hash masih bersambung
//  3) Hash tercatat di blockchain? (dibaca dari event DataStored)
//
// Run:  node tools/verifyOnChain.js          (ringkasan + record bermasalah)
//       node tools/verifyOnChain.js --all    (semua record)
//
// Catatan: "VALID_LOKAL" artinya hash cocok tapi belum ada di blockchain yang sedang aktif
// (data dibuat saat node mati, atau sebelum Hardhat node di-restart).
const crypto = require("crypto");
const fs = require("fs");
const { getFarmContract } = require("../src/contractClient");

async function main() {
  const showAll = process.argv.includes("--all");
  const results = JSON.parse(fs.readFileSync("results.json", "utf8"));

  const onchain = new Set();
  let chainAvailable = true;
  try {
    const { contract } = getFarmContract();
    const events = await contract.queryFilter(contract.filters.DataStored(), 0, "latest");
    for (const e of events) onchain.add(e.args.dataHash);
  } catch (e) {
    chainAvailable = false;
    console.log("⚠️ Blockchain tidak bisa dibaca (" + (e.message || e) + "). Hanya cek hash lokal.\n");
  }

  const counts = {};
  let expectedPrev = "0".repeat(64);

  results.forEach((rec, i) => {
    const log = rec.blockchain_log;
    let status;
    if (!log || !log.hash) {
      status = "BUKAN_DATA_GATEWAY";
    } else {
      const { blockchain_log, ...rest } = rec;
      const recomputed = crypto.createHash("sha256")
        .update(log.previous_hash + JSON.stringify(rest))
        .digest("hex");

      const hashOk = recomputed === log.hash;
      const linkOk = log.previous_hash === expectedPrev;
      expectedPrev = log.hash;

      if (!hashOk) status = "DIUBAH";
      else if (!linkOk) status = "RANTAI_PUTUS";
      else if (chainAvailable && onchain.has(log.hash)) status = "ASLI";
      else status = "VALID_LOKAL";
    }

    counts[status] = (counts[status] || 0) + 1;
    const bad = status === "DIUBAH" || status === "RANTAI_PUTUS";
    if (showAll || bad) console.log(`#${i + 1} ${status}`);
  });

  console.log("\nRingkasan:", counts);
  console.log("Total record:", results.length, "| hash di blockchain:", onchain.size);

  if (counts.DIUBAH || counts.RANTAI_PUTUS) console.log("❌ Ada data yang diubah / rantai putus!");
  else console.log("✅ Semua hash cocok dengan datanya, rantai utuh.");
}

main().catch((e) => {
  console.error("❌ verify failed:", e.message || e);
  process.exit(1);
});
