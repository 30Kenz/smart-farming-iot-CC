// scripts/deploy.js — Deploy FarmData + OTOMATIS menulis:
//   deployment.json            (dipakai dashboard.js dan chain.js)
//   config/contractInfo.json   (struktur sesi 21-22)
// Jadi alamat kontrak tidak perlu di-copy-paste lagi setiap node di-restart.
//
// Opsional: file ini menggantikan scripts/deploy.js lama. Kalau kontrakmu punya
// argumen constructor, sesuaikan baris Factory.deploy().
const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const CONTRACT_NAME = "FarmData";

async function main() {
  const Factory = await ethers.getContractFactory(CONTRACT_NAME);
  const contract = await Factory.deploy();
  await contract.waitForDeployment();                 // ethers v6
  const address = await contract.getAddress();        // ethers v6
  const abi = JSON.parse(contract.interface.formatJson());

  console.log(`✅ ${CONTRACT_NAME} deployed to:`, address);

  const root = path.join(__dirname, "..");

  fs.writeFileSync(
    path.join(root, "deployment.json"),
    JSON.stringify({ address, abi, network: "localhost", deployedAt: new Date().toISOString() }, null, 2)
  );
  console.log("📝 Updated deployment.json");

  const cfgPath = path.join(root, "config", "contractInfo.json");
  let cfg = { networkUrl: "http://127.0.0.1:8545", chainId: 31337, abiPath: "deployment.json" };
  try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(cfgPath, "utf8")) }; } catch (_) {}
  cfg.address = address;
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  console.log("📝 Updated config/contractInfo.json");
}

main().catch((error) => {
  console.error("❌ Deploy failed:", error);
  process.exitCode = 1;
});
