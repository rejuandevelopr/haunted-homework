import type { KitKey } from './kitRegistry';
import type { LayoutBounds, LayoutEntry, Vec3 } from './layout';
import { entry, fenceRun, graveyardEntries, prop, rng } from './street.layout';

/**
 * Zone 1, the Graveyard Gate (docs/concept/zone1-graveyard.jpg).
 *
 * The player stands in a fenced yard and looks down -Z at a tall iron gate between two stone pillars.
 * Gravestones fill the yard, more of them stand outside the fence, and bare trees rise out of the mist
 * behind the gate. The yard is the graveyard of the look test street (`graveyardEntries`), widened to a
 * fenced yard: the same z range for the gate line (z 21.4) and the same graves and candle, on a flat floor
 * and behind a taller fence, with this file's own gate, pillars, trees and extra graves.
 *
 * Coordinates: meters, +Y up, the same frame as `street.layout.ts`, so the gate sits where the street's
 * graveyard gate does. Every entry uses a kit key from kitRegistry.ts.
 */

/** z of the iron fence across the yard front, with the gate in its middle. */
export const GATE_Z = 21.4;

/** Yard side fences stand at x = ±`YARD_HALF_WIDTH`; the back fence at z = `YARD_BACK_Z`. */
export const YARD_HALF_WIDTH = 9;
export const YARD_BACK_Z = 37;

/** Player eye position at the start: in the back half of the yard, looking at the gate. */
export const GRAVEYARD_SPAWN: Vec3 = [0, 1.6, 33];

/**
 * Where answer wisps drift: 7 m in front of the spawn (sign text stays readable), between the graves of the
 * yard and short of the gate. Same shape and size as the street's wisp area.
 */
export const GRAVEYARD_WISP_AREA = { x: 0, z: GRAVEYARD_SPAWN[2] - 7, halfWidth: 3.9, halfDepth: 0.5, y: 1.6 } as const;

/** Center of the world parchment: high over the gate, past the wisps. */
export const GRAVEYARD_SCROLL_ANCHOR: Vec3 = [0, 5.6, GATE_Z - 1.5];

/** Where the player center may walk: the yard inside its fences. The controller keeps the capsule inside. */
export const GRAVEYARD_WALK_BOUNDS = {
  minX: -YARD_HALF_WIDTH + 0.5,
  maxX: YARD_HALF_WIDTH - 0.5,
  minZ: GATE_Z + 1,
  maxZ: YARD_BACK_Z - 0.8,
} as const;

/** Every entry must sit inside this box (the yard, the plots and trees outside the fence, the floor out to the fog). */
export const GRAVEYARD_LAYOUT_BOUNDS: LayoutBounds = {
  min: [-30, -1, -24],
  max: [30, 16, 54],
};

/** The yard's floor is flat: stone slabs at y 0, with every prop standing on it. */
const flat = (): number => 0;

/** Where Mortimer's radio stands: on the coffin slab of a grave just ahead and to the left of the spawn. */
export const RADIO_GRAVE = { x: -1.7, z: 30.4, scale: 1.5, rotY: 0.25 } as const;

/** Top of the radio grave (the coffin model is 0.325 m tall at scale 1), where the radio stands. */
export const RADIO_GRAVE_TOP = 0.325 * RADIO_GRAVE.scale;

/** The yard, its fences, graves, candles and trees. Plain layout entries for `parseLayout(.., GRAVEYARD_LAYOUT_BOUNDS)`. */

// ---------------------------------------------------------------------------
// Floor
// ---------------------------------------------------------------------------

/** Slab size: 3 m cells, like the street's base slabs. */
const SLAB_SCALE = 3;
/** The slab model is 0.025 m thick per unit of scale. */
const SLAB_THICK = 0.025 * SLAB_SCALE;

/** Stone slabs, top at y 0, from the fog behind the yard out past the gate. */
function floorEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (let z = 49.5; z > -22; z -= SLAB_SCALE) {
    for (let x = -24; x <= 24; x += SLAB_SCALE) out.push(entry('cobble_road', x, -SLAB_THICK, z, 0, SLAB_SCALE));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fences, the gate and its pillars
// ---------------------------------------------------------------------------

/** Panel length of the yard fence: 2.4 m, so the fence stands about 2.1 m tall (the model is 0.879 m at scale 1). */
const FENCE_SCALE = 2.4;
/** The gate panel: 4 m wide and 3 m tall, a head taller than the fence. */
const GATE_SCALE = 4;
/** Stone pillars at both sides of the gate. */
const PILLAR_SCALE = 3.2;
const PILLAR_X = GATE_SCALE / 2 + PILLAR_SCALE / 2;

function fenceEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  // Front: the gate in the middle, a pillar at each side, then fence out to the yard corners.
  out.push(...fenceRun(-GATE_SCALE / 2, GATE_Z, GATE_SCALE / 2, GATE_Z, GATE_SCALE, 0, [], flat));
  const outer = PILLAR_X + PILLAR_SCALE / 2;
  out.push(...fenceRun(-YARD_HALF_WIDTH, GATE_Z, -outer, GATE_Z, FENCE_SCALE, -1, [], flat));
  out.push(...fenceRun(outer, GATE_Z, YARD_HALF_WIDTH, GATE_Z, FENCE_SCALE, -1, [1], flat));
  for (const side of [-1, 1]) out.push(prop('fence_column', side * PILLAR_X, GATE_Z, 0, PILLAR_SCALE, 0));
  // Sides and back: one broken panel each, so the fence looks old.
  out.push(...fenceRun(-YARD_HALF_WIDTH, GATE_Z, -YARD_HALF_WIDTH, YARD_BACK_Z, FENCE_SCALE, -1, [4], flat));
  out.push(...fenceRun(YARD_HALF_WIDTH, GATE_Z, YARD_HALF_WIDTH, YARD_BACK_Z, FENCE_SCALE, -1, [2], flat));
  out.push(...fenceRun(-YARD_HALF_WIDTH, YARD_BACK_Z, YARD_HALF_WIDTH, YARD_BACK_Z, FENCE_SCALE, -1, [3], flat));
  return out;
}

// ---------------------------------------------------------------------------
// Graves, pumpkins and candles
// ---------------------------------------------------------------------------

/** [kit, x, z, scale, turn]: gravestones, in rows from the gate back to the fence. */
type Placed = readonly [KitKey, number, number, number, number];

/** Graves inside the yard, beyond the ones `graveyardEntries` places at z 23 to 28. */
const YARD_GRAVES: readonly Placed[] = [
  ['grave_wide', -7.2, 23.4, 1.5, 0.1],
  ['grave_bevel', 6.2, 23.2, 1.6, -0.1],
  ['grave_round', 5.6, 26.0, 1.6, 0.08],
  ['grave_cross', 7.4, 26.8, 1.5, -0.12],
  ['grave_broken', -7.6, 26.4, 1.7, 0.2],
  ['grave_bevel', -5.0, 29.2, 1.6, -0.05],
  ['grave_cross', 3.6, 29.6, 1.5, 0.1],
  ['grave_wide', 6.0, 30.4, 1.5, -0.1],
  ['grave_round', -7.4, 31.2, 1.6, 0.12],
  ['grave_broken', 2.4, 32.4, 1.6, -0.2],
  ['grave_cross', -4.6, 33.4, 1.5, 0.05],
  ['grave_round', -2.2, 33.9, 1.6, -0.1],
  ['grave_bevel', 7.2, 33.6, 1.6, 0.1],
  ['grave_wide', -2.0, 35.6, 1.5, -0.08],
  ['grave_round', 3.8, 35.4, 1.6, 0.1],
  ['grave_cross', -7.6, 35.2, 1.5, 0.06],
  ['grave_mound', 7.8, 36.0, 0.55, 0.3],
  ['grave_mound', -6.2, 28.6, 0.55, -0.2],
];

/** Graves outside the fence, seen through the bars: the street plot's mirror on the right, and rows beyond the gate. */
const OUTSIDE_GRAVES: readonly Placed[] = [
  ['grave_round', 5.6, 19.0, 1.7, 0.2],
  ['grave_cross', 7.2, 17.4, 1.5, -0.1],
  ['grave_wide', 4.8, 15.8, 1.6, 0.1],
  ['grave_bevel', 8.0, 14.2, 1.6, -0.2],
  ['grave_broken', 5.6, 12.4, 1.7, 0.1],
  ['grave_cross', -1.8, 17.2, 1.5, 0.05],
  ['grave_round', 1.6, 15.6, 1.6, -0.1],
  ['grave_wide', -2.6, 13.6, 1.5, 0.1],
  ['grave_bevel', 2.4, 11.4, 1.6, 0.1],
  ['grave_cross', -5.2, 9.8, 1.5, -0.1],
  ['grave_round', 6.6, 8.6, 1.6, 0.2],
  ['grave_wide', -0.4, 8.4, 1.5, -0.05],
  ['grave_broken', -7.4, 6.6, 1.7, 0.1],
  ['grave_cross', 3.8, 5.4, 1.5, 0.1],
  ['grave_bevel', -3.4, 4.0, 1.6, -0.1],
];

/** Candle clusters: the light pools of the yard, 8.5 to 10.8 m apart (the one at the gate comes from `graveyardEntries`). */
export const GRAVEYARD_CANDLES: readonly (readonly [number, number])[] = [
  [-3.0, 30.8],
  [6.5, 27.5],
  [6.5, 36.0],
];

function dressingEntries(): LayoutEntry[] {
  const out: LayoutEntry[] = [];
  for (const [kit, x, z, scale, turn] of [...YARD_GRAVES, ...OUTSIDE_GRAVES]) out.push(prop(kit, x, z, turn, scale, 0));
  // Mortimer's grave: a coffin slab, with a candle beside it. The radio itself is code made (radioProp.ts).
  out.push(prop('coffin', RADIO_GRAVE.x, RADIO_GRAVE.z, RADIO_GRAVE.rotY, RADIO_GRAVE.scale, 0));
  for (const [x, z] of GRAVEYARD_CANDLES) out.push(prop('candle_cluster', x, z, 0.3, 0.8, 0));
  // Jack o' lanterns inside the gate pillars, and a few pumpkins among the graves.
  out.push(prop('pumpkin_jack', -PILLAR_X + 0.2, GATE_Z + 1.3, 0.5, 0.45, 0));
  out.push(prop('pumpkin_jack', PILLAR_X - 0.2, GATE_Z + 1.3, -0.5, 0.45, 0));
  out.push(prop('pumpkin', -4.2, 24.6, 0.4, 0.5, 0));
  out.push(prop('pumpkin_small', 4.2, 25.2, 1.2, 0.55, 0));
  out.push(prop('pumpkin', 5.0, 33.0, 0.8, 0.5, 0));
  out.push(prop('pumpkin_small', -6.0, 34.2, 2.0, 0.55, 0));
  out.push(prop('pumpkin', -2.8, 28.0, 2.4, 0.5, 0));
  out.push(prop('pumpkin_small', 0.4, 30.6, 0.3, 0.55, 0));
  return out;
}

// ---------------------------------------------------------------------------
// Bare trees: tapering stacks of Kenney trunk sections
// ---------------------------------------------------------------------------

/** Steepest lean of one section (the layout parser allows 15 degrees). */
const MAX_LEAN = 0.25;

/**
 * One crooked limb: sections of `tree_trunk_long` (1 m tall at scale 1) stacked along their own axes, each a
 * little smaller than the one below and leaning a little differently, so the limb tapers and bends. Sections
 * overlap by 8% so the joints stay closed. Returns the entries and where the limb ends.
 */
function limb(
  random: () => number,
  from: Vec3,
  sections: readonly number[],
  lean: number,
  bearing: number,
): { entries: LayoutEntry[]; top: Vec3 } {
  const entries: LayoutEntry[] = [];
  let [x, y, z] = from;
  let turn = bearing;
  sections.forEach((scale, i) => {
    // A limb leans out, and each section wobbles around that lean.
    const tilt = Math.min(MAX_LEAN, Math.max(0.03, lean + (random() - 0.5) * 0.14));
    if (i > 0) turn += (random() - 0.5) * 1.6;
    entries.push(entry('tree_trunk_long', x, y, z, turn, scale, tilt));
    // The section's own up axis: Rz(tilt) tips +Y toward -X, then Ry(turn) swings that around.
    const reach = scale * 0.92;
    x += -Math.sin(tilt) * Math.cos(turn) * reach;
    y += Math.cos(tilt) * reach;
    z += Math.sin(tilt) * Math.sin(turn) * reach;
  });
  return { entries, top: [x, y, z] };
}

/**
 * A bare tree: a trunk of three sections that forks into two crooked limbs, and each limb forks again
 * into a short twig. `size` scales the whole tree (1 is about 9 m tall).
 */
function bareTree(x: number, z: number, seed: number, size = 1): LayoutEntry[] {
  const random = rng(seed);
  const s = (n: number): number => Math.round(n * size * 100) / 100;
  const trunk = limb(random, [x, 0, z], [s(2.4), s(2.0), s(1.7)], 0.08, random() * Math.PI * 2);
  const out = [...trunk.entries];
  const spread = 1.2 + random() * 0.8;
  const bearing = random() * Math.PI * 2;
  [bearing, bearing + Math.PI * (0.8 + random() * 0.4)].forEach((b, i) => {
    const main = limb(random, trunk.top, [s(1.5), s(1.2), s(0.95), s(0.75)], 0.22, b);
    out.push(...main.entries);
    const twig = limb(random, main.top, [s(0.8), s(0.6), s(0.45)], 0.24, b + (i === 0 ? 1 : -1) * spread);
    out.push(...twig.entries);
  });
  return out;
}

/** Trees behind and beside the yard. They stay out of the lane between the gate and the moon (|x| under 4 near the gate). */
const TREES: readonly (readonly [number, number, number, number])[] = [
  // x, z, seed, size
  [-12.5, 18.0, 11, 1.15],
  [-8.5, 7.0, 23, 1.0],
  [9.5, 10.5, 37, 1.1],
  [14.0, 20.0, 41, 1.2],
  [-14.5, 30.0, 53, 1.1],
  [13.0, 33.0, 67, 1.0],
  [-13.0, 42.0, 71, 1.0],
  [6.5, -3.0, 83, 1.15],
  [-6.0, -6.0, 97, 1.2],
];

function treeEntries(): LayoutEntry[] {
  return TREES.flatMap(([x, z, seed, size]) => bareTree(x, z, seed, size));
}

// ---------------------------------------------------------------------------
// The layout
// ---------------------------------------------------------------------------

/**
 * The Graveyard Gate, as plain layout entries. The street's graveyard supplies the plot of graves outside the
 * fence on the left, the graves and the candle inside the gate, and its pumpkins. Its own low gate fence and
 * stone yard walls are left out: this yard has a tall gate and iron fences all round.
 */
export const GRAVEYARD_LAYOUT: readonly LayoutEntry[] = [
  ...floorEntries(),
  ...graveyardEntries({ ground: flat, gateFence: false, yardWalls: false }),
  ...fenceEntries(),
  ...dressingEntries(),
  ...treeEntries(),
];
