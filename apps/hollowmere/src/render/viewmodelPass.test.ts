import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Scene } from 'three';
import { createViewmodelPass } from './Renderer';

describe('createViewmodelPass', () => {
  it('clears depth only, keeps the street depth for the ink lines and never touches the shadow map', () => {
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const pass = createViewmodelPass(scene, camera);
    expect(pass.clearPass.enabled).toBe(true);
    expect(pass.clearPass.color).toBe(false);
    expect(pass.clearPass.depth).toBe(true);
    expect(pass.clearPass.stencil).toBe(false);
    expect(pass.needsDepthBlit).toBe(false);
    expect(pass.needsSwap).toBe(false);
    expect(pass.ignoreBackground).toBe(true);
    expect(pass.skipShadowMapUpdate).toBe(true);
  });
});
