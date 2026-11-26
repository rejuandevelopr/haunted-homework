import { buildReport, createSession, skillStatus, validatePack, type LearningReport, type WeakSkill } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcaseJson from '@hlk/kit/content/showcase-fractions.json';
import {
  buildResultsModel,
  copyReport,
  seanceHref,
  STATUS_LABELS,
  type ResultsOptions,
} from './resultsModel';

const validated = validatePack(showcaseJson);
if (!validated.ok) throw new Error('the showcase pack must be valid');
const emptyReport: LearningReport = buildReport(createSession(validated.pack, { seed: 1 }));

const noSeance: ResultsOptions = { seanceUrl: '', remotePackId: null };

describe('Séance Tutor button (requirements 18.9, 18.10)', () => {
  it('is absent when VITE_SEANCE_URL is empty, unset or blank', () => {
    for (const seanceUrl of ['', '   ', undefined]) {
      const model = buildResultsModel(emptyReport, { seanceUrl, remotePackId: 'abc' });
      expect(model.buttons.map((b) => b.id)).toEqual(['playAgain', 'share']);
      expect(model.seanceHref).toBeNull();
    }
  });

  it('is absent when the value is not a web address', () => {
    for (const seanceUrl of ['javascript:alert(1)', 'not a url', 'ftp://example.com/']) {
      expect(buildResultsModel(emptyReport, { seanceUrl, remotePackId: null }).seanceHref).toBeNull();
    }
  });

  it('is created last when the flag is set, and passes ?pack=<id> for a remote pack', () => {
    const model = buildResultsModel(emptyReport, { seanceUrl: 'https://seance.example.com/', remotePackId: 'pk_1-A' });
    expect(model.buttons.map((b) => b.id)).toEqual(['playAgain', 'share', 'seance']);
    expect(model.buttons[2]?.label).toBe('Try Séance Tutor');
    expect(model.seanceHref).toBe('https://seance.example.com/?pack=pk_1-A');
  });

  it('passes ?pack=<bundled name> so the Séance Tutor opens the same bundled lesson', () => {
    const model = buildResultsModel(emptyReport, { seanceUrl: '/seance/', remotePackId: 'ancient-egypt', base: 'https://hw.example.com/' });
    expect(model.seanceHref).toBe('https://hw.example.com/seance/?pack=ancient-egypt');
  });

  it('adds no pack parameter when there is no pack name or id, and keeps the address as it is', () => {
    expect(seanceHref('https://seance.example.com/play', null)).toBe('https://seance.example.com/play');
  });

  it('replaces a pack parameter that is already in the address instead of doubling it', () => {
    expect(seanceHref('https://s.example.com/?pack=old&x=1', 'new')).toBe('https://s.example.com/?pack=new&x=1');
  });

  it('resolves a relative address against the given base', () => {
    expect(seanceHref('/seance/', 'abc', 'https://games.example.com/hollowmere/')).toBe(
      'https://games.example.com/seance/?pack=abc',
    );
  });
});

describe('results model', () => {
  it('labels every kit status', () => {
    expect(STATUS_LABELS).toEqual({ mastered: 'Mastered', practising: 'Practising', 'needs help': 'Needs help' });
  });

  it('reads an empty run as 0 percent and one star, with no skills', () => {
    const model = buildResultsModel(emptyReport, noSeance);
    expect(model).toMatchObject({ score: '0', accuracyPercent: 0, longestStreak: 0, stars: 1, skills: [], weakest: [] });
  });
});

describe('skills to revise', () => {
  function weak(skillTag: string, attempts: number, correct: number): WeakSkill {
    return { skillTag, attempts, correct, accuracy: correct / attempts, status: skillStatus(attempts, correct), tip: `Tip for ${skillTag}` };
  }
  function withWeakest(weakest: WeakSkill[]): LearningReport {
    return { ...emptyReport, answered: 10, correct: 8, accuracy: 0.8, skills: weakest, weakest };
  }

  it('never lists a skill at 100 percent', () => {
    const model = buildResultsModel(withWeakest([weak('add-fractions', 4, 4), weak('compare', 3, 3)]), noSeance);
    expect(model.weakest).toEqual([]);
  });

  it('lists only skills under 80 percent: 79 percent is listed, exactly 80 percent is not', () => {
    const report = withWeakest([weak('low', 3, 1), weak('almost', 100, 79), weak('edge', 5, 4), weak('perfect', 5, 5)]);
    const model = buildResultsModel(report, noSeance);
    expect(model.weakest.map((w) => w.skillTag)).toEqual(['low', 'almost']);
    expect(model.weakest[0]).toEqual({ skillTag: 'low', tip: 'Tip for low' });
    expect(model.nothingToRevise).toBeNull();
  });

  it('says there is nothing to revise when no skill is under 80 percent', () => {
    const model = buildResultsModel(withWeakest([weak('edge', 5, 4), weak('perfect', 5, 5)]), noSeance);
    expect(model.weakest).toEqual([]);
    expect(model.nothingToRevise).toBe('Nothing to revise, great work');
  });
});

describe('copyReport (requirements 18.7, 18.8)', () => {
  it('writes the text to the clipboard and resolves true', async () => {
    const written: string[] = [];
    const ok = await copyReport('hello', {
      writeText: (text) => {
        written.push(text);
        return Promise.resolve();
      },
    });
    expect(ok).toBe(true);
    expect(written).toEqual(['hello']);
  });

  it('resolves false without a clipboard', async () => {
    expect(await copyReport('hello', undefined)).toBe(false);
    expect(await copyReport('hello', null)).toBe(false);
  });

  it('resolves false when the copy is refused, by a rejection or by a throw', async () => {
    expect(await copyReport('x', { writeText: () => Promise.reject(new Error('denied')) })).toBe(false);
    expect(
      await copyReport('x', {
        writeText: () => {
          throw new Error('blocked');
        },
      }),
    ).toBe(false);
  });
});
