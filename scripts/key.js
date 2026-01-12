const crypto = require("crypto");


/**
 * RUN MANUALLY ONLY
 * node scripts/key.js
 */

// encryption key generation
const key = crypto.randomBytes(32);
const base64Key = key.toString("base64");
console.log("PASSWORD_ENCRYPTION_KEY=" + base64Key);