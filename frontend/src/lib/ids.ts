/** A random key for an action that is sent later (idempotency key of the outbox). */
export function newKey(): string {
  // randomUUID only exists on https (or localhost); a self-hosted instance may run on plain http
  const random = globalThis.crypto as Crypto & { randomUUID?: () => string };
  if (typeof random.randomUUID === 'function') return random.randomUUID();
  const bytes = new Uint8Array(16);
  random.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
