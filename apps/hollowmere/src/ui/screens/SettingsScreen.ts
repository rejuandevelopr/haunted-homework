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

/** The settings this screen switches on and off. */
type BooleanSettingKey = 'subtitles' | 'highContrast';

/** "1.25x" for a sensitivity of 1.25. */
export function formatSensitivity(value: number): string {
  return `${value.toFixed(2)}x`;
}

/**
 * The settings screen (requirements 4.7, 25.8): mouse sensitivity from 0.25x to 3x, the "Subtitles" switch
 * (on by default), the "High contrast answer signs" switch and "Back". Every change goes to `onChange` at once.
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

  /** A row with a label and an On / Off switch for one boolean setting. Every click goes to `onChange` at once. */
  const switchRow = (labelId: string, label: string, key: BooleanSettingKey): HTMLElement => {
    const row = document.createElement('div');
    row.className = 'hlk-row';
    const labelEl = document.createElement('span');
    labelEl.className = 'hlk-row-label';
    labelEl.id = labelId;
    labelEl.textContent = label;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'hlk-switch';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-labelledby', labelId);
    const sync = (): void => {
      toggle.setAttribute('aria-checked', String(current[key]));
      toggle.textContent = current[key] ? 'On' : 'Off';
    };
    sync();
    toggle.addEventListener('click', () => {
      current = withSetting(current, key, !current[key]);
      sync();
      options.onChange(current);
    });
    row.append(labelEl, toggle);
    return row;
  };
  const subtitlesRow = switchRow('hlk-subtitles-label', 'Subtitles', 'subtitles');
  const contrastRow = switchRow('hlk-contrast-label', 'High contrast answer signs', 'highContrast');

  const back = createPlankButton('Back', options.onBack);
  panel.append(sensitivityRow, subtitlesRow, contrastRow, back);
  root.append(panel);
  parent.appendChild(root);
  focusFirst(root);
  return { root, dispose: () => root.remove() };
}
