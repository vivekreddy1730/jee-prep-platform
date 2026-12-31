/** Prints a password hash for .env.local:  npm run hash-password -- "new-password" */
import { randomBytes, scryptSync } from "node:crypto";

const pw = process.argv[2];
if (!pw) {
  console.error('Usage: npm run hash-password -- "your-password"');
  process.exit(1);
}
const salt = randomBytes(16);
console.log(`scrypt:${salt.toString("base64")}:${scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 }).toString("base64")}`);
