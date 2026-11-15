import type { OutlineSettings } from './postSettings';

/**
 * CPU copy of the edge math in the `InkOutlineEffect` shader, so the thresholds can
 * be unit tested without WebGL. Keep the two in sync when either changes.
 */

export type Vec3 = readonly [number, number, number];

/** One sample: view distance in meters (positive) and the unit view space normal. */
export interface InkTap {
  z: number;
  n: Vec3;
}

/** The five taps the shader reads: center, then left, right, down, up at `sampleRadius`. */
export interface InkTaps {
  c: InkTap;
  l: InkTap;
  r: InkTap;
  d: InkTap;
  u: InkTap;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Second difference of 1/z relative to the center's 1/z. Zero on any plane. */
export function depthEdgeMeasure({ c, l, r, d, u }: InkTaps): number {
  const wc = 1 / c.z;
  const lapX = Math.abs(1 / l.z + 1 / r.z - 2 * wc);
  const lapY = Math.abs(1 / d.z + 1 / u.z - 2 * wc);
  return Math.max(lapX, lapY) / wc;
}

/** Largest 1 - dot(center normal, neighbour normal). */
export function normalEdgeMeasure({ c, l, r, d, u }: InkTaps): number {
  return Math.max(1 - dot(c.n, l.n), 1 - dot(c.n, r.n), 1 - dot(c.n, d.n), 1 - dot(c.n, u.n));
}

/** 0 to 1: how much the taps sit on the ground (any tap facing up past `groundNormalMin`). */
export function groundWeight({ c, l, r, d, u }: InkTaps, up: Vec3, groundNormalMin: number): number {
  const upMax = Math.max(dot(c.n, up), dot(l.n, up), dot(r.n, up), dot(d.n, up), dot(u.n, up));
  return smoothstep(groundNormalMin - 0.05, groundNormalMin, upMax);
}

/**
 * Ink coverage from 0 (no line) to 1 (full line), the same as the shader's `edge`.
 * `up` is world up in view space (the shader's `viewUp`).
 */
export function inkEdgeStrength(taps: InkTaps, settings: OutlineSettings, up: Vec3 = [0, 1, 0]): number {
  const nearest = Math.min(taps.c.z, taps.l.z, taps.r.z, taps.d.z, taps.u.z);
  const far = smoothstep(settings.detailFadeStart, settings.detailFadeEnd, nearest);
  const groundFar =
    smoothstep(settings.groundFadeStart, settings.groundFadeEnd, nearest) * groundWeight(taps, up, settings.groundNormalMin);
  const detailT = settings.depthThreshold * (1 - far) + settings.depthThresholdFar * far;
  const groundT = Math.max(detailT, settings.groundDepthThreshold);
  const depthT = detailT * (1 - groundFar) + groundT * groundFar;
  const edge = Math.max(
    smoothstep(depthT, depthT * 2, depthEdgeMeasure(taps)),
    smoothstep(settings.normalThreshold, settings.normalThreshold * 1.5, normalEdgeMeasure(taps)) * (1 - far) * (1 - groundFar),
  );
  return edge * (1 - smoothstep(settings.fadeStart, settings.fadeEnd, nearest));
}
