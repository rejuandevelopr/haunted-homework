import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const read = (name: string): string => readFileSync(path.join(DIR, name), 'utf8');

// The node test environment has no DOM, so the screens' source is checked, like the other UI source tests.
describe('lesson picker screen source', () => {
  const picker = read('LessonPicker.ts');
  const title = read('TitleScreen.ts');
  const menus = read('Menus.ts');

  it('writes lesson and notice text with textContent only, never as markup', () => {
    expect(picker).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML/);
    expect(picker).toContain('title.textContent = lesson.title;');
    expect(picker).toContain('notice.textContent = options.notice;');
  });

  it('is a labelled dialog with real buttons, a real link to the studio, and closes on Escape', () => {
    expect(picker).toContain("createPanel('hlk-picker-title', PICKER_TITLE)");
    expect(picker).toContain("document.createElement('button')");
    expect(picker).toContain("document.createElement('a')");
    expect(picker).toContain("event.key === 'Escape'");
  });

  it('marks the loaded lesson with words and aria-current, not only a color', () => {
    expect(picker).toContain("button.setAttribute('aria-current', 'true')");
    expect(picker).toContain("badge.textContent = 'Playing now'");
  });

  it('adds a "Choose a lesson" plank between Play and Settings on the title screen', () => {
    expect(title).toContain("createPlankButton('Choose a lesson', options.onChooseLesson, false)");
    expect(title).toMatch(/menu\.append\(play, choose, createPlankButton\('Settings'/);
  });

  it('keeps the keyboard inside the picker (title inert) and gives focus back when it closes', () => {
    expect(menus).toContain('this.title.root.inert = true;');
    expect(menus).toContain('this.title.root.inert = false;');
    expect(menus).toContain('this.title.focusChooseLesson();');
  });

  it('opens the picker by itself once, only when a notice was given', () => {
    expect(menus).toContain('this.pendingNotice = options.pickerNotice;');
    expect(menus).toMatch(/this\.pendingNotice = undefined;\s+this\.openPicker\(notice\);/);
  });

  it('only closes the picker when the lesson that is already loaded is chosen', () => {
    expect(menus).toContain('if (name === this.options.currentLesson) this.closePicker();');
  });
});
