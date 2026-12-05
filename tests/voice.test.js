import { describe, it, expect } from 'vitest';
import { parsePhrase, thoughtText, isThoughtStart, normalize } from '../src/input/voice/parser.js';

describe('parsePhrase: sudden thought', () => {
  it('takes everything after the trigger, keeps casing, capitalises the first letter', () => {
    expect(parsePhrase('Sudden thought: buy printer paper')).toEqual({
      kind: 'thought', name: 'parkThought', args: { text: 'Buy printer paper', via: 'voice' },
    });
    expect(parsePhrase('sudden thought email TA about lab 4.').args.text).toBe('Email TA about lab 4');
    expect(parsePhrase('okay sudden thoughts, check the deadline').args.text).toBe('Check the deadline');
  });
  it('ignores the trigger alone (nothing to park yet)', () => {
    expect(parsePhrase('sudden thought')).toBe(null);
    expect(thoughtText('Sudden thought:')).toBe('');
  });
  it('detects a thought starting, for the live transcript', () => {
    expect(isThoughtStart('sudden thought')).toBe(true);
    expect(isThoughtStart('suddenly the')).toBe(false);
    expect(isThoughtStart('so then')).toBe(false);
  });
});

describe('parsePhrase: add five minutes', () => {
  for (const s of ['add five minutes', 'Add 5 minutes.', 'add 5 more minutes', 'please add five minute', 'Add another five minutes']) {
    it(s, () => expect(parsePhrase(s)).toMatchObject({ kind: 'add', name: 'addFiveMinutes' }));
  }
  it('does not fire on other numbers', () => {
    expect(parsePhrase('add ten minutes')).toBe(null);
    expect(parsePhrase('add 15 minutes')).toBe(null);
  });
});

describe('parsePhrase: start a sprint', () => {
  it('reads 25 and 50 in digits or words', () => {
    expect(parsePhrase('Start 50-minute sprint')).toMatchObject({ kind: 'start', args: { minutes: 50 } });
    expect(parsePhrase('start a fifty minute sprint')).toMatchObject({ args: { minutes: 50 } });
    expect(parsePhrase('start twenty five minute sprint')).toMatchObject({ args: { minutes: 25 } });
    expect(parsePhrase('Start 25 minute sprint.')).toMatchObject({ args: { minutes: 25 } });
  });
  it('ignores other lengths and unrelated speech', () => {
    expect(parsePhrase('start 40 minute sprint')).toBe(null);
    expect(parsePhrase('I need to start working')).toBe(null);
    expect(parsePhrase('')).toBe(null);
  });
});

describe('normalize', () => {
  it('lower-cases, strips punctuation and turns number words into digits', () => {
    expect(normalize('Start Fifty-Minute Sprint!')).toBe('start 50 minute sprint');
    expect(normalize('Twenty-five')).toBe('25');
  });
});
