// The Lantern Spirit: the calm, kind narrator of the Séance Tutor. These lines belong to this app (Hollowmere has
// Mortimer). Soft and cozy, never scary, no jokes about radios. A wrong answer gets a gentle hint, never a roast.
import { randomInt } from '@hlk/kit';

/** The narrator's name, as shown on screen. */
export const SPIRIT_NAME = 'The Lantern Spirit';

/** The kinds of line the spirit says. */
export const SPIRIT_CATEGORIES = ['welcome', 'right', 'wrong', 'comeback', 'finish'] as const;

/** One kind of spirit line. */
export type SpiritCategory = (typeof SPIRIT_CATEGORIES)[number];

/**
 * The spirit's lines.
 *
 * - `welcome`: before the first question.
 * - `right`: a right answer.
 * - `wrong`: a gentle hint after a wrong answer. The explanation card follows it.
 * - `comeback`: a question the player missed earlier is back.
 * - `finish`: the end of the séance.
 */
export const SPIRIT_LINES: Readonly<Record<SpiritCategory, readonly string[]>> = {
  welcome: [
    'Welcome, friend. Sit close to the candles. We have all the time in the world.',
    'Hello again. The lanterns are lit, and I brought some questions for us.',
    "Come in, come in. Let's learn something lovely together.",
    'The board is warm and the candles are bright. Shall we begin?',
  ],
  right: [
    'Yes, that is it. The candles glow a little brighter.',
    'Lovely. You knew that one.',
    'Just right. I felt the flames lean toward you.',
    'Well done. Your light is growing.',
  ],
  wrong: [
    'Not quite, and that is all right. Here is a gentle hint: read the question once more, slowly.',
    'A little flicker, that is all. Take a breath, then look at the choices again.',
    'Many people wonder about that one. Let me show you why.',
    'That was a kind guess. Let us look at it together, softly.',
  ],
  comeback: [
    'This one is back. It wants another visit, and you are ready.',
    'Remember this question? Take your time.',
    'An old friend returns. Let us try again, softly.',
    'Here it is again. I think you have learned something since.',
  ],
  finish: [
    'Our séance is done. Thank you for the company. The lanterns will keep your light.',
    'What a gentle evening. You should be proud.',
    'The candles are glowing warmly. See you next time, friend.',
    'You helped the night feel kinder. Rest well.',
  ],
};

/** A spirit line and the generator state to use for the next pick. */
export interface PickedSpiritLine {
  readonly line: string;
  readonly state: number;
}

/**
 * Pick one spirit line with the kit's seeded generator, so a séance can be replayed.
 *
 * @param category Which set to pick from.
 * @param state Current generator state.
 */
export function pickSpiritLine(category: SpiritCategory, state: number): PickedSpiritLine {
  const lines = SPIRIT_LINES[category];
  const draw = randomInt(state, lines.length);
  return { line: lines[draw.value] ?? '', state: draw.state };
}
