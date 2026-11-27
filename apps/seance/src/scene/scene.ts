// The Ghost Flashlight scene: a pitch dark old room drawn in CSS and SVG, and a flashlight beam.
// The beam is a radial CSS mask on two layers (the faint room and the wall with the answers), so it reveals only what
// it touches. The darkness is visual only: every answer is real text in the page. "Lights on" lifts the masks.
import type { Point } from '../board/boardModel';
import { el } from '../ui/dom';

/** Sixteen specks of dust, spread without randomness so the room looks the same every time. */
function dustMarkup(): string {
  const specks: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    const left = (i * 37) % 97 + 1;
    const top = ((i * 53) % 83) + 6;
    const size = 2 + (i % 3);
    const seconds = 9 + (i % 5) * 2;
    specks.push(
      `<span class="sn-dust" style="left:${left}%;top:${top}%;width:${size}px;height:${size}px;animation-duration:${seconds}s;animation-delay:-${(i * 1.7).toFixed(1)}s"></span>`,
    );
  }
  return specks.join('');
}

/** The room: wallpaper, a cobweb, a window, a door, floorboards and dust. All decoration. */
const ROOM = `
<div class="sn-wallpaper"></div>
<svg class="sn-cobweb" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  <path d="M0 0 L100 62 M0 0 L74 90 M0 0 L38 100 M0 0 L100 24" />
  <path d="M0 26 Q20 22 24 0 M0 50 Q36 42 48 0 M0 76 Q52 62 74 0" />
</svg>
<div class="sn-window"><i></i></div>
<div class="sn-door"><i></i></div>
<div class="sn-floor"></div>
${dustMarkup()}`;

const BULB = `
<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z M9.5 18.5h5 M10.5 21h3" />
</svg>`;

/** The scene and its layers. Screens put their content into the layers. */
export interface Scene {
  readonly root: HTMLElement;
  /** Under the wall text, not hidden by the beam: the friendly ghost and the dust puff. */
  readonly ghosts: HTMLElement;
  /** Seen only inside the beam: the answers, and the title. */
  readonly wall: HTMLElement;
  /** Always readable, in its own dim light: the question and the spirit's line. */
  readonly top: HTMLElement;
  /** Always readable and clickable: cards, buttons and the answer field. */
  readonly front: HTMLElement;
  /** The "Lights on" toggle in the corner. */
  readonly lights: HTMLButtonElement;
  /** `true` while the beam follows the pointer or a finger, `false` while the keyboard steers it. */
  pointerActive(): boolean;
  /** Clears every layer for the next screen. The room, the beam and the "Lights on" choice stay. */
  reset(): void;
  /** Aims the beam at a place on the screen, in percent. */
  beamToPct(point: Point): void;
  /** Aims the beam at the middle of an element. */
  beamToElement(target: Element): void;
  /** Lights the whole room for a screen that must be easy to read (results, messages). Hides the toggle. */
  setForced(forced: boolean): void;
}

/** Builds the scene into `host`. */
export function createScene(host: HTMLElement): Scene {
  const root = el('main', 'sn-scene');
  const room = el('div', 'sn-room');
  room.setAttribute('aria-hidden', 'true');
  room.insertAdjacentHTML('afterbegin', ROOM);
  const tint = el('div', 'sn-tint');
  tint.setAttribute('aria-hidden', 'true');
  const ghosts = el('div', 'sn-ghosts');
  ghosts.setAttribute('aria-hidden', 'true');
  const wall = el('div', 'sn-wall');
  const top = el('div', 'sn-top');
  const front = el('div', 'sn-front');
  const lights = el('button', 'sn-lights');
  lights.type = 'button';
  lights.setAttribute('aria-pressed', 'false');
  lights.insertAdjacentHTML('afterbegin', BULB);
  lights.append(el('span', undefined, 'Lights on'));
  root.append(room, tint, ghosts, wall, top, front, lights);
  host.replaceChildren(root);

  let pointer = false;

  function setBeam(x: number, y: number): void {
    root.style.setProperty('--bx', `${x.toFixed(0)}px`);
    root.style.setProperty('--by', `${y.toFixed(0)}px`);
  }
  function setPointer(active: boolean): void {
    pointer = active;
    root.classList.toggle('is-pointer', active);
  }
  function beamToPct(point: Point): void {
    setBeam((point.x / 100) * root.clientWidth, (point.y / 100) * root.clientHeight);
  }
  function beamToElement(target: Element): void {
    const box = target.getBoundingClientRect();
    setBeam(box.left + box.width / 2, box.top + box.height / 2);
  }

  // A mouse or a finger steers the beam. Any key hands the steering back to the keyboard.
  const follow = (event: PointerEvent): void => {
    setPointer(true);
    setBeam(event.clientX, event.clientY);
  };
  root.addEventListener('pointermove', follow);
  root.addEventListener('pointerdown', follow);
  root.addEventListener('keydown', () => setPointer(false), true);
  // Tab (or a script) moves focus: the beam goes to the focused thing, so it is always lit.
  root.addEventListener('focusin', (event) => {
    if (!pointer && event.target instanceof Element && event.target !== lights) beamToElement(event.target);
  });

  lights.addEventListener('click', () => {
    const on = !root.classList.contains('is-lit');
    root.classList.toggle('is-lit', on);
    lights.setAttribute('aria-pressed', String(on));
  });

  setBeam(window.innerWidth / 2, window.innerHeight * 0.55);

  return {
    root,
    ghosts,
    wall,
    top,
    front,
    lights,
    pointerActive: () => pointer,
    reset() {
      for (const layer of [ghosts, wall, top, front]) {
        layer.replaceChildren();
        layer.inert = false;
      }
      lights.inert = false;
      delete root.dataset.phase;
      root.classList.remove('is-forced');
      lights.hidden = false;
      // A mouse or finger keeps its beam between screens. The keyboard starts again from the middle.
      if (!pointer) setBeam(window.innerWidth / 2, window.innerHeight * 0.55);
    },
    beamToPct,
    beamToElement,
    setForced(forced) {
      root.classList.toggle('is-forced', forced);
      lights.hidden = forced;
    },
  };
}
