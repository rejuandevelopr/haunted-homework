import { createBrand, createScreenRoot } from './screenDom';

export interface LoadingScreen {
  readonly root: HTMLElement;
  dispose(): void;
}

const CANDLES = 3;

/** The candle loader with "Summoning the town...". Shown until the pack and the town are ready. */
export function showLoadingScreen(parent: HTMLElement = document.body): LoadingScreen {
  const root = createScreenRoot('hlk-screen-loading');
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');

  const candles = document.createElement('div');
  candles.className = 'hlk-candles';
  candles.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < CANDLES; i++) {
    const candle = document.createElement('div');
    candle.className = 'hlk-candle';
    candle.style.setProperty('--hlk-candle-index', String(i));
    const flame = document.createElement('div');
    flame.className = 'hlk-candle-flame';
    const body = document.createElement('div');
    body.className = 'hlk-candle-body';
    candle.append(flame, body);
    candles.append(candle);
  }

  const label = document.createElement('p');
  label.className = 'hlk-loading-label';
  label.textContent = 'Summoning the town...';

  root.append(createBrand(), candles, label);
  parent.appendChild(root);
  return { root, dispose: () => root.remove() };
}
