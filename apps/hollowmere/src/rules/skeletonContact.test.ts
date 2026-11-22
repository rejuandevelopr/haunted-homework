import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS } from '../entities/playerMath';
import {
  MIN_SPAWN_DISTANCE,
  SPAWN_INTERVAL_SECONDS,
  SPAWN_RETRY_SECONDS,
  createDirector,
  farEnough,
  retrySpawn,
  startZone,
  step,
} from './enemyDirector';
import { CONTACT_MARGIN, SKELETON_RADIUS, createBrain, spawn, touchesPlayer } from './skeletonBrain';
import { ZONES } from './zones';

describe('touchesPlayer', () => {
  const reach = SKELETON_RADIUS + PLAYER_RADIUS + CONTACT_MARGIN;

  it('touches under the two radii plus the margin and not at or beyond it', () => {
    const brain = createBrain();
    spawn(brain, 0, 0);
    expect(touchesPlayer(brain, reach - 0.01, 0, PLAYER_RADIUS)).toBe(true);
    expect(touchesPlayer(brain, 0, -(reach - 0.01), PLAYER_RADIUS)).toBe(true);
    expect(touchesPlayer(brain, reach, 0, PLAYER_RADIUS)).toBe(false);
    expect(touchesPlayer(brain, 3, 3, PLAYER_RADIUS)).toBe(false);
  });
});

describe('spawn helpers of the enemy director', () => {
  it('a point is far enough at 12 m and not under it', () => {
    expect(farEnough(0, 0, MIN_SPAWN_DISTANCE, 0)).toBe(true);
    expect(farEnough(0, 0, 0, -(MIN_SPAWN_DISTANCE - 0.01))).toBe(false);
    expect(farEnough(5, 5, 5, 5 + 30)).toBe(true);
  });

  it('a spawn that found no point gives its count back and tries again in half a second', () => {
    const d = createDirector();
    startZone(d, ZONES[1], false);
    expect(step(d, SPAWN_INTERVAL_SECONDS)).toBe(true);
    expect(d.alive).toBe(1);
    retrySpawn(d);
    expect(d.alive).toBe(0);
    expect(d.spawnTimer).toBe(SPAWN_RETRY_SECONDS);
    expect(step(d, SPAWN_RETRY_SECONDS - 0.01)).toBe(false);
    expect(step(d, 0.02)).toBe(true);
    // Nothing alive to give back: stays at 0.
    retrySpawn(createDirector());
  });
});
