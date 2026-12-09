// S1.1, S1.4, S1 edge (long note, emoji), S2 edges (length): client validation mirrors SQL limits.
import { describe, it, expect } from 'vitest';
import { validateRsvp, validateDish } from '../../js/validate.js';

const ok = { name: 'Ana', answer: 'going', party_size: 2, note: '' };

describe('validateRsvp', () => {
  it('accepts a complete Going reply', () => {
    expect(validateRsvp(ok)).toEqual({});
  });

  it('accepts Maybe and the party size bounds 1 and 20', () => {
    expect(validateRsvp({ ...ok, answer: 'maybe', party_size: 1 })).toEqual({});
    expect(validateRsvp({ ...ok, party_size: 20 })).toEqual({});
  });

  it("does not ask for party size on Can't go (S1.3)", () => {
    expect(validateRsvp({ ...ok, answer: 'cant', party_size: 0 })).toEqual({});
    expect(validateRsvp({ ...ok, answer: 'cant', party_size: NaN })).toEqual({});
  });

  it('requires a name (blank or whitespace)', () => {
    expect(validateRsvp({ ...ok, name: '' }).name).toBeTruthy();
    expect(validateRsvp({ ...ok, name: '   ' }).name).toBeTruthy();
    // @ts-expect-error non-string
    expect(validateRsvp({ ...ok, name: undefined }).name).toBeTruthy();
  });

  it('caps the name at 80 code points', () => {
    expect(validateRsvp({ ...ok, name: 'a'.repeat(80) })).toEqual({});
    expect(validateRsvp({ ...ok, name: 'a'.repeat(81) }).name).toBeTruthy();
  });

  it('accepts accents, apostrophes and emoji, counting emoji as one character', () => {
    expect(validateRsvp({ ...ok, name: "Zoë O'Brien 🎄" })).toEqual({});
    expect(validateRsvp({ ...ok, name: '🎄'.repeat(80) })).toEqual({});
  });

  it('requires an answer from the allowed set', () => {
    expect(validateRsvp({ ...ok, answer: '' }).answer).toBeTruthy();
    expect(validateRsvp({ ...ok, answer: 'yes' }).answer).toBeTruthy();
  });

  it('requires party size 1 to 20 when Going or Maybe', () => {
    for (const bad of [0, 21, -1, 2.5, NaN]) {
      expect(validateRsvp({ ...ok, party_size: bad }).party_size, String(bad)).toBeTruthy();
      expect(validateRsvp({ ...ok, answer: 'maybe', party_size: bad }).party_size, String(bad)).toBeTruthy();
    }
  });

  it('caps the note at 300 characters (S1 edge: long note)', () => {
    expect(validateRsvp({ ...ok, note: 'x'.repeat(300) })).toEqual({});
    expect(validateRsvp({ ...ok, note: 'x'.repeat(301) }).note).toBeTruthy();
  });

  it('reports several errors at once', () => {
    const e = validateRsvp({ name: '', answer: '', party_size: 0, note: '' });
    expect(Object.keys(e).sort()).toEqual(['answer', 'name']);
  });
});

describe('validateDish', () => {
  it('accepts a name and dish', () => {
    expect(validateDish({ name: 'Ana', dish: 'Tamales' })).toEqual({});
  });

  it('requires both fields', () => {
    expect(validateDish({ name: '', dish: '' })).toEqual({ name: expect.any(String), dish: expect.any(String) });
    expect(validateDish({ name: ' ', dish: 'Pie' }).name).toBeTruthy();
    expect(validateDish({ name: 'Ana', dish: '  ' }).dish).toBeTruthy();
  });

  it('blocks dish text over 80 characters (S2 edge)', () => {
    expect(validateDish({ name: 'Ana', dish: 'd'.repeat(80) })).toEqual({});
    expect(validateDish({ name: 'Ana', dish: 'd'.repeat(81) }).dish).toBeTruthy();
  });

  it('caps the first name at 40 characters', () => {
    expect(validateDish({ name: 'n'.repeat(40), dish: 'Pie' })).toEqual({});
    expect(validateDish({ name: 'n'.repeat(41), dish: 'Pie' }).name).toBeTruthy();
  });
});

describe('length messages', () => {
  it('say "up to N characters"', () => {
    expect(validateRsvp({ name: 'n'.repeat(81), answer: 'cant', party_size: 0, note: '' }).name).toBe(
      'Use up to 80 characters.',
    );
    expect(validateRsvp({ name: 'Ana', answer: 'cant', party_size: 0, note: 'x'.repeat(301) }).note).toBe(
      'Use up to 300 characters.',
    );
    expect(validateDish({ name: 'n'.repeat(41), dish: 'Pie' }).name).toBe('Use up to 40 characters.');
    expect(validateDish({ name: 'Ana', dish: 'd'.repeat(81) }).dish).toBe('Use up to 80 characters.');
  });
});
