/**
 * Turns a request's IP address into a salted hash. The hash is the only form of the address that is
 * ever stored or used in a query. The raw address is never stored or logged.
 */

const MAX_IP_LENGTH = 100;
const HASH_HEX_LENGTH = 32;

/**
 * Finds the caller's IP address. On Vercel `x-real-ip` and `x-forwarded-for` are set by the platform and
 * replace any value the caller sent. Callers with no address share the bucket "unknown", which is the safe side.
 *
 * @param headers Request headers.
 */
export function clientIp(headers: Headers): string {
  const real = headers.get('x-real-ip')?.trim();
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = real || forwarded;
  return ip ? ip.slice(0, MAX_IP_LENGTH) : 'unknown';
}

/**
 * Hashes an address with HMAC-SHA-256, keyed by the secret salt.
 *
 * @param ip From `clientIp`.
 * @param salt `IP_HASH_SALT`. Changing it resets every client's limits.
 * @returns 32 lowercase hex characters (128 bits).
 */
export async function clientHash(ip: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));
  const hex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, HASH_HEX_LENGTH);
}
