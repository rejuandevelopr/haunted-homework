import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CRACKLE_VOLUME } from '../rules/soundCues';
import { AudioBus } from './AudioBus';

// Howler needs a browser audio context, so the test swaps it for a recorder at the library boundary. The bus
// itself (file choice, unlock gate, voice policy) is the real code.
const fake = vi.hoisted(() => {
  interface Made {
    src: string;
    volume: number;
    plays: number;
  }
  return { made: [] as Made[], master: [] as number[] };
});

vi.mock('howler', () => {
  class Howl {
    private readonly rec: (typeof fake.made)[number];
    constructor(options: { src: string[]; volume: number }) {
      this.rec = { src: options.src[0] ?? '', volume: options.volume, plays: 0 };
      fake.made.push(this.rec);
    }
    play(): number {
      this.rec.plays++;
      return this.rec.plays;
    }
    rate(): void {}
  }
  return {
    Howl,
    Howler: { ctx: null, volume: (v: number) => void fake.master.push(v) },
  };
});

function crackleOf(): (typeof fake.made)[number] | undefined {
  return fake.made.find((made) => made.src.includes('radio-crackle'));
}

beforeEach(() => {
  fake.made.length = 0;
  fake.master.length = 0;
});

describe('AudioBus radio crackle (requirements 25.11, 25.12)', () => {
  it('loads the crackle softly and plays nothing before the first unlock', () => {
    const bus = new AudioBus(0.7, null);
    const crackle = crackleOf();
    expect(crackle).toBeDefined();
    expect(crackle?.volume).toBe(CRACKLE_VOLUME);
    bus.narratorLine();
    bus.narratorLine();
    expect(crackle?.plays).toBe(0);
  });

  it('plays the crackle once per narrator line after the unlock', () => {
    const bus = new AudioBus(0.7, null);
    bus.unlock();
    bus.narratorLine();
    expect(crackleOf()?.plays).toBe(1);
    bus.narratorLine();
    bus.narratorLine();
    expect(crackleOf()?.plays).toBe(3);
  });

  it('follows the volume setting through the master volume, and mutes at 0', () => {
    const bus = new AudioBus(0.7, null);
    bus.setVolume(0.2);
    bus.setVolume(5);
    bus.setVolume(Number.NaN);
    expect(fake.master).toEqual([0.7, 0.2, 1, 0]);
  });

  it('does not load or play the crackle when a Licensed_Voice is included', () => {
    const bus = new AudioBus(0.7, 'Some TTS');
    expect(crackleOf()).toBeUndefined();
    bus.unlock();
    expect(() => bus.narratorLine()).not.toThrow();
  });

  it('uses the ElevenLabs voice in this build, so the radio crackle is never loaded or played', () => {
    const bus = new AudioBus(0.7);
    expect(crackleOf()).toBeUndefined();
    bus.unlock();
    expect(() => bus.narratorLine()).not.toThrow();
  });
});
