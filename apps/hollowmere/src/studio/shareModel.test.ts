import { describe, expect, it, vi } from 'vitest';
import { shareLinks, tryCopy } from './shareModel';

const ID = 'AbCdEfGhIj';

describe('shareLinks', () => {
  it('links to the game with ?pack=<id>', () => {
    expect(shareLinks('https://hw.example.com', ID, undefined).play).toBe('https://hw.example.com/?pack=AbCdEfGhIj');
    expect(shareLinks('http://localhost:5199', ID, undefined).play).toBe('http://localhost:5199/?pack=AbCdEfGhIj');
  });

  it('has no Séance link when VITE_SEANCE_URL is not set, empty or not a web address', () => {
    for (const value of [undefined, '', '   ', 'javascript:alert(1)', 'ftp://seance.example.com']) {
      expect(shareLinks('https://hw.example.com', ID, value).seance, String(value)).toBeNull();
    }
  });

  it('adds the same pack id to the Séance link, like the Results screen does', () => {
    expect(shareLinks('https://hw.example.com', ID, 'https://seance.example.com/').seance).toBe('https://seance.example.com/?pack=AbCdEfGhIj');
    expect(shareLinks('https://hw.example.com', ID, '/seance/').seance).toBe('https://hw.example.com/seance/?pack=AbCdEfGhIj');
  });
});

describe('tryCopy', () => {
  it('copies when the clipboard accepts the text', async () => {
    const writeText = vi.fn(async () => undefined);
    expect(await tryCopy({ writeText }, 'https://x.example/?pack=a')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('https://x.example/?pack=a');
  });

  it('asks for a manual copy when the browser refuses, or has no clipboard', async () => {
    const refuse = vi.fn(async () => {
      throw new DOMException('denied', 'NotAllowedError');
    });
    expect(await tryCopy({ writeText: refuse }, 'x')).toBe('manual');
    expect(await tryCopy(undefined, 'x')).toBe('manual');
  });
});
