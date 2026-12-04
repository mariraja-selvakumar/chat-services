import { isFirestoreUnavailable } from './firestore-unavailable';

const withCode = (code: unknown) =>
  Object.assign(new Error('failed'), { code });

describe('isFirestoreUnavailable', () => {
  it.each([4, 14])('recognises gRPC status %i', (code) => {
    expect(isFirestoreUnavailable(withCode(code))).toBe(true);
  });

  it.each([
    ['not found', withCode(5)],
    ['permission denied', withCode(7)],
    ['a PostgreSQL code', withCode('14')],
    ['an ordinary error', new Error('boom')],
    ['nothing', null],
  ])('does not treat %s as an outage', (_case, error) => {
    expect(isFirestoreUnavailable(error)).toBe(false);
  });
});
