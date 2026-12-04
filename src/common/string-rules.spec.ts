import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { NormalizedEmail, StorableText, Trimmed } from './string-rules';

class Sample {
  @NormalizedEmail()
  email: string = '';

  @Trimmed()
  @StorableText(3)
  text: string = '';
}

function check(values: Record<string, unknown>): {
  sample: Sample;
  invalid: string[];
} {
  const sample = plainToInstance(Sample, values);
  return {
    sample,
    invalid: validateSync(sample).map((error) => error.property),
  };
}

describe('string rules', () => {
  it('trims, and lowercases email addresses', () => {
    const { sample } = check({ email: '  A@Example.TEST ', text: ' ab ' });

    expect(sample).toMatchObject({ email: 'a@example.test', text: 'ab' });
  });

  it('counts characters the way PostgreSQL does', () => {
    expect(check({ text: '😀😀😀' }).invalid).toEqual([]);
    // Each heart is two characters to varchar: the heart and its selector.
    expect(check({ text: '❤️❤️' }).invalid).toEqual(['text']);
  });

  it.each([['a\u0000b'], ['a\ud800'], ['\udc00a'], [42], [null]])(
    'rejects %j',
    (text) => {
      expect(check({ text }).invalid).toEqual(['text']);
    },
  );
});
