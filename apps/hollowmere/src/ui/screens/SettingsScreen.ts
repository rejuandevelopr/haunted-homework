import { SENSITIVITY_MAX, SENSITIVITY_MIN, withSetting, type Settings } from '../../rules/settings';
import { createPanel, createPlankButton, createScreenRoot, focusFirst } from './screenDom';

export interface SettingsScreenOptions {
  /** The settings to show. */
  readonly settings: Settings;
  /** Where "Back" goes: the title screen shows the street behind it, the pause menu a dark veil. */
  readonly origin: 'title' | 'paused';
  /** Called on every change with the new settings, so the caller can save them at once (requirement 4.7). */
  readonly onChange: (settings: Settings) => void;
  readonly onBack: () => void;
}

export interface SettingsScreen {
  readonly root: HTMLElement;
  dispose(): void;
}

const SENSITIVITY_STEP = 0.05;

/** "1.25x" for a sensitivity of 1.25. */
export function formatSensitivity(value: number): string {
  return `${value.toFixed(2)}x`;
}

/**
 * The settings screen (requirement 4.7): mouse sensitivity from 0.25x to 3x, the "High contrast answer signs"
 * switch and "Back". Every change goes to `onChange` at once.
 */
export function showSettingsScreen(parent: HTMLElement, options: SettingsScreenOptions): SettingsScreen {
  let current = options.settings;
  const root = createScreenRoot(options.origin === 'title' ? 'hlk-screen-title-settings' : 'hlk-screen-overlay');
  const { panel } = createPanel('hlk-settings-title', 'Settings');

  const sensitivityRow = document.createElement('div');
  sensitivityRow.className = 'hlk-row';
  const sensitivityLabel = document.createElement('label');
  sensitivityLabel.className = 'hlk-row-label';
  sensitivityLabel.htmlFor = 'hlk-sensitivity';
  sensitivityLabel.textContent = 'Mouse sensitivity';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'hlk-sensitivity';
  slider.className = 'hlk-slider';
  slider.min = String(SENSITIVITY_MIN);
  slider.max = String(SENSITIVITY_MAX);
  slider.step = String(SENSITIVITY_STEP);
  slider.value = String(current.sensitivity);
  const output = document.createElement('output');
  output.className = 'hlk-slider-value';
  output.htmlFor = 'hlk-sensitivity';
  output.textContent = formatSensitivity(current.sensitivity);
  slider.addEventListener('input', () => {
    current = withSetting(current, 'sensitivity', slider.valueAsNumber);
    output.textContent = formatSensitivity(current.sensitivity);
    options.onChange(current);
  });
  sensitivityRow.append(sensitivityLabel, slider, output);

  const contrastRow = document.createElement('div');
  contrastRow.className = 'hlk-row';
  const contrastLabel = document.createElement('span');
  contrastLabel.className = 'hlk-row-label';
  contrastLabel.id = 'hlk-contrast-label';
  contrastLabel.textContent = 'High contrast answer signs';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'hlk-switch';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-labelledby', 'hlk-contrast-label');
  const syncToggle = (): void => {
    toggle.setAttribute('aria-checked', String(current.highContrast));
    toggle.textContent = current.highContrast ? 'On' : 'Off';
  };
  syncToggle();
  toggle.addEventListener('click', () => {
    current = withSetting(current, 'highContrast', !current.highContrast);
    syncToggle();
    options.onChange(current);
  });
  contrastRow.append(contrastLabel, toggle);

  const back = createPlankButton('Back', options.onBack);
  panel.append(sensitivityRow, contrastRow, back);
  root.append(panel);
  parent.appendChild(root);
  focusFirst(root);
  return { root, dispose: () => root.remove() };
}
