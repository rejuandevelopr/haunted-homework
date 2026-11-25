import { describe, expect, it } from 'vitest';
import { clientHash, clientIp } from './clientKey';

describe('clientIp', () => {
  it('prefers x-real-ip, then the first x-forwarded-for value, then "unknown"', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '1.1.1.1' }))).toBe('203.0.113.7');
    expect(clientIp(new Headers({ 'x-forwarded-for': ' 198.51.100.4 , 10.0.0.1' }))).toBe('198.51.100.4');
    expect(clientIp(new Headers())).toBe('unknown');
  });

  it('caps the length of a made up header', () => {
    expect(clientIp(new Headers({ 'x-real-ip': 'a'.repeat(500) })).length).toBe(100);
  });
});

describe('clientHash', () => {
  it('is stable, 32 hex characters, and does not contain the address', async () => {
    const a = await clientHash('203.0.113.7', 'salt-one');
    expect(a).toBe(await clientHash('203.0.113.7', 'salt-one'));
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toContain('203');
  });

  it('changes with the address and with the salt', async () => {
    const base = await clientHash('203.0.113.7', 'salt-one');
    expect(await clientHash('203.0.113.8', 'salt-one')).not.toBe(base);
    expect(await clientHash('203.0.113.7', 'salt-two')).not.toBe(base);
  });
});
