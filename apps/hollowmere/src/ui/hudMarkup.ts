import { clampWax, healthLabel, type HudAbility, type HudState, waxPercent } from './hudModel';

/**
 * Builds the HUD markup as a string. Pure, so tests can run in node without a DOM.
 * Colors are never written here: every fill and stroke is a CSS class that reads a
 * palette variable (see hud.css).
 */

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

function renderOrders(state: HudState): string {
  const items = state.orders.items
    .map(
      (item) =>
        `<li class="hud-order${item.done ? ' is-done' : ''}"><span class="hud-checkbox" aria-hidden="true">${item.done ? '&#10003;' : ''}</span><span>${escapeHtml(item.text)}</span></li>`,
    )
    .join('');
  return `<section class="hud-orders" aria-label="Orders"><h2 class="hud-tag hud-orders-title">${escapeHtml(state.orders.title)}</h2><ul class="hud-order-list">${items}</ul></section>`;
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
    `<div class="hud-tag hud-health-label">${escapeHtml(healthLabel(wax))}</div>` +
    `<div class="hud-bar" role="meter" aria-label="Candle wax" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">` +
    `<div class="hud-bar-fill" style="width:${percent}%"></div></div>` +
    `</div></section>`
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

function renderAmmo(state: HudState): string {
  const { current, max } = state.ammo;
  const lantern =
    `<svg class="hud-icon" viewBox="0 0 48 64" aria-hidden="true" focusable="false">` +
    `<path class="ink-stroke no-fill" d="M17 12c0-6 14-6 14 0"/>` +
    `<path class="fill-ink ink-stroke" d="M12 14h24l-3 6H15z"/>` +
    `<path class="fill-pumpkin ink-stroke" d="M15 20h18l3 22H12z"/>` +
    `<path class="fill-candle ink-stroke" d="M24 25c3 4 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z"/>` +
    `<path class="fill-ink ink-stroke" d="M10 42h28l-3 8H13z"/>` +
    `</svg>`;
  return (
    `<section class="hud-ammo" aria-label="Ammo">` +
    `<div class="hud-badge hud-badge-ammo">${lantern}</div>` +
    `<div class="hud-ammo-main">` +
    `<div class="hud-tag hud-ammo-label">LANTERN OIL</div>` +
    `<div class="hud-ammo-count"><span class="hud-ammo-current">${current}</span><span class="hud-ammo-max">/ ${max}</span></div>` +
    `</div></section>`
  );
}

/** The inside of the HUD root element. */
export function renderHudMarkup(state: HudState): string {
  return renderOrders(state) + renderHealth(state) + renderAbilities(state) + renderAmmo(state);
}
