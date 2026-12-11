export class AppError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'AppError';
  }
}

export const ERROR_CODES = {
  UNSUPPORTED_FORMAT: 'UNSUPPORTED_FORMAT',
  CORRUPTED_FILE: 'CORRUPTED_FILE',
  PASSWORD_REQUIRED: 'PASSWORD_REQUIRED',
  INCORRECT_PASSWORD: 'INCORRECT_PASSWORD',
  INSUFFICIENT_MEMORY: 'INSUFFICIENT_MEMORY',
  INSUFFICIENT_STORAGE: 'INSUFFICIENT_STORAGE',
  DECODER_UNAVAILABLE: 'DECODER_UNAVAILABLE',
  ENCODER_UNAVAILABLE: 'ENCODER_UNAVAILABLE',
  MODEL_UNAVAILABLE: 'MODEL_UNAVAILABLE',
  ENGINE_UNAVAILABLE_OFFLINE: 'ENGINE_UNAVAILABLE_OFFLINE',
  LIMIT_EXCEEDED: 'LIMIT_EXCEEDED',
  INVALID_OPTIONS: 'INVALID_OPTIONS',
  NOTHING_FOUND: 'NOTHING_FOUND',
  PROCESSING_FAILED: 'PROCESSING_FAILED',
  LIMIT_EXCEEDED: 'LIMIT_EXCEEDED',
  INVALID_OPTIONS: 'INVALID_OPTIONS',
  NOTHING_FOUND: 'NOTHING_FOUND',
  CANCELLED: 'CANCELLED'
} as const;

/** The heading above an error message. Settings mistakes, limits and passwords are not the file's fault. */
export function errorHeading(code: string): string {
  switch (code) {
    case ERROR_CODES.INVALID_OPTIONS: return 'Check the settings.';
    case ERROR_CODES.LIMIT_EXCEEDED: return 'This goes past what the tool can do.';
    case ERROR_CODES.NOTHING_FOUND: return 'There is nothing to do in this file.';
    case ERROR_CODES.PASSWORD_REQUIRED: return 'This file is locked.';
    case ERROR_CODES.INCORRECT_PASSWORD: return 'That password did not work.';
    default: return 'We couldn’t process this file.';
  }
}

export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const msg = error instanceof Error ? error.message : String(error);
  // Workers prefix a known code to a sentence written for the user: keep that sentence.
  const coded = /^([A-Z_]+): ([\s\S]+)$/.exec(msg);
  if (coded && coded[1] in ERROR_CODES) return new AppError(coded[1], coded[2]);
  
  if (msg.includes('PASSWORD_REQUIRED') || msg.toLowerCase().includes('password protected')) return new AppError(ERROR_CODES.PASSWORD_REQUIRED, 'This document is password protected. Unlock it before processing.');
  if (msg.includes('INCORRECT_PASSWORD') || msg.toLowerCase().includes('invalid password')) return new AppError(ERROR_CODES.INCORRECT_PASSWORD, 'The provided password was incorrect.');
  if (msg.includes('INSUFFICIENT_MEMORY') || /out of memory|allocation failed|exceeds (the )?(maximum|max) (size|length|canvas|supported)|memory access out of bounds/i.test(msg)) return new AppError(ERROR_CODES.INSUFFICIENT_MEMORY, 'The file is too large to process on this device. Try a smaller file or a different browser.');
  if (msg.includes('INSUFFICIENT_STORAGE')) return new AppError(ERROR_CODES.INSUFFICIENT_STORAGE, 'Free some browser storage to process this file.');
  if (msg.includes('CODEC_UNAVAILABLE') || msg.toLowerCase().includes('cannot decode')) return new AppError(ERROR_CODES.DECODER_UNAVAILABLE, 'We couldn\'t decode this file in this browser. It may use an unsupported format.');
  if (msg.includes('ENCODER_UNAVAILABLE')) return new AppError(ERROR_CODES.ENCODER_UNAVAILABLE, 'We couldn\'t encode the output format in this browser.');
  if (msg.includes('CANCELLED')) return new AppError(ERROR_CODES.CANCELLED, 'Processing was cancelled.');
  
  return new AppError(ERROR_CODES.PROCESSING_FAILED, msg || 'An unknown error occurred during processing.');
}
