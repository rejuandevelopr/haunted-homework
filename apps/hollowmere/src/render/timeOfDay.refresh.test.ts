import { describe, expect, it } from 'vitest';
import { Box3, FogExp2, HemisphereLight, Vector3 } from 'three';
import { createKeyLight } from './lighting';
import { createSkyUniforms } from './skySettings';
import { TimeOfDay } from './timeOfDay';

function setup() {
  const targets = {
    sky: { uniforms: createSkyUniforms() },
    fog: new FogExp2(0x000000),
    hemisphere: new HemisphereLight(),
    keyLight: createKeyLight(),
    shadowArea: new Box3(new Vector3(-10, 0, -10), new Vector3(10, 3, 10)),
  };
  return { targets, timeOfDay: new TimeOfDay(targets, 0.4) };
}

describe('TimeOfDay.refresh', () => {
  it('refits the shadow frustum to a new shadow area, which set() with the same value does not', () => {
    const { targets, timeOfDay } = setup();
    const camera = targets.keyLight.shadow.camera;
    const before = camera.right - camera.left;

    targets.shadowArea.set(new Vector3(-60, 0, -60), new Vector3(60, 8, 60));
    timeOfDay.set(0.4);
    expect(camera.right - camera.left).toBe(before);

    timeOfDay.refresh();
    expect(camera.right - camera.left).toBeGreaterThan(before);
  });

  it('keeps the value and the applied look', () => {
    const { targets, timeOfDay } = setup();
    const intensity = targets.keyLight.intensity;
    const fogDensity = targets.fog.density;
    timeOfDay.refresh();
    expect(timeOfDay.value).toBe(0.4);
    expect(targets.keyLight.intensity).toBe(intensity);
    expect(targets.fog.density).toBe(fogDensity);
  });
});
