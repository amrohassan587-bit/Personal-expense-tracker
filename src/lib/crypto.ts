/**
 * Password-protected backups. The backup file is AES-GCM encrypted with a key
 * derived from the passphrase (PBKDF2-SHA256), so an exported ledger can travel
 * through email or cloud storage without exposing anyone's finances.
 */
const ITERATIONS = 210_000;
const PREFIX = "ledger-encrypted-v1";

export interface EncryptedBackup {
  app: "ledger";
  v: 1;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

export const encryptionSupported = (): boolean =>
  typeof crypto !== "undefined" && !!crypto.subtle && typeof crypto.getRandomValues === "function";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// TS 5.7 narrows Uint8Array to its ArrayBuffer generic; WebCrypto wants BufferSource.
const bytes = (value: Uint8Array): BufferSource => value as unknown as BufferSource;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: bytes(salt), iterations: ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptJSON(value: unknown, password: string): Promise<string> {
  if (!encryptionSupported()) throw new Error("Encryption is not available in this browser");
  if (password.length < 6) throw new Error("Use a passphrase of at least 6 characters");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: bytes(iv) },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  const payload: EncryptedBackup = {
    app: "ledger",
    v: 1,
    kdf: "PBKDF2-SHA256",
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(cipher)),
  };
  return `${PREFIX}\n${JSON.stringify(payload, null, 2)}`;
}

export function isEncryptedBackup(text: string): boolean {
  return text.trimStart().startsWith(PREFIX);
}

export async function decryptJSON(text: string, password: string): Promise<unknown> {
  if (!encryptionSupported()) throw new Error("Encryption is not available in this browser");
  const body = text.trimStart().slice(PREFIX.length).trim();
  const payload = JSON.parse(body) as EncryptedBackup;
  if (payload.app !== "ledger" || payload.v !== 1) throw new Error("Unknown backup format");
  const key = await deriveKey(password, fromBase64(payload.salt));
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(fromBase64(payload.iv)) },
    key,
    bytes(fromBase64(payload.data)),
  );
  return JSON.parse(decoder.decode(plain));
}
