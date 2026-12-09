// tools/checkCode.js — Cek bytecode kontrak ada di alamat yang tertulis di config
// Run:  node tools/checkCode.js
const { getFarmContract } = require("../src/contractClient");

async function main() {
  const { provider, address } = getFarmContract();
  const code = await provider.getCode(address);

  console.log("Contract:", address);
  console.log("Code length:", code.length);
  console.log(code === "0x" ? "❌ No contract at this address" : "✅ Contract bytecode exists");
}

main().catch((e) => {
  console.error("❌ Error:", e.message || e);
  process.exit(1);
});
