// Pure: the timers of the hit feedback (requirements 24.1, 24.8, design 10.3). Per frame, in place, real time,
// so the slow motion behind an explanation card does not stretch a flash.
//
//   hit flash   0.1 s  the shot target is drawn white (the views write it through their instance color)
//   hit marker  0.15 s a cross at the crosshair, for any shot that hits something
//   wax flash   0.4 s  the candle bar flashes when wax is lost
//
// One target flashes at a time: a shot is at least 0.3 s after the one before (`blaster.SHOT_INTERVAL_SECONDS`),
// and a new flash replaces a running one (the caller puts the old target back first).

export const HIT_FLASH_SECONDS = 0.1;
export const HIT_MARKER_SECONDS = 0.15;
export const WAX_FLASH_SECONDS = 0.4;

/**
 * The palette token a flashed target is drawn in. `bone` is the lightest token a character may use (art-style.md:
 * `moonlight` is never a surface color), so the flash is a warm white.
 */
export const HIT_FLASH_TOKEN = 'bone' as const;

/** What `step` reports (a bit set). */
export const FeedbackStep = { None: 0, FlashEnded: 1 } as const;

export interface HitFeedback {
  /** The target that flashes: its `TargetKind` and its `ref`. Meaningful while `flashLeft` is above 0. */
  flashKind: number;
  flashRef: number;
  /** Real seconds left of the target flash, the hit marker and the candle bar flash. 0 when off. */
  flashLeft: number;
  markerLeft: number;
  waxLeft: number;
}

export function createHitFeedback(): HitFeedback {
  return { flashKind: 0, flashRef: 0, flashLeft: 0, markerLeft: 0, waxLeft: 0 };
}

/** A shot hit something: the hit marker shows for `HIT_MARKER_SECONDS` (it restarts when already showing). */
export function markHit(f: HitFeedback): void {
  f.markerLeft = HIT_MARKER_SECONDS;
}

/** Starts the white flash of target (`kind`, `ref`) for `HIT_FLASH_SECONDS`. A running flash is replaced. */
export function startFlash(f: HitFeedback, kind: number, ref: number): void {
  f.flashKind = kind;
  f.flashRef = ref;
  f.flashLeft = HIT_FLASH_SECONDS;
}

/** Wax was lost: the candle bar flashes for `WAX_FLASH_SECONDS` (it restarts when already flashing). */
export function startWaxFlash(f: HitFeedback): void {
  f.waxLeft = WAX_FLASH_SECONDS;
}

/** True while the target flash runs. */
export function flashing(f: HitFeedback): boolean {
  return f.flashLeft > 0;
}

/** Everything off at once (a new run, back to the title). The caller puts a flashing target back first. */
export function reset(f: HitFeedback): void {
  f.flashLeft = 0;
  f.markerLeft = 0;
  f.waxLeft = 0;
}

/**
 * Counts the timers down with the real frame delta. Returns `FeedbackStep.FlashEnded` on the step in which the
 * target flash ran out, so the caller can put that target back to its own color. Allocation free.
 */
export function step(f: HitFeedback, realDt: number): number {
  if (!(realDt > 0)) return FeedbackStep.None;
  let flags: number = FeedbackStep.None;
  if (f.flashLeft > 0) {
    f.flashLeft -= realDt;
    if (f.flashLeft <= 0) {
      f.flashLeft = 0;
      flags |= FeedbackStep.FlashEnded;
    }
  }
  if (f.markerLeft > 0) {
    f.markerLeft -= realDt;
    if (f.markerLeft < 0) f.markerLeft = 0;
  }
  if (f.waxLeft > 0) {
    f.waxLeft -= realDt;
    if (f.waxLeft < 0) f.waxLeft = 0;
  }
  return flags;
}
