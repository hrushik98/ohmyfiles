// Expected outcomes of the PDF tools, thrown with a code so the page shows the sentence as written and nothing is logged as a fault.
import type { ERROR_CODES } from './errors';

export function fail(code: keyof typeof ERROR_CODES, message: string): never {
  throw new Error(`${code}: ${message}`);
}

/**
 * pdf-lib cannot edit encrypted files and logs parser warnings while it finds that out, so look for the /Encrypt
 * entry in the trailer first: at the end of the file, or near the start in linearized files.
 */
export function isEncryptedPdf(input: Uint8Array): boolean {
  const latin1 = new TextDecoder('latin1');
  const ends = latin1.decode(input.subarray(0, 65536)) + latin1.decode(input.subarray(Math.max(0, input.length - 65536)));
  return /\/Encrypt\s*\d+\s+\d+\s+R/.test(ends);
}

export const ENCRYPTED_MESSAGE = 'This PDF is password protected or has editing restrictions. Remove them with Unlock PDF first (no password is needed for restrictions only).';

export function assertNotEncrypted(input: Uint8Array): void {
  if (isEncryptedPdf(input)) fail('PASSWORD_REQUIRED', ENCRYPTED_MESSAGE);
}
