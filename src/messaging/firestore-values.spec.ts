import { Timestamp } from 'firebase-admin/firestore';

import { text, time } from './firestore-values';

describe('Firestore field values', () => {
  it('returns values of the expected type', () => {
    const at = new Date('2026-03-01T10:00:00.000Z');

    expect(text('hello')).toBe('hello');
    expect(time(Timestamp.fromDate(at))).toEqual(at);
  });

  it.each([undefined, null, 5, {}])('refuses %p as text', (value) => {
    expect(() => text(value)).toThrow('Unexpected document shape');
  });

  it.each([undefined, null, '2026-03-01', new Date()])(
    'refuses %p as a time',
    (value) => {
      expect(() => time(value)).toThrow('Unexpected document shape');
    },
  );
});
