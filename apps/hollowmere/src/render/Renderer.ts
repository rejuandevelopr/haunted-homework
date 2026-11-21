import { EffectComposer, EffectPass, NormalPass, RenderPass } from 'postprocessing';
import {
  HalfFloatType,
  NoToneMapping,
  PCFShadowMap,
  SRGBColorSpace,
  UnsignedByteType,
  WebGLRenderer,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { createPostEffects, orderedPostEffects, type PostEffects } from './postEffects';
import { DEFAULT_MAX_PIXEL_RATIO, DEFAULT_POST_SETTINGS, clampPixelRatio, type PostSettings } from './postSettings';

export interface RendererOptions {
  /** Highest pixel ratio to render at. Default 1.5. */
  maxPixelRatio?: number;
  post?: PostSettings;
  /**
   * Drawn into the scene buffer after the normal pass, depth tested against the
   * scene: glowing particles that must not get ink lines (embers).
   */
  overlay?: Scene;
  /**
   * The first person viewmodel (the Lantern Blaster), drawn after the overlay with the depth
   * cleared, so it never clips into a wall. Its pixels keep their color but leave the street's
   * depth for the ink lines (see `createViewmodelPass`).
   */
  viewmodel?: Scene;
}

/**
 * The viewmodel pass: one extra RenderPass that clears depth only (the street's color stays),
 * draws no background and never updates the shadow map. `needsDepthBlit` is off, so the depth
 * the ink outline reads stays the street's: the weapon gets no screen space lines and the street
 * keeps all of its own (the weapon masks itself out through alpha, see `InkOutlineEffect`).
 */
export function createViewmodelPass(viewmodel: Scene, camera: PerspectiveCamera): RenderPass {
  const pass = new RenderPass(viewmodel, camera);
  pass.clearPass.setClearFlags(false, true, false);
  pass.ignoreBackground = true;
  pass.skipShadowMapUpdate = true;
  pass.needsDepthBlit = false;
  return pass;
}

/**
 * WebGLRenderer plus the cel shading post stack:
 * RenderPass -> NormalPass -> overlay RenderPass (optional) -> viewmodel RenderPass (optional, depth cleared)
 * -> EffectPass(outline, bloom, color grade, vignette, tone mapping).
 *
 * The five effects merge into one fullscreen shader. The NormalPass is the one extra
 * scene draw (it feeds the outline crease detection), so the scene draw count roughly
 * doubles, and the shadow map adds one draw per shadow caster. Keep that in mind
 * against the 300 draw call budget.
 */
export class Renderer {
  readonly webgl: WebGLRenderer;
  readonly composer: EffectComposer;
  readonly effects: PostEffects;
  private readonly camera: PerspectiveCamera;
  private readonly maxPixelRatio: number;

  constructor(container: HTMLElement, scene: Scene, camera: PerspectiveCamera, options: RendererOptions = {}) {
    this.camera = camera;
    this.maxPixelRatio = options.maxPixelRatio ?? DEFAULT_MAX_PIXEL_RATIO;

    // The composer renders into its own targets, so the canvas needs no depth,
    // stencil or MSAA. Geometry edges get ink lines, which hide aliasing anyway.
    const webgl = new WebGLRenderer({
      powerPreference: 'high-performance',
      antialias: false,
      stencil: false,
      depth: false,
    });
    // Tone mapping runs as the last post effect, never in the materials.
    webgl.toneMapping = NoToneMapping;
    webgl.outputColorSpace = SRGBColorSpace;
    // Count every draw in a frame (scene + normal pass + post), not just the last pass.
    webgl.info.autoReset = false;
    // One directional shadow map from the key light (art-style.md). Only the RenderPass
    // refreshes it: postprocessing's NormalPass sets skipShadowMapUpdate.
    webgl.shadowMap.enabled = true;
    webgl.shadowMap.type = PCFShadowMap;
    this.webgl = webgl;

    // Half float buffers keep emissive values above 1 so bloom can threshold on them.
    const halfFloat = webgl.extensions.has('EXT_color_buffer_half_float') || webgl.extensions.has('EXT_color_buffer_float');
    this.composer = new EffectComposer(webgl, {
      frameBufferType: halfFloat ? HalfFloatType : UnsignedByteType,
      multisampling: 0,
    });

    const normalPass = new NormalPass(scene, camera);
    this.effects = createPostEffects(normalPass.texture, options.post ?? DEFAULT_POST_SETTINGS, camera);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(normalPass);
    if (options.overlay) {
      const overlayPass = new RenderPass(options.overlay, camera);
      // Keep the scene's color and depth; the overlay only adds to them.
      overlayPass.clearPass.enabled = false;
      overlayPass.ignoreBackground = true;
      overlayPass.skipShadowMapUpdate = true;
      this.composer.addPass(overlayPass);
    }
    if (options.viewmodel) this.composer.addPass(createViewmodelPass(options.viewmodel, camera));
    this.composer.addPass(new EffectPass(camera, ...orderedPostEffects(this.effects)));

    container.appendChild(webgl.domElement);
  }

  get canvas(): HTMLCanvasElement {
    return this.webgl.domElement;
  }

  /** Draw calls in the last frame, across all passes. */
  get drawCalls(): number {
    return this.webgl.info.render.calls;
  }

  /** Resize to a CSS size. Call on window resize; the pixel ratio is re-read each time. */
  resize(width: number, height: number, devicePixelRatio: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.webgl.setPixelRatio(clampPixelRatio(devicePixelRatio, this.maxPixelRatio));
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Renders one frame. Allocation free. */
  render(deltaSeconds: number): void {
    this.webgl.info.reset();
    this.composer.render(deltaSeconds);
  }

  dispose(): void {
    this.composer.dispose();
    this.webgl.dispose();
    this.webgl.domElement.remove();
  }
}
