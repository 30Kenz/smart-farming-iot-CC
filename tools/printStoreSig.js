// tools/printStoreSig.js — Cetak signature storeData (memastikan jumlah argumen)
// Run:  node tools/printStoreSig.js
// Expected: storeData(string,string,string,string)   ← FarmData memakai 4 argumen
const { getFarmContract } = require("../src/contractClient");

const { contract } = getFarmContract();
const fn = contract.interface.getFunction("storeData");

console.log("storeData signature:");
console.log(fn.format());
