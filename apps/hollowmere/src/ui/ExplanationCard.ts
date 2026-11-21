// The explanation card (design 5.3, requirements 8.2, 8.3, 8.5 to 8.7, 8.9, 8.10): a parchment card in the
// HUD layer that teaches after a wrong answer. It lives outside the simulation time scale; `Game` tells it
// when the dismiss lock is over (`setReady`), and the lock itself is real time (`rules/explanationLock.ts`).
// All text is set with `textContent`, so pack text is never parsed as markup.
import { CARD_CONTINUE_PROMPT, type CardContent } from './answerText';

export class ExplanationCard {
  readonly root: HTMLElement;

  private readonly heading: HTMLElement;
  private readonly feedback: HTMLElement;
  private readonly explanation: HTMLElement;
  private readonly rightAnswer: HTMLElement;
  private readonly prompt: HTMLElement;
  private ready = false;

  /** @param parent The HUD root, so the card sits in the HUD layer and hides with it. */
  constructor(parent: HTMLElement) {
    this.root = document.createElement('section');
    this.root.className = 'hud-card';
    this.root.hidden = true;
    this.root.setAttribute('role', 'alertdialog');
    this.root.setAttribute('aria-labelledby', 'hud-card-heading');
    this.root.setAttribute('aria-describedby', 'hud-card-body');

    this.heading = document.createElement('h2');
    this.heading.id = 'hud-card-heading';
    this.heading.className = 'hud-tag hud-card-heading';

    const body = document.createElement('div');
    body.id = 'hud-card-body';
    body.className = 'hud-card-body';
    this.feedback = document.createElement('p');
    this.feedback.className = 'hud-card-feedback';
    this.explanation = document.createElement('p');
    this.explanation.className = 'hud-card-explanation';
    this.rightAnswer = document.createElement('p');
    this.rightAnswer.className = 'hud-card-answer';
    body.append(this.feedback, this.explanation, this.rightAnswer);

    this.prompt = document.createElement('p');
    this.prompt.className = 'hud-card-prompt';
    this.prompt.textContent = CARD_CONTINUE_PROMPT;
    this.prompt.hidden = true;

    this.root.append(this.heading, body, this.prompt);
    parent.appendChild(this.root);
  }

  /** True while the card is on screen. */
  get visible(): boolean {
    return !this.root.hidden;
  }

  /** True once "Press any key to continue" shows. */
  get isReady(): boolean {
    return this.ready;
  }

  /** Shows the card at once (requirement 8.2). The continue prompt stays hidden until `setReady(true)`. */
  show(content: CardContent): void {
    this.heading.textContent = content.heading;
    this.feedback.textContent = content.feedback;
    this.explanation.textContent = content.explanation ?? '';
    this.explanation.hidden = content.explanation === null;
    this.rightAnswer.textContent = content.rightAnswer;
    this.setReady(false);
    this.root.hidden = false;
  }

  /** The dismiss lock is over: show the prompt (requirement 8.6). Change only, so a per frame call is free. */
  setReady(ready: boolean): void {
    if (ready === this.ready) return;
    this.ready = ready;
    this.prompt.hidden = !ready;
  }

  hide(): void {
    this.root.hidden = true;
    this.setReady(false);
  }

  dispose(): void {
    this.root.remove();
  }
}
