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
type BooleanSettingKey = 'subtitles' | 'voice' | 'highContrast' | 'relaxed';

/** "1.25x" for a sensitivity of 1.25. */
export function formatSensitivity(value: number): string {
  return `${value.toFixed(2)}x`;
}

/** "70%" for a volume of 0.7. */
export function formatVolume(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/**
 * The settings screen (requirements 4.7, 24.7, 25.8, 27.1): mouse sensitivity from 0.25x to 3x, volume from 0 to
 * 100%, the "Subtitles" switch (on by default), the "High contrast answer signs" switch, the "Relaxed mode"
 * switch (off by default; turning it on turns Midnight_Mode off, through `withSetting`) and "Back". Every
 * change goes to `onChange` at once.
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

  // Volume: 0 to 100 on the slider, stored as 0 to 1 in the settings (default 70).
  const volumeRow = document.createElement('div');
  volumeRow.className = 'hlk-row';
  const volumeLabel = document.createElement('label');
  volumeLabel.className = 'hlk-row-label';
  volumeLabel.htmlFor = 'hlk-volume';
  volumeLabel.textContent = 'Volume';
  const volumeSlider = document.createElement('input');
  volumeSlider.type = 'range';
  volumeSlider.id = 'hlk-volume';
  volumeSlider.className = 'hlk-slider';
  volumeSlider.min = '0';
  volumeSlider.max = '100';
  volumeSlider.step = '5';
  volumeSlider.value = String(Math.round(current.volume * 100));
  const volumeOutput = document.createElement('output');
  volumeOutput.className = 'hlk-slider-value';
  volumeOutput.htmlFor = 'hlk-volume';
  volumeOutput.textContent = formatVolume(current.volume);
  volumeSlider.addEventListener('input', () => {
    current = withSetting(current, 'volume', volumeSlider.valueAsNumber / 100);
    volumeOutput.textContent = formatVolume(current.volume);
    options.onChange(current);
  });
  volumeRow.append(volumeLabel, volumeSlider, volumeOutput);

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
  const voiceRow = switchRow('hlk-voice-label', 'Voice', 'voice');
  const contrastRow = switchRow('hlk-contrast-label', 'High contrast answer signs', 'highContrast');

  const relaxedRow = switchRow('hlk-relaxed-label', 'Relaxed mode', 'relaxed');

  const back = createPlankButton('Back', options.onBack);
  panel.append(sensitivityRow, volumeRow, subtitlesRow, voiceRow, contrastRow, relaxedRow, back);
  root.append(panel);
  parent.appendChild(root);
  focusFirst(root);
  return { root, dispose: () => root.remove() };
}
