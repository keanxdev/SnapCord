import crypto from "node:crypto";

// Unambiguous Crockford-style uppercase alphabet (excludes 0/O, 1/I/L)
const PAIRING_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

// ASN.1 SPKI prefix for raw 32-byte Ed25519 public keys (RFC 8410)
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function generatePairingCode(): string {
  const bytes = crypto.randomBytes(8);
  let raw = "";
  for (let i = 0; i < 8; i++) {
    raw += PAIRING_ALPHABET[bytes[i]! % PAIRING_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export function normalizePairingCode(input: string): string {
  return input.replace(/[\s-]+/g, "").toUpperCase();
}

export function generateDeviceToken(): string {
  return `sc_dev_${crypto.randomBytes(32).toString("base64url")}`;
}

export function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret, "utf8").digest("hex");
}

/**
 * Verifies a Discord HTTP Interaction Ed25519 signature against the raw request body.
 * Returns false on any malformed key, signature, timestamp, or verification mismatch.
 */
export function verifyDiscordSignature(
  rawBody: string,
  signatureHex: string | null,
  timestamp: string | null,
  publicKeyHex: string,
): boolean {
  if (!signatureHex || !timestamp || !publicKeyHex) {
    return false;
  }

  if (!/^[0-9a-fA-F]{128}$/.test(signatureHex) || !/^[0-9a-fA-F]{64}$/.test(publicKeyHex)) {
    return false;
  }

  try {
    const rawKey = Buffer.from(publicKeyHex, "hex");
    const derKey = Buffer.concat([ED25519_SPKI_PREFIX, rawKey]);
    const publicKey = crypto.createPublicKey({ key: derKey, format: "der", type: "spki" });
    const message = Buffer.from(timestamp + rawBody, "utf8");
    const signature = Buffer.from(signatureHex, "hex");
    return crypto.verify(null, message, publicKey, signature);
  } catch {
    return false;
  }
}
