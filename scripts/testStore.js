// Uji cepat: simpan 1 record dummy ke contract, lalu baca kembali & verifikasi.
// Jalankan: npx hardhat run scripts/testStore.js --network localhost
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const deployment = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "deployment.json"), "utf8")
  );

  const farmData = await hre.ethers.getContractAt(
    "FarmData",
    deployment.address
  );

  const dummyHash = "a".repeat(64);
  const tx = await farmData.storeData(
    "ESP32_NODE_01",
    dummyHash,
    "0".repeat(64),
    "IRRIGATE"
  );
  await tx.wait();

  const count = await farmData.getCount();
  console.log("Jumlah record on-chain:", count.toString());

  const last = await farmData.getRecord(count - 1n);
  console.log("Record terakhir:", last);

  const ok = await farmData.verifyHash(count - 1n, dummyHash);
  console.log("Verifikasi hash cocok?", ok);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
