// Deploy FarmData.sol ke jaringan (localhost) lalu simpan alamat + ABI
// ke deployment.json supaya gateway.js bisa membacanya otomatis.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const FarmData = await hre.ethers.getContractFactory("FarmData");
  const farmData = await FarmData.deploy();
  await farmData.waitForDeployment();

  const address = await farmData.getAddress();

  // Ambil ABI dari artifact hasil compile
  const artifact = await hre.artifacts.readArtifact("FarmData");

  const deployment = {
    address,
    network: hre.network.name,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  const outFile = path.join(__dirname, "..", "deployment.json");
  fs.writeFileSync(outFile, JSON.stringify(deployment, null, 2));

  console.log("✅ FarmData deployed to:", address);
  console.log("📝 Info deploy disimpan ke:", outFile);
  console.log("➡️  Sekarang jalankan: node gateway.js");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
