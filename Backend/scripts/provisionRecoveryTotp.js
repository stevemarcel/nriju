import { randomBytes } from "node:crypto";
const staffId = process.argv[2];
if (!/^[a-f0-9]{24}$/i.test(staffId || "")) {
  console.error("Usage: node Backend/scripts/provisionRecoveryTotp.js <staff MongoDB _id>");
  process.exit(1);
}
const secret = randomBytes(20);
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
let accumulator = 0,
  bits = 0,
  base32 = "";
for (const byte of secret) {
  accumulator = (accumulator << 8) | byte;
  bits += 8;
  while (bits >= 5) {
    bits -= 5;
    base32 += alphabet[(accumulator >>> bits) & 31];
  }
}
if (bits) base32 += alphabet[(accumulator << (5 - bits)) & 31];
console.log("PRIVATE - provision only for this staff member. Do not share or commit the output.");
console.log(
  `Staff ID: ${staffId}\nManual authenticator key (Base32): ${base32}\nType: time-based / SHA1 / 6 digits / 30 seconds`,
);
console.log(
  `Environment map entry: ${JSON.stringify({ [staffId.toLowerCase()]: secret.toString("hex") })}`,
);
