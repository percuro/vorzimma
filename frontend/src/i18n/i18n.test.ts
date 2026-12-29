/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { de } from './de';
import { displayWords } from './display';
import { en } from './en';
import { notificationWords } from './notifications';
import { providerWords } from './provider';
import { securityWords } from './security';

const BACKEND = join(import.meta.dirname, '..', '..', '..', 'backend', 'app');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return name.endsWith('.py') ? [path] : [];
  });
}

/** Keys at every level, so a missing nested text is reported even where types are loose (Record<string, …>). */
function keys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
}

describe('translations', () => {
  it('English has exactly the German keys', () => {
    expect(keys(en).sort()).toEqual(keys(de).sort());
    for (const words of [securityWords, displayWords, providerWords, notificationWords]) expect(keys(words.en).sort()).toEqual(keys(words.de).sort());
  });

  it('covers every error code of an account, a source, a display and the login for other apps', () => {
    // Callback errors travel in the URL fragment (/login#error=<code>), so they need a text too
    const codes = new Set<string>();
    for (const file of files(BACKEND).filter((path) => /oidc|account|auth|setup|invitation|source|display|provider/.test(path))) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/AppError\(\s*(?:status\.\w+|\d+),\s*"([a-z_]+)"/g)) codes.add(match[1]);
      for (const match of source.matchAll(/(?:OidcFlowError|OidcError|SigninError)\(\s*"([a-z_]+)"/g)) codes.add(match[1]);
    }
    expect(codes.size).toBeGreaterThan(20);
    for (const messages of [de, en]) {
      expect([...codes].filter((code) => !messages.errors[code])).toEqual([]);
    }
  });

  it('covers every error code of the message in the morning', () => {
    const codes = files(BACKEND).filter((path) => path.endsWith('routers/notifications.py'))
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/"(push_[a-z_]+)"/g)].map((match) => match[1]));
    expect(codes.length).toBeGreaterThan(3);
    for (const words of [notificationWords.de, notificationWords.en]) expect(codes.filter((code) => !words.errors[code] && code !== 'push_test')).toEqual([]);
  });

  it('names every event of the security log, every limiter and every way an account was made', () => {
    const events = new Set<string>();
    const limiters = new Set<string>();
    const ways = new Set<string>();
    for (const file of files(BACKEND)) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/"((?:auth|account|admin|setup|display|provider)\.[a-z_]+)"/g)) events.add(match[1]);
      for (const match of source.matchAll(/LoginRateLimiter\(\s*"([a-z_]+)"/g)) limiters.add(match[1]);
      for (const match of source.matchAll(/via="([a-z_]+)"/g)) ways.add(match[1]);
    }
    expect(events.size).toBeGreaterThan(20);
    // Not shown: anti-spam limits that never concern a login
    for (const quiet of ['account_mail', 'push_test', 'test']) limiters.delete(quiet);
    for (const security of [securityWords.de, securityWords.en]) {
      expect([...events].filter((event) => !security.events[event])).toEqual([]);
      expect([...limiters].filter((name) => !security.limiters[name])).toEqual([]);
      expect([...ways].filter((way) => !security.via[way])).toEqual([]);
    }
  });

  it('has no text left for an error code or an event the server no longer knows', () => {
    const known = new Set<string>();
    for (const file of files(BACKEND)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/"([a-z][a-z0-9_.]+)"/g)) known.add(match[1]);
    }
    expect(Object.keys(de.errors).filter((code) => !known.has(code))).toEqual([]);
    expect(Object.keys(securityWords.de.events).filter((event) => !known.has(event))).toEqual([]);
  });
});
