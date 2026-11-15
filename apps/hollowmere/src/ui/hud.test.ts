import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { escapeHtml, renderHudMarkup } from './hudMarkup';
import { clampWax, HEALTH_LABELS, healthLabel, MAX_WAX, MOCK_HUD_STATE, waxPercent } from './hudModel';

describe('healthLabel', () => {
  it('picks the funny label for each wax band', () => {
    expect(healthLabel(100)).toBe('FRESHLY BURIED');
    expect(healthLabel(76)).toBe('FRESHLY BURIED');
    expect(healthLabel(75)).toBe('MOSTLY BONES');
    expect(healthLabel(51)).toBe('MOSTLY BONES');
    expect(healthLabel(50)).toBe('RATHER CRUNCHY');
    expect(healthLabel(26)).toBe('RATHER CRUNCHY');
    expect(healthLabel(25)).toBe('ONE FOOT IN THE GRAVE');
    expect(healthLabel(1)).toBe('ONE FOOT IN THE GRAVE');
    expect(healthLabel(0)).toBe('JUST A WAX PUDDLE');
  });

  it('clamps out of range and non finite wax', () => {
    expect(healthLabel(500)).toBe('FRESHLY BURIED');
    expect(healthLabel(-5)).toBe('JUST A WAX PUDDLE');
    expect(healthLabel(Number.NaN)).toBe('JUST A WAX PUDDLE');
  });

  it('always returns one of the known labels and never gets healthier as wax drops', () => {
    const labels = HEALTH_LABELS.map((entry) => entry.label);
    fc.assert(
      fc.property(fc.double({ min: -50, max: 150, noNaN: true }), fc.double({ min: 0, max: 50, noNaN: true }), (wax, drop) => {
        const before = labels.indexOf(healthLabel(wax));
        const after = labels.indexOf(healthLabel(wax - drop));
        expect(before).toBeGreaterThanOrEqual(0);
        expect(after).toBeGreaterThanOrEqual(before);
      }),
    );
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
    expect(html).toContain('MOSTLY BONES');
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
