const { verifyToken } = require("../utils/jwt");
const crypto = require("crypto");


const IV_LENGTH = 12; // AES-GCM standard
const ALGORITHM = "aes-256-gcm";

// encryption key generation
const key = crypto.randomBytes(32);
const base64Key = key.toString("base64");
console.log("PASSWORD_ENCRYPTION_KEY=" + base64Key);

exports.auth = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer "))
    return res.status(401).json({ message: "Token missing" });

  const token = authHeader.split(" ")[1];

  try {
    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

exports.decrypt = (encryptedPassword) => {
  try {
    if (!encryptedPassword) return null;

    const key = Buffer.from(process.env.PASSWORD_ENCRYPTION_KEY, "base64");
    const data = Buffer.from(encryptedPassword, "base64");

    const iv = data.slice(0, IV_LENGTH);
    const authTag = data.slice(IV_LENGTH, IV_LENGTH + 16);
    const encrypted = data.slice(IV_LENGTH + 16);

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    return decrypted.toString("utf8");
  } catch (err) {
    console.error("Password decryption failed:", err.message);
    return null;
  }
};
