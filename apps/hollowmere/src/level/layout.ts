import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { KIT_BOUNDS } from './kitBounds';
import { getKitEntry, isKitKey, type KitCategory, type KitKey } from './kitRegistry';

/**
 * Level layout format (design.md, Layout format). The same plain JSON shape the AI
 * level builder will produce later, so every layout goes through `parseLayout`.
 *
 * Rotation: `rotY` turns the model around the vertical axis. `rotZ` (optional)
 * tilts it around its own Z axis first, which is how crooked walls lean. The
 * full rotation is Ry(rotY) * Rz(rotZ). Angles are in radians.
 */
export type Vec3 = readonly [number, number, number];

export interface LayoutEntry {
  kit: string;
  pos: Vec3;
  rotY: number;
  rotZ?: number;
  scale?: number;
}

/** A validated entry: known kit key, finite numbers, inside the layout bounds. */
export interface PlacedEntry {
  readonly kit: KitKey;
  readonly pos: Vec3;
  readonly rotY: number;
  readonly rotZ: number;
  readonly scale: number;
}

/** Axis aligned box, in meters. */
export interface LayoutBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

/** Uniform scale limits. Kit models range from 0.5 m props to 1 m building modules. */
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 10;
/** Largest tilt allowed: a lean, not a fall. */
export const MAX_TILT = Math.PI / 12;

/** Static level layouts hold scenery only. Characters and clips are spawned by code. */
const STATIC_CATEGORIES: readonly KitCategory[] = ['building', 'ground', 'prop', 'light'];

export class LayoutError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    const shown = issues.slice(0, 10).join('\n  ');
    const more = issues.length > 10 ? `\n  ...and ${issues.length - 10} more` : '';
    super(`Invalid layout (${issues.length} issue${issues.length === 1 ? '' : 's'}):\n  ${shown}${more}`);
    this.name = 'LayoutError';
    this.issues = issues;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isVec3(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);
}

export function insideBounds(pos: Vec3, bounds: LayoutBounds): boolean {
  return pos.every((v, axis) => v >= bounds.min[axis]! && v <= bounds.max[axis]!);
}

/** Validates one entry. Returns the placed entry, or pushes issues and returns null. */
function parseEntry(raw: unknown, index: number, bounds: LayoutBounds, issues: string[]): PlacedEntry | null {
  const at = `entry ${index}`;
  if (!isRecord(raw)) {
    issues.push(`${at}: must be an object`);
    return null;
  }
  const before = issues.length;
  const { kit, pos, rotY, rotZ, scale } = raw;

  if (typeof kit !== 'string' || !isKitKey(kit)) {
    issues.push(`${at}: unknown kit key ${JSON.stringify(kit)}`);
  } else if (!STATIC_CATEGORIES.includes(getKitEntry(kit).category)) {
    issues.push(`${at}: kit "${kit}" is a ${getKitEntry(kit).category} and cannot be placed in a static layout`);
  }
  if (!isVec3(pos)) {
    issues.push(`${at}: pos must be [x, y, z] with finite numbers`);
  } else if (!insideBounds(pos, bounds)) {
    issues.push(`${at}: pos [${pos.join(', ')}] is outside the layout bounds`);
  }
  if (!isFiniteNumber(rotY)) issues.push(`${at}: rotY must be a finite number (radians)`);
  if (rotZ !== undefined && !(isFiniteNumber(rotZ) && Math.abs(rotZ) <= MAX_TILT)) {
    issues.push(`${at}: rotZ must be a finite number within ±${MAX_TILT.toFixed(3)} radians`);
  }
  if (scale !== undefined && !(isFiniteNumber(scale) && scale >= MIN_SCALE && scale <= MAX_SCALE)) {
    issues.push(`${at}: scale must be a number from ${MIN_SCALE} to ${MAX_SCALE}`);
  }
  if (issues.length > before) return null;

  return {
    kit: kit as KitKey,
    pos: [...(pos as Vec3)] as Vec3,
    rotY: rotY as number,
    rotZ: (rotZ as number | undefined) ?? 0,
    scale: (scale as number | undefined) ?? 1,
  };
}

/**
 * Validates a whole layout. Throws a `LayoutError` listing every issue, so a bad
 * (for example AI generated) layout never reaches the scene builder.
 */
export function parseLayout(raw: unknown, bounds: LayoutBounds): PlacedEntry[] {
  if (!Array.isArray(raw)) throw new LayoutError(['layout must be an array of entries']);
  const issues: string[] = [];
  const placed: PlacedEntry[] = [];
  raw.forEach((entry, index) => {
    const result = parseEntry(entry, index, bounds, issues);
    if (result) placed.push(result);
  });
  if (issues.length > 0) throw new LayoutError(issues);
  return placed;
}

const _euler = new Euler(0, 0, 0, 'YZX');
const _quat = new Quaternion();
const _pos = new Vector3();
const _scale = new Vector3();

/** Writes the world matrix of an entry into `target`: T(pos) * Ry(rotY) * Rz(rotZ) * S(scale). */
export function entryMatrix(entry: PlacedEntry, target: Matrix4 = new Matrix4()): Matrix4 {
  _euler.set(0, entry.rotY, entry.rotZ, 'YZX');
  _quat.setFromEuler(_euler);
  _pos.set(entry.pos[0], entry.pos[1], entry.pos[2]);
  _scale.setScalar(entry.scale);
  return target.compose(_pos, _quat, _scale);
}

/** World space axis aligned extent of an entry, in meters. x and z make its ground footprint. */
export interface Footprint {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const _corner = new Vector3();
const _matrix = new Matrix4();

/** World space extent of an entry (its measured model bounds turned, tilted and scaled). */
export function entryFootprint(entry: PlacedEntry): Footprint {
  const { min, max } = KIT_BOUNDS[entry.kit];
  entryMatrix(entry, _matrix);
  const fp: Footprint = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let i = 0; i < 8; i += 1) {
    _corner.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]).applyMatrix4(_matrix);
    fp.minX = Math.min(fp.minX, _corner.x);
    fp.maxX = Math.max(fp.maxX, _corner.x);
    fp.minY = Math.min(fp.minY, _corner.y);
    fp.maxY = Math.max(fp.maxY, _corner.y);
    fp.minZ = Math.min(fp.minZ, _corner.z);
    fp.maxZ = Math.max(fp.maxZ, _corner.z);
  }
  return fp;
}

/** A rectangle on the ground plane. */
export interface FloorRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface EmptyFloorOptions {
  /** Side of the square that must never be empty, in meters. Default 4 (art-style.md). */
  size?: number;
  /** Grid step for the square's corner, in meters. Default 0.25. */
  step?: number;
  /** Only entries that reach below this height (meters) stand on the floor. Default 0.5. */
  floorHeight?: number;
}

/**
 * Art-style.md composition rule: no empty floor area of `size` by `size` meters.
 * Slides the square over `floor` and returns the first spot where no ground level
 * entry (anything but ground tiles, reaching below `floorHeight`) overlaps it, or
 * null if every spot holds something. Footprints are bounding boxes.
 */
export function findEmptyFloor(entries: readonly PlacedEntry[], floor: FloorRect, options: EmptyFloorOptions = {}): FloorRect | null {
  const size = options.size ?? 4;
  const step = options.step ?? 0.25;
  const floorHeight = options.floorHeight ?? 0.5;
  const blockers = entries
    .filter((entry) => getKitEntry(entry.kit).category !== 'ground')
    .map(entryFootprint)
    .filter((fp) => fp.minY < floorHeight);

  const eps = 1e-9;
  for (let x = floor.minX; x + size <= floor.maxX + eps; x += step) {
    for (let z = floor.minZ; z + size <= floor.maxZ + eps; z += step) {
      const hit = blockers.some((fp) => fp.minX < x + size && fp.maxX > x && fp.minZ < z + size && fp.maxZ > z);
      if (!hit) return { minX: x, maxX: x + size, minZ: z, maxZ: z + size };
    }
  }
  return null;
}

/** Groups entries by kit key, keeping layout order inside each group. */
export function groupByKit(entries: readonly PlacedEntry[]): Map<KitKey, PlacedEntry[]> {
  const groups = new Map<KitKey, PlacedEntry[]>();
  for (const entry of entries) {
    const group = groups.get(entry.kit);
    if (group) group.push(entry);
    else groups.set(entry.kit, [entry]);
  }
  return groups;
}
