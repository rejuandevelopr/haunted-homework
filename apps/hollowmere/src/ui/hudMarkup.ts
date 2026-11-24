import {
  BOSS_SEGMENTS,
  clampBossSegments,
  clampWax,
  formatScore,
  healthLabel,
  type HudAbility,
  type HudState,
  ordersDone,
  ordersProgressText,
  STREAK_MARKER_PERCENT,
  streakFillPercent,
  waxPercent,
} from './hudModel';

/**
 * Builds the HUD markup as a string, once, when the HUD is created. Pure, so tests can
 * run in node without a DOM. Every element the game updates carries a stable
 * `data-hud` hook; `Hud` queries the hooks once and from then on only sets
 * `textContent`, style, attributes or classes on them (requirement 17.7).
 * Colors are never written here: every fill and stroke is a CSS class that reads a
 * palette variable (see hud.css).
 */

/** Every `data-hud` hook in the markup. Each appears exactly once. */
export const HUD_HOOKS = [
  'orders-title',
  'orders-goal-row',
  'orders-check',
  'orders-goal',
  'orders-progress',
  'orders-hints',
  'boss',
  'boss-segments',
  'question-scroll',
  'question',
  'rematch',
  'wax-label',
  'wax-bar',
  'wax-fill',
  'streak-count',
  'streak-fill',
  'streak-marker',
  'score',
  'crosshair',
  'hit-marker',
  'subtitle',
  'radio',
  'dim',
] as const;

export type HudHook = (typeof HUD_HOOKS)[number];

/** The CSS selector of a hook, for `querySelector`. */
export function hudHookSelector(hook: HudHook): string {
  return `[data-hud="${hook}"]`;
}

function hook(name: HudHook): string {
  return `data-hud="${name}"`;
}

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

/** The check mark shown in the orders checkbox once the zone goal is reached. */
export const ORDERS_CHECK = '\u2713';

const ICON_OPEN = '<svg class="hud-icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">';

/** Cartoon icons on a 48 x 48 grid, thick ink strokes, palette classes only. */
const ABILITY_ICONS: Readonly<Record<HudAbility['icon'], string>> = {
  // A flame with a lighter core: the Lantern Flash.
  flash: `${ICON_OPEN}<path class="fill-pumpkin ink-stroke" d="M24 5c2 8 11 12 11 23a11 11 0 0 1-22 0c0-5 3-8 5-11 1 3 2 4 4 4-1-6-1-10 2-16z"/><path class="fill-candle ink-stroke" d="M24 24c1 4 5 6 5 10a5 5 0 0 1-10 0c0-3 3-5 5-10z"/></svg>`,
  // A wrapped candy: the Candy Bomb.
  candy: `${ICON_OPEN}<path class="fill-pumpkin ink-stroke" d="M4 14l12 7v6L4 34z"/><path class="fill-pumpkin ink-stroke" d="M44 14l-12 7v6l12 7z"/><circle class="fill-candle ink-stroke" cx="24" cy="24" r="11"/><path class="ink-stroke no-fill" d="M18 24c2-4 4-4 6 0s4 4 6 0"/></svg>`,
  // A wax drop on a shield: the Wax Shield.
  shield: `${ICON_OPEN}<path class="fill-mist ink-stroke" d="M24 5l15 5v12c0 10-6 17-15 21C15 39 9 32 9 22V10z"/><path class="fill-bone ink-stroke" d="M24 14c4 6 7 9 7 13a7 7 0 0 1-14 0c0-4 3-7 7-13z"/></svg>`,
};

/** A flame badge with a small ghost in it: the streak meter. */
const STREAK_ICON =
  `${ICON_OPEN}` +
  `<path class="fill-pumpkin ink-stroke" d="M24 3c3 7 14 12 14 26a14 14 0 0 1-28 0c0-7 4-11 7-15 1 4 3 6 5 6-2-7-1-12 2-17z"/>` +
  `<path class="fill-bone ink-stroke" d="M17 41V29a7 7 0 0 1 14 0v12l-3.5-2.5L24 41l-3.5-2.5z"/>` +
  `<circle class="fill-ink" cx="21.5" cy="29.5" r="1.5"/><circle class="fill-ink" cx="26.5" cy="29.5" r="1.5"/>` +
  `</svg>`;

/** A small brass lantern next to the score. */
const SCORE_ICON =
  `${ICON_OPEN}` +
  `<path class="no-fill ink-stroke" d="M18 11a6 6 0 0 1 12 0"/>` +
  `<rect class="fill-pumpkin ink-stroke" x="15" y="10" width="18" height="6" rx="2"/>` +
  `<rect class="fill-candle ink-stroke" x="14" y="16" width="20" height="22" rx="4"/>` +
  `<path class="fill-pumpkin ink-stroke" d="M24 21c2 3 4 5 4 8a4 4 0 0 1-8 0c0-3 2-5 4-8z"/>` +
  `<rect class="fill-pumpkin ink-stroke" x="15" y="38" width="18" height="5" rx="2"/>` +
  `</svg>`;

function hidden(isHidden: boolean): string {
  return isHidden ? ' hidden' : '';
}

function renderOrders(state: HudState): string {
  const { title, goal, done, quota, hints } = state.orders;
  const isDone = ordersDone(done, quota);
  const hintItems = hints.map((hint) => `<li class="hud-hint">${escapeHtml(hint)}</li>`).join('');
  return (
    `<section class="hud-orders" aria-label="Orders">` +
    `<h2 class="hud-tag hud-orders-title" ${hook('orders-title')}>${escapeHtml(title)}</h2>` +
    `<div class="hud-order-box">` +
    `<p class="hud-order${isDone ? ' is-done' : ''}" ${hook('orders-goal-row')}>` +
    `<span class="hud-checkbox" aria-hidden="true" ${hook('orders-check')}>${isDone ? ORDERS_CHECK : ''}</span>` +
    `<span class="hud-order-text" ${hook('orders-goal')}>${escapeHtml(goal)}</span>` +
    `<span class="hud-order-progress" ${hook('orders-progress')}>${ordersProgressText(done, quota)}</span>` +
    `</p>` +
    `<ul class="hud-hints" ${hook('orders-hints')}${hidden(hints.length === 0)}>${hintItems}</ul>` +
    `</div></section>`
  );
}

function renderBoss(state: HudState): string {
  const left = state.boss === null ? BOSS_SEGMENTS : clampBossSegments(state.boss);
  let segments = '';
  for (let i = 0; i < BOSS_SEGMENTS; i++) {
    segments += `<span class="hud-boss-segment${i < left ? '' : ' is-broken'}"></span>`;
  }
  return (
    `<section class="hud-boss" ${hook('boss')}${hidden(state.boss === null)}>` +
    `<div class="hud-tag hud-boss-name">THE PUMPKIN WARDEN</div>` +
    `<div class="hud-boss-bar" role="meter" aria-label="Pumpkin Warden shell" aria-valuemin="0" aria-valuemax="${BOSS_SEGMENTS}" aria-valuenow="${left}" ${hook('boss-segments')}>${segments}</div>` +
    `</section>`
  );
}

function renderQuestion(state: HudState): string {
  const { prompt, rematch } = state.question;
  // The scroll is a polite live region, so a new prompt is read out without interrupting (requirement 17.9).
  return (
    `<section class="hud-scroll${prompt === '' ? ' is-empty' : ''}" role="status" aria-live="polite" aria-atomic="true" ${hook('question-scroll')}>` +
    `<span class="hud-tag hud-rematch" ${hook('rematch')}${hidden(!rematch)}>REMATCH</span>` +
    `<p class="hud-scroll-text" ${hook('question')}>${escapeHtml(prompt)}</p>` +
    `</section>`
  );
}

function renderTop(state: HudState): string {
  return `<div class="hud-top">${renderBoss(state)}${renderQuestion(state)}</div>`;
}

function renderHealth(state: HudState): string {
  const wax = clampWax(state.wax);
  const percent = waxPercent(wax);
  const badge =
    `<svg class="hud-icon" viewBox="0 0 64 80" aria-hidden="true" focusable="false">` +
    `<path class="fill-candle ink-stroke" d="M32 4c3 6 7 8 7 14a7 7 0 0 1-14 0c0-3 2-4 3-7 1 2 2 3 4 3-1-4-1-7 0-10z"/>` +
    `<path class="fill-bone ink-stroke" d="M22 28h20v22c0 4 6 6 6 12 0 8-7 14-16 14S16 70 16 62c0-6 6-8 6-12z"/>` +
    `<path class="fill-blood ink-stroke" d="M32 70c-9-6-12-10-12-14a6 6 0 0 1 12-2 6 6 0 0 1 12 2c0 4-3 8-12 14z"/>` +
    `</svg>`;
  return (
    `<section class="hud-health" aria-label="Candle health">` +
    `<div class="hud-badge hud-badge-candle">${badge}</div>` +
    `<div class="hud-health-main">` +
    `<div class="hud-tag hud-health-label" ${hook('wax-label')}>${escapeHtml(healthLabel(wax))}</div>` +
    `<div class="hud-bar" role="meter" aria-label="Candle wax" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" ${hook('wax-bar')}>` +
    `<div class="hud-bar-fill" style="width:${percent}%" ${hook('wax-fill')}></div></div>` +
    `</div></section>`
  );
}

function renderStreak(state: HudState): string {
  // The fill grows to full at STREAK_FILL_MAX; the marker shows where the kit streak bonus starts (requirement 17.4).
  return (
    `<section class="hud-streak" aria-label="Streak">` +
    `<div class="hud-badge hud-badge-streak">${STREAK_ICON}</div>` +
    `<div class="hud-streak-main">` +
    `<div class="hud-streak-head"><span class="hud-tag hud-streak-label">STREAK</span>` +
    `<span class="hud-num hud-streak-count" ${hook('streak-count')}>${state.streak}</span></div>` +
    `<div class="hud-bar hud-streak-bar" aria-hidden="true">` +
    `<div class="hud-streak-fill" style="width:${streakFillPercent(state.streak)}%" ${hook('streak-fill')}></div>` +
    `<span class="hud-streak-marker" style="left:${STREAK_MARKER_PERCENT}%" ${hook('streak-marker')}></span>` +
    `</div></div></section>`
  );
}

function renderAbilities(state: HudState): string {
  const slots = state.abilities
    .map(
      (ability) =>
        `<li class="hud-ability${ability.cooling ? ' is-cooling' : ''}" title="${escapeHtml(ability.name)}">` +
        `<div class="hud-badge hud-badge-ability">${ABILITY_ICONS[ability.icon]}</div>` +
        `<span class="hud-keycap">${escapeHtml(ability.key)}</span>` +
        `<span class="hud-visually-hidden">${escapeHtml(ability.name)}${ability.cooling ? ', recharging' : ''}</span>` +
        `</li>`,
    )
    .join('');
  return `<ul class="hud-abilities" aria-label="Abilities">${slots}</ul>`;
}

function renderBottomCenter(state: HudState): string {
  // The ability row sits next to the streak meter (requirement 22.9).
  return `<div class="hud-bottom-center">${renderStreak(state)}${renderAbilities(state)}</div>`;
}

function renderScore(state: HudState): string {
  return (
    `<section class="hud-score" aria-label="Score">` +
    `<span class="hud-num hud-score-label">SCORE:</span>` +
    `<span class="hud-num hud-score-value" ${hook('score')}>${formatScore(state.score)}</span>` +
    `<span class="hud-score-icon">${SCORE_ICON}</span>` +
    `</section>`
  );
}

function renderCrosshair(state: HudState): string {
  return (
    `<div class="hud-crosshair" aria-hidden="true" ${hook('crosshair')}${hidden(!state.crosshair)}>` +
    `<svg viewBox="0 0 32 32" focusable="false">` +
    `<circle class="no-fill ink-stroke-wide" cx="16" cy="16" r="9"/><circle class="no-fill bone-stroke" cx="16" cy="16" r="9"/>` +
    `<circle class="fill-bone ink-stroke" cx="16" cy="16" r="2"/>` +
    `</svg></div>`
  );
}

/**
 * The hit marker (requirement 24.1): a cross of four ticks at the crosshair, bone with an ink outline. Hidden by
 * default; `Hud.setHitMarker` shows it for 0.15 s after a shot that hit something. It is a sibling of the crosshair
 * (not inside it), so the crosshair hiding never decides the marker.
 */
function renderHitMarker(): string {
  return (
    `<div class="hud-hit-marker" aria-hidden="true" ${hook('hit-marker')} hidden>` +
    `<svg viewBox="0 0 48 48" focusable="false">` +
    `<path class="no-fill ink-stroke-wide" d="M7 7l9 9M41 7l-9 9M7 41l9-9M41 41l-9-9"/>` +
    `<path class="no-fill bone-stroke" d="M7 7l9 9M41 7l-9 9M7 41l9-9M41 41l-9-9"/>` +
    `</svg></div>`
  );
}

function renderSubtitle(state: HudState): string {
  const text = state.subtitle ?? '';
  return `<p class="hud-subtitle" ${hook('subtitle')}${hidden(text === '')}>${escapeHtml(text)}</p>`;
}

/** Mortimer's old radio on the player's belt, drawn in palette classes only. */
const RADIO_ICON =
  `${ICON_OPEN}` +
  `<path class="no-fill ink-stroke" d="M14 12l10 8M34 12l-10 8"/>` +
  `<rect class="fill-pumpkin ink-stroke" x="5" y="18" width="38" height="25" rx="5"/>` +
  `<circle class="fill-bone ink-stroke" cx="17" cy="30.5" r="7.5"/>` +
  `<path class="no-fill ink-stroke" d="M12.5 30.5h9M17 26v9"/>` +
  `<rect class="fill-candle ink-stroke" x="29" y="23" width="9" height="5" rx="1.5"/>` +
  `<circle class="fill-ink" cx="33.5" cy="35" r="2.2"/>` +
  `</svg>`;

/**
 * The radio icon at the bottom left, above the candle badge. It is decoration (`aria-hidden`): the subtitle
 * carries the words. The `is-speaking` class, set by `Hud.setRadio`, makes it pulse while a line shows
 * (requirement 25.14). Off by default.
 */
function renderRadio(): string {
  return `<div class="hud-radio" aria-hidden="true" ${hook('radio')}>${RADIO_ICON}</div>`;
}

/** The candle out veil. First in the markup, so every other HUD element draws above it. */
function renderDim(): string {
  return `<div class="hud-dim" aria-hidden="true" ${hook('dim')}></div>`;
}

/**
 * The inside of the HUD root element, built once: the candle out veil, orders top left, question scroll top
 * center (with the boss bar above it), candle health bottom left, streak meter bottom
 * center, score bottom right, a subtitle band above the bottom center and the crosshair.
 * The Lantern Blaster has unlimited shots, so there is no ammo readout.
 */
export function renderHudMarkup(state: HudState): string {
  return (
    renderDim() +
    renderOrders(state) +
    renderTop(state) +
    renderHealth(state) +
    renderBottomCenter(state) +
    renderScore(state) +
    renderSubtitle(state) +
    renderRadio() +
    renderCrosshair(state) +
    renderHitMarker()
  );
}
