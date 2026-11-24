import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STREAK_BONUS_FROM as KIT_STREAK_BONUS_FROM } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import { Hud } from './Hud';
import { escapeHtml, HUD_HOOKS, hudHookSelector, renderHudMarkup } from './hudMarkup';
import {
  BOSS_SEGMENTS,
  clampBossSegments,
  clampWax,
  formatScore,
  healthLabel,
  type HudState,
  MAX_WAX,
  MOCK_HUD_STATE,
  ordersDone,
  ordersProgressText,
  sameStrings,
  STREAK_BONUS_FROM,
  STREAK_FILL_MAX,
  STREAK_MARKER_FILL,
  STREAK_MARKER_PERCENT,
  streakFill,
  streakFillPercent,
  waxPercent,
  ZONE_GOALS,
} from './hudModel';
import { ZONES } from '../rules/zones';

const UI_DIR = path.dirname(fileURLToPath(import.meta.url));

/** Removes block and line comments, so a doc comment may mention a word the code must not use. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** The opening tag of the element with a hook. */
function tagOf(html: string, hook: string): string {
  const match = new RegExp(`<[^>]*data-hud="${hook}"[^>]*>`).exec(html);
  if (!match) throw new Error(`no element with hook ${hook}`);
  return match[0];
}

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

describe('streak fill (requirement 17.4)', () => {
  it('fills a tenth per streak step and is full from STREAK_FILL_MAX', () => {
    expect(STREAK_FILL_MAX).toBe(10);
    expect(streakFill(0)).toBe(0);
    expect(streakFill(3)).toBeCloseTo(0.3);
    expect(streakFill(9)).toBeCloseTo(0.9);
    expect(streakFill(10)).toBe(1);
    expect(streakFill(25)).toBe(1);
  });

  it('treats negative and NaN streaks as empty', () => {
    expect(streakFill(-2)).toBe(0);
    expect(streakFill(Number.NaN)).toBe(0);
  });

  it('turns the fill into a whole percentage', () => {
    expect(streakFillPercent(0)).toBe(0);
    expect(streakFillPercent(4)).toBe(40);
    expect(streakFillPercent(10)).toBe(100);
    expect(streakFillPercent(99)).toBe(100);
  });

  it('puts the bonus marker at the kit STREAK_BONUS_FROM', () => {
    expect(STREAK_BONUS_FROM).toBe(KIT_STREAK_BONUS_FROM);
    expect(STREAK_MARKER_FILL).toBe(KIT_STREAK_BONUS_FROM / STREAK_FILL_MAX);
    expect(STREAK_MARKER_FILL).toBe(streakFill(KIT_STREAK_BONUS_FROM));
    expect(STREAK_MARKER_PERCENT).toBe(30);
  });
});

describe('HUD text helpers', () => {
  it('writes the orders progress as "done of quota", never above the quota', () => {
    expect(ordersProgressText(2, 3)).toBe('2 of 3');
    expect(ordersProgressText(0, 2)).toBe('0 of 2');
    expect(ordersProgressText(5, 3)).toBe('3 of 3');
    expect(ordersProgressText(-1, 3)).toBe('0 of 3');
    expect(ordersProgressText(Number.NaN, 3)).toBe('0 of 3');
  });

  it('marks the orders done only when a positive quota is reached', () => {
    expect(ordersDone(2, 3)).toBe(false);
    expect(ordersDone(3, 3)).toBe(true);
    expect(ordersDone(4, 3)).toBe(true);
    expect(ordersDone(0, 0)).toBe(false);
  });

  it('formats the score with thousands separators', () => {
    expect(formatScore(0)).toBe('0');
    expect(formatScore(1450)).toBe('1,450');
    expect(formatScore(1234567)).toBe('1,234,567');
    expect(formatScore(-20)).toBe('0');
    expect(formatScore(Number.POSITIVE_INFINITY)).toBe('0');
  });

  it('clamps boss segments to 0..3', () => {
    expect(BOSS_SEGMENTS).toBe(3);
    expect(clampBossSegments(2)).toBe(2);
    expect(clampBossSegments(9)).toBe(3);
    expect(clampBossSegments(-1)).toBe(0);
  });

  it('compares hint lists by content', () => {
    const hints = ['WASD to walk'];
    expect(sameStrings(hints, hints)).toBe(true);
    expect(sameStrings(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameStrings(['a'], ['a', 'b'])).toBe(false);
    expect(sameStrings(['a', 'b'], ['a', 'c'])).toBe(false);
    expect(sameStrings([], [])).toBe(true);
  });
});

describe('renderHudMarkup', () => {
  const html = renderHudMarkup(MOCK_HUD_STATE);

  it('shows every HUD area of the gameplay layout (requirement 17.1, 17.8)', () => {
    for (const area of ['hud-orders', 'hud-scroll', 'hud-health', 'hud-streak', 'hud-score', 'hud-subtitle']) {
      expect(html).toContain(`class="${area}`);
    }
  });

  it('has every data-hud hook exactly once', () => {
    for (const name of HUD_HOOKS) {
      expect(html.split(`data-hud="${name}"`).length - 1, name).toBe(1);
      expect(hudHookSelector(name)).toBe(`[data-hud="${name}"]`);
    }
  });

  it('exposes the question scroll as a polite live region (requirement 17.9)', () => {
    const scroll = tagOf(html, 'question-scroll');
    expect(scroll).toContain('role="status"');
    expect(scroll).toContain('aria-live="polite"');
    expect(html).toContain('>Which is bigger than 2/3?<');
  });

  it('shows the mock orders, health, streak and score', () => {
    expect(html).toContain('>ORDERS<');
    expect(html).toContain('>Shoot the ghost with the right answer<');
    expect(html).toContain('>1 of 3<');
    expect(html).toContain('STEADY FLAME');
    expect(html).toContain('width:65%');
    expect(html).toContain('>STREAK<');
    expect(tagOf(html, 'streak-count')).toBeTruthy();
    expect(html).toContain('>1,450<');
    for (const ability of MOCK_HUD_STATE.abilities) expect(html).toContain(`>${ability.key}<`);
  });

  it('fills the streak bar from the streak and shows the bonus marker (requirement 17.4)', () => {
    expect(tagOf(html, 'streak-fill')).toContain(`width:${streakFillPercent(MOCK_HUD_STATE.streak)}%`);
    expect(tagOf(renderHudMarkup({ ...MOCK_HUD_STATE, streak: 0 }), 'streak-fill')).toContain('width:0%');
    expect(tagOf(renderHudMarkup({ ...MOCK_HUD_STATE, streak: 12 }), 'streak-fill')).toContain('width:100%');
    const marker = tagOf(html, 'streak-marker');
    expect(marker).toContain(`left:${STREAK_MARKER_PERCENT}%`);
    expect(marker).not.toContain(' hidden');
  });

  it('hides the boss bar, crosshair, subtitle, rematch tag and empty hints by default', () => {
    for (const name of ['boss', 'crosshair', 'subtitle', 'rematch', 'orders-hints'] as const) {
      expect(tagOf(html, name), name).toContain(' hidden');
    }
  });

  it('shows the boss bar with broken segments, the rematch tag, hints and a subtitle when set', () => {
    const state: HudState = {
      ...MOCK_HUD_STATE,
      orders: { ...MOCK_HUD_STATE.orders, done: 3, hints: ['WASD to walk', 'Mouse or arrow keys to aim'] },
      question: { prompt: 'What is 1/2 of 8?', rematch: true },
      boss: 1,
      crosshair: true,
      subtitle: 'Mortimer: try again.',
    };
    const out = renderHudMarkup(state);
    for (const name of ['boss', 'crosshair', 'subtitle', 'rematch', 'orders-hints'] as const) {
      expect(tagOf(out, name), name).not.toContain(' hidden');
    }
    expect(out.split('hud-boss-segment is-broken').length - 1).toBe(2);
    expect(tagOf(out, 'boss-segments')).toContain('aria-valuenow="1"');
    expect(tagOf(out, 'orders-goal-row')).toContain('is-done');
    expect(out).toContain('>WASD to walk<');
    expect(out).toContain('>Mortimer: try again.<');
  });

  it('has a still, decorative radio icon for Mortimer (requirement 25.14)', () => {
    const radio = tagOf(html, 'radio');
    expect(radio).toContain('aria-hidden="true"');
    expect(radio).not.toContain('is-speaking');
  });

  it('has no ammo readout (requirement 17.2)', () => {
    expect(html).not.toMatch(/ammo/i);
    expect(html).not.toContain('LANTERN OIL');
    expect(MOCK_HUD_STATE).not.toHaveProperty('ammo');
  });

  it('writes no raw colors: paint comes from palette classes and CSS variables', () => {
    expect(html).not.toMatch(/(?<!&)#[0-9a-fA-F]{3,8}\b/);
    expect(html).not.toMatch(/rgb|hsl/i);
  });

  it('escapes text from the state', () => {
    const risky = renderHudMarkup({
      ...MOCK_HUD_STATE,
      orders: { title: '<b>"x"</b>', goal: '<img src=x onerror=alert(1)>', done: 0, quota: 2, hints: ['<i>h</i>'] },
      question: { prompt: '<script>alert(1)</script>', rematch: false },
      subtitle: '<u>s</u>',
    });
    expect(risky).not.toContain('<img');
    expect(risky).not.toContain('<b>');
    expect(risky).not.toContain('<script>');
    expect(risky).not.toContain('<i>');
    expect(risky).not.toContain('<u>');
    expect(risky).toContain('&lt;img');
  });

  it('escapeHtml handles all five special characters', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('Hud source and stylesheet', () => {
  it('writes innerHTML only once, for the skeleton (requirement 17.7)', () => {
    const code = stripComments(readFileSync(path.join(UI_DIR, 'Hud.ts'), 'utf8'));
    expect(code.split('innerHTML').length - 1).toBe(1);
    expect(code).not.toMatch(/insertAdjacentHTML|outerHTML/);
  });

  it('pulses the radio only while speaking and not with reduced motion (requirement 25.14)', () => {
    const css = stripComments(readFileSync(path.join(UI_DIR, 'hud.css'), 'utf8'));
    expect(css).toMatch(/\.hud-radio\.is-speaking\s*\{[^}]*animation:\s*hud-radio-pulse/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*#hud \.hud-radio\.is-speaking\s*\{\s*animation:\s*none/);
  });

  it('moves the subtitle under the question scroll with one class while the card is open (requirements 17.7, 17.8)', () => {
    const css = stripComments(readFileSync(path.join(UI_DIR, 'hud.css'), 'utf8'));
    // Closed: above the bottom center. Open: a top offset and no bottom anchor, so the band clears the card.
    expect(css).toMatch(/\.hud-subtitle\s*\{[^}]*bottom:\s*calc\(var\(--hud-unit\) \* 11\.5\)/);
    expect(css).toMatch(/#hud\.is-subtitle-raised \.hud-subtitle\s*\{[^}]*top:[^}]*bottom:\s*auto/);
    const code = stripComments(readFileSync(path.join(UI_DIR, 'Hud.ts'), 'utf8'));
    expect(code).toMatch(/setSubtitleRaised\(raised: boolean\)[\s\S]*?if \(raised === this\.lastRaised\) return;/);
    expect(code).toContain("classList.toggle('is-subtitle-raised', raised)");
  });

  it('draws the subtitle as a 60% ink-night strip with an orange pumpkin "Mortimer:" prefix (requirement 25.14)', () => {
    const css = stripComments(readFileSync(path.join(UI_DIR, 'hud.css'), 'utf8'));
    expect(css).toMatch(/\.hud-subtitle\s*\{[^}]*background:\s*color-mix\(in srgb,\s*var\(--hlk-ink-night\) 60%,\s*transparent\)/);
    expect(css).toMatch(/\.hud-subtitle\s*\{[^}]*color:\s*var\(--hlk-bone\)/);
    expect(css).toMatch(/\.hud-subtitle::before\s*\{[^}]*content:\s*'Mortimer: '[^}]*color:\s*var\(--hlk-pumpkin\)/);
    // The prefix is generated content: the line's text content is only the line.
    const html = renderHudMarkup({ ...MOCK_HUD_STATE, subtitle: 'Try again.' });
    expect(html).not.toContain('Mortimer');
  });

  it('uses palette variables for every color and the HUD fonts (requirement 17.10)', () => {
    const css = stripComments(readFileSync(path.join(UI_DIR, 'hud.css'), 'utf8'));
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(?:rgb|rgba|hsl|hsla)\(/i);
    expect(css).toContain("'Special Elite'");
    expect(css).toContain("'Barlow Condensed'");
  });

  it('has a hidden, decorative hit marker at the crosshair, beside the crosshair (requirement 24.1)', () => {
    const out = renderHudMarkup(MOCK_HUD_STATE);
    const marker = tagOf(out, 'hit-marker');
    expect(marker).toContain('class="hud-hit-marker"');
    expect(marker).toContain('aria-hidden="true"');
    expect(marker).toContain(' hidden');
    // A sibling of the crosshair, not inside it: the crosshair hiding never decides the marker.
    expect(out.indexOf(marker)).toBeGreaterThan(out.indexOf(tagOf(out, 'crosshair')));
    const css = stripComments(readFileSync(path.join(UI_DIR, 'hud.css'), 'utf8'));
    expect(css).toMatch(/\.hud-hit-marker\s*\{[^}]*left:\s*50%;[^}]*top:\s*50%/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*#hud \.hud-hit-marker\s*\{\s*animation:\s*none/);
  });

  it('shows the hit marker and the candle bar flash through change only setters (requirements 17.7, 24.1, 24.8)', () => {
    const code = stripComments(readFileSync(path.join(UI_DIR, 'Hud.ts'), 'utf8'));
    expect(code).toMatch(/setHitMarker\(visible: boolean\)[\s\S]*?if \(visible === this\.lastHitMarker\) return;/);
    expect(code).toContain('this.hitMarker.hidden = !visible');
    expect(code).toMatch(/setWaxFlash\(on: boolean\)[\s\S]*?if \(on === this\.lastWaxFlash\) return;/);
    expect(code).toContain("this.waxBar.classList.toggle('is-flash', on)");
    // The HUD has no timers: `Game` owns the 0.15 s and 0.4 s.
    expect(code).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
  });

  it('hides the ability row through a change only setter in Relaxed_Mode (requirement 27.6)', () => {
    // The node test environment has no DOM, so the setter runs on a stand-in with the two fields it touches.
    let hiddenValue = false;
    let writes = 0;
    const abilities = {
      get hidden(): boolean {
        return hiddenValue;
      },
      set hidden(value: boolean) {
        hiddenValue = value;
        writes += 1;
      },
    };
    const standIn = { lastAbilitiesHidden: false, abilities };
    const setter = Hud.prototype.setAbilitiesHidden;
    setter.call(standIn as never, false);
    expect(writes).toBe(0);
    setter.call(standIn as never, true);
    setter.call(standIn as never, true);
    expect(hiddenValue).toBe(true);
    expect(writes).toBe(1);
    setter.call(standIn as never, false);
    expect(hiddenValue).toBe(false);
    expect(writes).toBe(2);
    // The stylesheet must not let `display: flex` override the `hidden` attribute.
    const css = stripComments(readFileSync(path.join(UI_DIR, 'hud.css'), 'utf8'));
    expect(css).toMatch(/#hud \.hud-abilities\[hidden\]\s*\{\s*display:\s*none/);
  });

  it('flashes the candle bar with palette colors only (requirement 24.8)', () => {
    const css = stripComments(readFileSync(path.join(UI_DIR, 'hud.css'), 'utf8'));
    expect(css).toMatch(/\.hud-bar\.is-flash\s*\{[^}]*background:\s*var\(--hlk-blood-candy\)/);
    expect(css).toMatch(/\.hud-bar\.is-flash \.hud-bar-fill\s*\{[^}]*background:\s*var\(--hlk-bone\)/);
  });
});

describe('ZONE_GOALS', () => {
  it('gives every zone a goal line for the orders box (requirement 12.6)', () => {
    expect(Object.keys(ZONE_GOALS).sort()).toEqual(ZONES.map((zone) => zone.id).sort());
    for (const zone of ZONES) {
      const goal = ZONE_GOALS[zone.id];
      expect(goal.trim().length).toBeGreaterThan(0);
      // The goal shares one line with "2 of 3", so it stays short.
      expect(goal.length).toBeLessThanOrEqual(45);
    }
  });
});
