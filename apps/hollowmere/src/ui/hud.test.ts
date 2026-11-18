import { describe, expect, it } from 'vitest';
import { escapeHtml, renderHudMarkup } from './hudMarkup';
import { clampWax, healthLabel, MAX_WAX, MOCK_HUD_STATE, waxPercent } from './hudModel';

describe('HUD health label (kit labels)', () => {
  it('shows the kit label for the wax in the state, at each kit threshold', () => {
    const cases: readonly (readonly [number, string])[] = [
      [100, 'BURNING BRIGHT'],
      [80, 'BURNING BRIGHT'],
      [79, 'STEADY FLAME'],
      [50, 'STEADY FLAME'],
      [49, 'FLICKERING'],
      [20, 'FLICKERING'],
      [19, 'ONE LAST SPARK'],
      [0, 'ONE LAST SPARK'],
    ];
    for (const [wax, label] of cases) {
      expect(healthLabel(wax)).toBe(label);
      expect(renderHudMarkup({ ...MOCK_HUD_STATE, wax })).toContain(`>${label}<`);
    }
  });

  it('shows a label for out of range and non finite wax', () => {
    expect(renderHudMarkup({ ...MOCK_HUD_STATE, wax: 500 })).toContain('>BURNING BRIGHT<');
    expect(renderHudMarkup({ ...MOCK_HUD_STATE, wax: -5 })).toContain('>ONE LAST SPARK<');
    expect(renderHudMarkup({ ...MOCK_HUD_STATE, wax: Number.NaN })).toContain('>ONE LAST SPARK<');
  });
});

describe('wax helpers', () => {
  it('clamps wax to 0..100', () => {
    expect(clampWax(-1)).toBe(0);
    expect(clampWax(42)).toBe(42);
    expect(clampWax(MAX_WAX + 1)).toBe(MAX_WAX);
  });

  it('turns wax into a whole percentage', () => {
    expect(waxPercent(65)).toBe(65);
    expect(waxPercent(200)).toBe(100);
    expect(waxPercent(Number.NaN)).toBe(0);
  });
});

describe('renderHudMarkup', () => {
  const html = renderHudMarkup(MOCK_HUD_STATE);

  it('shows the four HUD areas', () => {
    expect(html).toContain('hud-orders');
    expect(html).toContain('hud-health');
    expect(html).toContain('hud-abilities');
    expect(html).toContain('hud-ammo');
  });

  it('shows the mock orders, funny health label, abilities and ammo', () => {
    expect(html).toContain('ORDERS');
    expect(html).toContain('Relight the street lamps');
    expect(html).toContain('STEADY FLAME');
    expect(html).toContain('width:65%');
    for (const ability of MOCK_HUD_STATE.abilities) expect(html).toContain(`>${ability.key}<`);
    expect(html).toContain('hud-ammo-current">18<');
    expect(html).toContain('/ 24');
  });

  it('writes no raw colors: paint comes from palette classes and CSS variables', () => {
    expect(html).not.toMatch(/(?<!&)#[0-9a-fA-F]{3,8}\b/);
    expect(html).not.toMatch(/rgb|hsl/i);
  });

  it('escapes text from the state', () => {
    const risky = renderHudMarkup({
      ...MOCK_HUD_STATE,
      orders: { title: '<b>"x"</b>', items: [{ text: '<img src=x onerror=alert(1)>', done: false }] },
    });
    expect(risky).not.toContain('<img');
    expect(risky).not.toContain('<b>');
    expect(risky).toContain('&lt;img');
  });

  it('escapeHtml handles all five special characters', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});
