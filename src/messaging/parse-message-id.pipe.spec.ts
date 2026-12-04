import { BadRequestException } from '@nestjs/common';

import { ParseMessageIdPipe } from './parse-message-id.pipe';

describe('ParseMessageIdPipe', () => {
  const pipe = new ParseMessageIdPipe();

  it('passes a Firestore automatic ID', () => {
    expect(pipe.transform('Qm3xT9aLk2PzVb7NcR1d')).toBe('Qm3xT9aLk2PzVb7NcR1d');
  });

  it.each([
    '',
    'a'.repeat(19),
    'a'.repeat(21),
    `${'a'.repeat(19)}/`,
    `${'a'.repeat(19)}.`,
    '__reserved_name__ab',
  ])('rejects "%s"', (value) => {
    expect(() => pipe.transform(value)).toThrow(BadRequestException);
  });
});
