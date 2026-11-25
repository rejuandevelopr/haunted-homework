import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const read = (name: string): string => readFileSync(path.join(DIR, name), 'utf8');
const sources = readdirSync(DIR).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));

// The node test environment has no DOM, so the views' source is checked, like the other UI source tests.
describe('Studio views source', () => {
  it('never writes teacher input or lesson text as markup', () => {
    for (const name of sources) expect(read(name), name).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  });

  it('does not load the game: no Three.js and no game, render, entity or level code', () => {
    for (const name of sources) {
      expect(read(name), name).not.toMatch(/from 'three'|from '\.\.\/(render|entities|game|level|audio|core)\b/);
    }
  });

  it('calls fetch only in api.ts', () => {
    for (const name of sources.filter((file) => file !== 'api.ts')) expect(read(name), name).not.toMatch(/\bfetch\(/);
  });

  it('keeps the Summon button reachable when inactive (aria-disabled, not disabled) and guards the submit', () => {
    const form = read('form.ts');
    expect(form).toContain("SUMMON_LABEL = 'Summon the questions'");
    expect(form).toContain("button.setAttribute('aria-disabled'");
    expect(form).not.toMatch(/button\.disabled/);
    expect(form).toContain('if (checkForm(values).ok) options.onSubmit(values);');
  });

  it('labels every field and describes the notes counter', () => {
    const form = read('form.ts');
    expect(form).toContain('label.htmlFor = control.id;');
    expect(form).toContain("notes.setAttribute('aria-describedby', counter.id);");
    expect(form).toContain("hint.setAttribute('aria-live', 'polite');");
  });

  it('marks the correct answer with words and a shape, not color alone', () => {
    const preview = read('preview.ts');
    expect(preview).toContain("'\\u2713 Correct answer'");
    expect(preview).toContain('markerSvg(answerMarker(index))');
    expect(preview).toContain("svg.setAttribute('aria-hidden', 'true')");
  });

  it('gives each delete button its own name, and keeps a blocked one reachable with its reason', () => {
    const preview = read('preview.ts');
    expect(preview).toContain('`Delete question ${index + 1}`');
    expect(preview).toContain("remove.setAttribute('aria-disabled', 'true');");
    expect(preview).toContain("remove.setAttribute('aria-describedby', reasonId);");
  });

  it('turns a source into a link only for plain https addresses, with rel noopener noreferrer', () => {
    const preview = read('preview.ts');
    expect(preview).toContain('if (isPlainHttpsUrl(source.url))');
    expect(preview).toContain("link.rel = 'noopener noreferrer';");
  });

  it('labels the count dropdown "Questions", short enough to stay on one line with Grade', () => {
    expect(read('form.ts')).toContain("field('Questions', count, 'narrow')");
    expect(read('form.ts')).not.toContain('Number of questions');
  });

  it('share screen: Play now and the link are real links and inputs, the QR code is drawn with DOM calls and has a text label', () => {
    const share = read('share.ts');
    expect(share).toContain("el('a', 'st-btn st-btn-primary st-btn-big', 'Play now')");
    expect(share).toContain('play.href = options.links.play;');
    expect(share).toContain('link.readOnly = true;');
    expect(share).toContain("svg.setAttribute('role', 'img');");
    expect(share).toContain("'QR code for the lesson link'");
    expect(share).toContain('qrPathData(matrix)');
  });

  it('share screen: the Séance button exists only when there is a Séance link', () => {
    const share = read('share.ts');
    expect(share).toMatch(/if \(options\.links\.seance !== null\) \{[\s\S]*?'Play in Séance Tutor'/);
  });

  it('share screen: a refused copy selects the link and says how to copy it by hand', () => {
    const share = read('share.ts');
    expect(share).toContain('link.select();');
    expect(share).toContain('Your browser did not allow copying. The link is selected: press Ctrl+C to copy it.');
    expect(share).toContain("copyStatus.setAttribute('role', 'status');");
  });

  it('review screen: a Save and share button that only acts for a valid lesson', () => {
    const preview = read('preview.ts');
    expect(preview).toContain('SAVE_LABEL');
    expect(preview).toContain('const savable = validatePack(pack).ok;');
    expect(preview).toContain('if (savable) options.onSave();');
  });

  it('shows one honest status line while waiting, and an alert with Try again on a failure', () => {
    const status = read('status.ts');
    expect(status).toContain("GENERATING_STATUS = 'Writing questions'");
    expect(status).toContain("status.setAttribute('role', 'status');");
    expect(status).toContain("message.setAttribute('role', 'alert');");
    expect(status).toContain("'Try again'");
  });
});
