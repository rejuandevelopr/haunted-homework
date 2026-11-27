// Plays one voice clip with Howler. Howler's master volume (the Volume slider in Settings) applies to it, so the
// voice follows the slider like every other sound. The clip streams through an audio element: no decoding up
// front, and it starts as soon as enough has arrived. The clip is clean: nothing is mixed under it.
import { Howl } from 'howler';
import type { PlayVoice } from './Voice';

export const playVoiceWithHowler: PlayVoice = (url, onEnd) => {
  const howl = new Howl({
    src: [url],
    format: ['mp3'],
    html5: true,
    volume: 1,
    onend: () => {
      howl.unload();
      onEnd();
    },
    onloaderror: () => {
      howl.unload();
      onEnd();
    },
    onplayerror: () => {
      howl.unload();
      onEnd();
    },
  });
  howl.play();
  return {
    stop: () => {
      howl.stop();
      howl.unload();
    },
  };
};
