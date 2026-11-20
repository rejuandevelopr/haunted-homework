/**
 * Narrator lines for Mortimer the Radio Ghost.
 *
 * Mortimer is dry, sarcastic and secretly proud of the player. The tone is
 * spooky but funny, never gory and never scary for a 9 year old.
 *
 * Line picking is pure: the caller passes the generator state (see
 * `engine/rng.ts`) and gets the next state back, so a run can be replayed.
 */
import { randomInt } from '../engine/rng';

/** The kinds of narrator line the kit provides. */
export const NARRATOR_CATEGORIES = [
  'correct',
  'wrong',
  'streak',
  'comeback',
  'boss',
  'finish',
  'candleOut',
] as const;

/** One kind of narrator line. */
export type NarratorCategory = (typeof NARRATOR_CATEGORIES)[number];

/**
 * Narrator line sets. Every set has at least 6 lines.
 *
 * - `correct`: a right answer.
 * - `wrong`: a roast for a wrong answer. Always shown together with the explanation.
 * - `streak`: several right answers in a row.
 * - `comeback`: a question the player missed earlier is back.
 * - `boss`: the Pumpkin Warden fight.
 * - `finish`: the end of the game.
 * - `candleOut`: the player's candle ran out and was relit. Kind, never a failure message.
 */
export const NARRATOR_LINES: Readonly<Record<NarratorCategory, readonly string[]>> = {
  correct: [
    "Correct. I'd clap, but I'm a radio.",
    'Right answer. Do that again, I dare you.',
    'Well, look at that. A brain, and it works.',
    'Correct! The ghost is free. He says thanks, and also "finally".',
    "Nice shot. Don't let it go to your head, you'd have nowhere to put the hat.",
    "That's right. I was only slightly worried.",
    'Bullseye. Another ghost goes home. You did that.',
    'Correct. I had money on you. Well, ghost money.',
  ],
  wrong: [
    "Oof. That wisp wasn't it. Even my antenna winced.",
    'Wrong answer. Bold choice, though. I admire the confidence.',
    "Nope. That one's been haunting people for years.",
    "Close, if 'close' were measured in miles.",
    "That's not it, friend. Good news: you can learn why right now.",
    'I have heard better guesses from a haunted toaster.',
    "Wrong, but don't worry. Everyone trips on the cobblestones sometimes.",
    "Ouch. Here's the thing, though.",
  ],
  streak: [
    "Three in a row! Who is this, and what did you do with the nervous kid?",
    "You're on a roll. The ghosts are starting to take notes.",
    'A streak! The town is getting brighter, and so is my mood.',
    "Keep going. I'm not saying I'm impressed, but my dial is glowing.",
    "That's a lot of right answers. Are you cheating? Please say yes, it's funnier.",
    'Hot streak! The candle is burning bright.',
  ],
  comeback: [
    'Remember this one? It remembers you.',
    "Oh look, it's back. Second chances are my favourite kind of haunting.",
    'You missed this earlier. Now you get to prove it was a fluke.',
    'Round two with this question. I believe in you. Quietly.',
    "This one came back for a rematch. Don't let it win twice.",
    "A familiar face. Let's see if you learned something.",
  ],
  boss: [
    'The Pumpkin Warden! Big, orange, and unreasonably smug.',
    "Three cracks and he's done. Take them one at a time.",
    "A crack in the shell! Keep going. He's starting to sweat seeds.",
    "Wrong answer? He throws seeds. Slowly. It's a very polite boss fight.",
    "Last crack. Don't think about the pumpkin pie, think about the maths.",
    "The shell is breaking! I can't look. Okay, I'm looking.",
  ],
  finish: [
    "You did it. The town is lit and the ghosts are free. I'm not crying, radios can't.",
    "That's the lesson done. Check the report, and see what to practise next.",
    'Sunrise over Hollowmere. Not bad for a night watch.',
    "You passed. I always knew you would. I just didn't say it out loud.",
    'The ghosts are going home. Thanks to you, they know their stuff.',
    "That's a wrap. Come back tomorrow, the ghosts get bored easily.",
  ],
  candleOut: [
    'Your candle went out. Happens to the best of us. Here, have a fresh flame.',
    "Whoops, lights out. I relit it for you. Don't tell anyone I'm nice.",
    "Little puff of smoke there. You're still here, and so is the question.",
    'New wick, same brave night watch. Keep going.',
    'The candle needed a breather. So did I. Back to it.',
    "Relit and ready. The ghosts didn't even notice.",
  ],
};

/** A narrator line and the generator state to use for the next pick. */
export interface PickedLine {
  /** The chosen line. */
  readonly line: string;
  /** Generator state after the pick. */
  readonly state: number;
}

/**
 * Pick one narrator line.
 *
 * @param category Which line set to pick from.
 * @param state Current generator state (see `seedToState` and `nextRandom`).
 * @returns The line and the next generator state. The same state always gives the same line.
 */
export function pickLine(category: NarratorCategory, state: number): PickedLine {
  const lines = NARRATOR_LINES[category];
  const draw = randomInt(state, lines.length);
  return { line: lines[draw.value] ?? '', state: draw.state };
}

/** A wrong answer moment: the roast first, then the teaching. */
export interface WrongAnswerLines {
  /** Mortimer's roast. */
  readonly roast: string;
  /** The question's explanation, passed through unchanged. */
  readonly explanation: string;
  /** Why the chosen option was wrong, when the question gives a reason for it. */
  readonly distractorReason?: string;
  /** The lines in the order they should be shown and subtitled: roast, reason (if any), explanation. */
  readonly sequence: readonly string[];
  /** Generator state after the pick. */
  readonly state: number;
}

/**
 * Pair a wrong answer roast with the question's explanation.
 *
 * The roast never replaces the teaching: the explanation is always part of
 * `sequence`, and always comes after the roast.
 *
 * @param explanation The question's explanation text.
 * @param state Current generator state.
 * @param distractorReason Optional reason the chosen option was wrong (from `checkAnswer` feedback).
 * @returns The roast, the explanation and the order to show them in.
 */
export function wrongAnswerLines(explanation: string, state: number, distractorReason?: string): WrongAnswerLines {
  const picked = pickLine('wrong', state);
  const reason = distractorReason?.trim();
  const sequence = reason ? [picked.line, reason, explanation] : [picked.line, explanation];
  return {
    roast: picked.line,
    explanation,
    ...(reason ? { distractorReason: reason } : {}),
    sequence,
    state: picked.state,
  };
}
