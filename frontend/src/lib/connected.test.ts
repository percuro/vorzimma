import { describe, expect, it } from 'vitest';
import { readAnswer } from './connected';

const STATE = 'a'.repeat(43);
const CODE = 'c'.repeat(43);

describe('readAnswer', () => {
  it('reads what an app sends back', () => {
    expect(readAnswer(`#code=${CODE}&state=${STATE}`)).toEqual({ state: STATE, code: CODE });
    // pomale's codes carry a dot
    expect(readAnswer(`#code=ab12.${CODE}&state=${STATE}`)?.code).toBe(`ab12.${CODE}`);
  });

  it('knows when it was not confirmed there', () => {
    expect(readAnswer(`#error=declined&state=${STATE}`)).toEqual({ state: STATE, code: null });
  });

  it('takes nothing that is not such an answer', () => {
    for (const hash of ['', '#', `#state=${STATE}`, `#code=${CODE}`, `#code=x&state=${STATE}`, `#code=${CODE}<b>&state=${STATE}`, `#code=${CODE}&state=short`]) {
      expect(readAnswer(hash)).toBeNull();
    }
  });
});
