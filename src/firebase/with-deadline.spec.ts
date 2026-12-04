import { isFirestoreUnavailable } from './firestore-unavailable';
import { FIRESTORE_TIMEOUT_MS, withDeadline } from './with-deadline';

describe('withDeadline', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('passes on a result and leaves no timer behind', async () => {
    await expect(withDeadline(Promise.resolve('done'))).resolves.toBe('done');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('passes on a failure', async () => {
    const error = new Error('refused');

    await expect(withDeadline(Promise.reject(error))).rejects.toBe(error);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('gives up at the limit with an error that means unavailable', async () => {
    const outcome = jest.fn();
    void withDeadline(new Promise(() => undefined)).catch(outcome);

    await jest.advanceTimersByTimeAsync(FIRESTORE_TIMEOUT_MS - 1);
    expect(outcome).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);

    const [error] = outcome.mock.calls[0] as [unknown];
    expect(isFirestoreUnavailable(error)).toBe(true);
  });
});
