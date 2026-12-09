// tools/verifyCountAndLast.js — Cek jumlah record + record terakhir di blockchain
// Run:  node tools/verifyCountAndLast.js
const { getFarmContract } = require("../src/contractClient");

async function main() {
  const { contract, provider, address } = getFarmContract();

  const net = await provider.getNetwork();
  console.log("🌐 chainId:", net.chainId.toString());
  console.log("✅ Contract:", address);

  const code = await provider.getCode(address);
  console.log("📦 Code length:", code.length);

  const block = await provider.getBlockNumber();
  console.log("🧱 Block:", block);

  const count = Number(await contract.getCount());
  console.log("📊 getCount():", count);

  if (count === 0) {
    console.log("ℹ️ No records yet.");
    return;
  }

  const last = count - 1;
  const rec = await contract.getRecord(last);
  console.log(`📦 getRecord(${last}):`, Array.from(rec, (v) => v.toString()));
}

main().catch((e) => {
  console.error("❌ Error:", e.message || e);
  process.exit(1);
});
