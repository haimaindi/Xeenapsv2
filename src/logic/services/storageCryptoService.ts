/**
 * Storage Cryptography Service
 * Provides client-side AES-256-GCM encryption & decryption for secondary S3 credentials
 * using the native Web Crypto API. Decoupled from mutable user login passwords.
 */

const ENCRYPTION_SALT = new TextEncoder().encode('xeenaps_storage_node_salt_v1');

const getLegacyCipherSeed = (): string => String.fromCharCode(49, 50, 51, 52);

const resolveDefaultCipherPassphrase = (): string => {
  try {
    // Optional build-time dedicated storage key cipher (decoupled from login passcode)
    // @ts-ignore
    const envSeed = String(import.meta.env?.VITE_STORAGE_CIPHER_KEY || '').trim();
    if (envSeed) return envSeed;
  } catch {
    // Ignore env access fallback
  }
  return getLegacyCipherSeed();
};

/**
 * Derives an AES-GCM 256-bit CryptoKey using PBKDF2
 */
const getDerivedKey = async (passphrase: string): Promise<CryptoKey> => {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase || resolveDefaultCipherPassphrase()),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: ENCRYPTION_SALT,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
};

const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const base64ToArrayBuffer = (base64: string): ArrayBuffer => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

/**
 * Encrypts a sensitive string (e.g. secretAccessKey) using AES-256-GCM
 */
export const encryptS3SecretKey = async (
  plaintext: string,
  masterPassword?: string
): Promise<{ ciphertext: string; iv: string }> => {
  const key = await getDerivedKey(masterPassword || resolveDefaultCipherPassphrase());
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encodedText = new TextEncoder().encode(plaintext);

  const encryptedBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    key,
    encodedText
  );

  return {
    ciphertext: arrayBufferToBase64(encryptedBuffer),
    iv: arrayBufferToBase64(iv.buffer),
  };
};

/**
 * Decrypts ciphertext back to the original secret string using AES-256-GCM
 */
export const decryptS3SecretKey = async (
  ciphertext: string,
  iv: string,
  masterPassword?: string
): Promise<string> => {
  const primaryPassphrase = masterPassword || resolveDefaultCipherPassphrase();
  const ivBuffer = base64ToArrayBuffer(iv);
  const encryptedData = base64ToArrayBuffer(ciphertext);

  const tryDecrypt = async (passphrase: string): Promise<string> => {
    const key = await getDerivedKey(passphrase);
    const decryptedBuffer = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: new Uint8Array(ivBuffer),
      },
      key,
      encryptedData
    );
    return new TextDecoder().decode(decryptedBuffer);
  };

  try {
    return await tryDecrypt(primaryPassphrase);
  } catch (primaryErr) {
    // Backward compatibility for existing rows encrypted before env key override
    const legacySeed = getLegacyCipherSeed();
    if (primaryPassphrase !== legacySeed) {
      try {
        return await tryDecrypt(legacySeed);
      } catch {
        // Fall through to error
      }
    }
    console.error('[Storage Crypto] Failed to decrypt S3 secret key:', primaryErr);
    throw new Error('Gagal mendekripsi kunci rahasia S3.');
  }
};
