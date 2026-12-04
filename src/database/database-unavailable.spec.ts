import { QueryFailedError } from 'typeorm';

import { isDatabaseUnavailable } from './database-unavailable';

const withCode = (code: string) => Object.assign(new Error('failed'), { code });
const queryFailed = (cause: Error) => new QueryFailedError('SELECT', [], cause);

describe('isDatabaseUnavailable', () => {
  it.each(['ECONNREFUSED', 'ENOTFOUND', '08006', '57P01', '53300'])(
    'recognises %s, raised directly or by a query',
    (code) => {
      expect(isDatabaseUnavailable(withCode(code))).toBe(true);
      expect(isDatabaseUnavailable(queryFailed(withCode(code)))).toBe(true);
    },
  );

  it.each([
    'Connection terminated unexpectedly',
    'timeout exceeded when trying to connect',
  ])('recognises "%s"', (message) => {
    expect(isDatabaseUnavailable(new Error(message))).toBe(true);
  });

  it.each([
    ['a constraint violation', queryFailed(withCode('23505'))],
    ['a syntax error', queryFailed(withCode('42601'))],
    ['wrong credentials', withCode('28P01')],
    ['an ordinary error', new Error('boom')],
    ['something that is not an error', 'ECONNREFUSED'],
  ])('does not treat %s as an outage', (_case, error) => {
    expect(isDatabaseUnavailable(error)).toBe(false);
  });
});
