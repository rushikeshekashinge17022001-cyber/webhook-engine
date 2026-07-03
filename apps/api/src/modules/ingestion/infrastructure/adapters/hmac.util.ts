import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Constant-time comparison — a plain `===` on signatures leaks timing
 * information an attacker can use to forge a valid signature byte by byte.
 */
export function verifyHmac(
  rawBody: Buffer,
  providedSignature: string | undefined,
  secret: string,
  encoding: 'hex' | 'base64',
): boolean {
  if (!providedSignature) {
    return false;
  }
  const expected = createHmac('sha256', secret)
    .update(rawBody)
    .digest(encoding);
  const expectedBuf = Buffer.from(expected, encoding);
  const providedBuf = Buffer.from(providedSignature, encoding);
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}
