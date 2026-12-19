import { AdShieldMode, CustomList, TvCastQueueItem, WatchProgressEntry } from '../../server';
import type { SubtitleAppearance } from './i18n';

export interface SyncedSportsSource {
  id: string;
  name: string;
  url: string;
  backupUrls?: string[];
  category: string;
  status?: 'unknown' | 'online' | 'degraded' | 'offline';
  latencyMs?: number;
  blocksIframe?: boolean;
  lastCheckedAt?: string;
}

export interface SyncedDeviceInfo {
  id: string;
  name: string;
  platform: 'Fire Stick TV' | 'Android' | 'Web Desktop';
  lastSyncAt: string;
}

export interface EncryptedVaultPayload {
  displayName: string;
  activeDomain: string;
  autoSwitchDomain: boolean;
  adShieldLevel: AdShieldMode;
  watchProgress: Record<string, WatchProgressEntry>;
  watchedEpisodes?: Record<string, string[]>;
  tvCastQueue?: TvCastQueueItem | null;
  customLists: CustomList[];
  customMediaCache?: Record<string, unknown>;
  devices: SyncedDeviceInfo[];
  sportsSources: SyncedSportsSource[];
  animeExternalDomain: string;
  uiLanguage?: 'es' | 'en' | 'pt';
  subtitleLanguage?: string;
  subtitleDsLang?: string;
  subtitleFontSize?: 'normal' | 'large' | 'tv';
  subtitleStyle?: SubtitleAppearance;
  updatedAt: string;
}

export interface EncryptedEnvelope {
  salt: string;
  iv: string;
  ciphertext: string;
}

const PBKDF2_ITERATIONS = 150_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(secret: string, saltBytes: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Derives a domain-separated write-authorization proof from (vaultId, secret).
 * The server only sees this hash (and scrypt-hashes it again at rest), so the server
 * NEVER sees the raw PIN/passphrase and CANNOT derive the AES-256-GCM encryption key.
 */
export async function deriveVaultAuthProof(vaultId: string, secret: string): Promise<string> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const authSalt = encoder.encode(`cinestream-e2ee-auth-v1:${vaultId.toLowerCase()}`);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: authSalt as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    256
  );

  return bytesToBase64(new Uint8Array(bits));
}

/**
 * Encrypts the complete user vault payload locally in the browser with AES-256-GCM.
 * Generates a fresh random 16-byte salt and 12-byte IV on every save.
 */
export async function encryptVaultPayload(
  payload: EncryptedVaultPayload,
  secret: string
): Promise<EncryptedEnvelope> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(secret, saltBytes);

  const plaintextBytes = encoder.encode(JSON.stringify(payload));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes as unknown as BufferSource },
    aesKey,
    plaintextBytes
  );

  return {
    salt: bytesToBase64(saltBytes),
    iv: bytesToBase64(ivBytes),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer))
  };
}

/**
 * Decrypts an AES-256-GCM envelope locally in the browser.
 * Throws if the secret/PIN is wrong or the ciphertext was modified.
 */
export async function decryptVaultPayload(
  envelope: EncryptedEnvelope,
  secret: string
): Promise<EncryptedVaultPayload> {
  const saltBytes = base64ToBytes(envelope.salt);
  const ivBytes = base64ToBytes(envelope.iv);
  const cipherBytes = base64ToBytes(envelope.ciphertext);

  const aesKey = await deriveAesKey(secret, saltBytes);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes as unknown as BufferSource },
    aesKey,
    cipherBytes as unknown as BufferSource
  );

  return JSON.parse(decoder.decode(plainBuffer)) as EncryptedVaultPayload;
}
