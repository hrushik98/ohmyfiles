// The parts of Transcribe Audio that the page and the worker share. No side effects, so tests can import it.

/**
 * Languages offered by Transcribe Audio, by Whisper language code.
 *
 * The tool ships the smallest Whisper model in its 8-bit form so that it can run in a browser. A language is listed
 * only when that model gave a readable draft in our tests (at most about one word in five wrong on clear speech).
 * English is far ahead of the rest. French, Portuguese, Dutch, Hindi, Telugu, Japanese, Chinese and others were
 * tested and left out: the output was wrong too often, or was English-looking text that was never said.
 */
export const TRANSCRIBE_LANGUAGES: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
  ru: 'Russian',
  id: 'Indonesian',
};

/**
 * The small model sometimes gets stuck and writes the same few words over and over, with spaces, commas or hyphens
 * between them. A phrase of up to eight words that comes three or more times in a row is kept once.
 */
export const collapseLoops = (text: string) => text.replace(/(^|[\s,.;:!?-])([^\s,.;:!?-]+(?:[\s,.;:!?-]+[^\s,.;:!?-]+){0,7}?)(?:[\s,.;:!?-]+\2){2,}(?=$|[\s,.;:!?-])/gu, '$1$2');

/**
 * Whisper describes sound that is not speech in brackets, such as "[BLANK_AUDIO]" or "(whistling)".
 * A transcript with nothing else in it holds no speech.
 */
export const hasSpeech = (transcript: string) => /[\p{L}\p{N}]/u.test(transcript.replace(/\[[^\]]*\]|\([^)]*\)/g, ''));
