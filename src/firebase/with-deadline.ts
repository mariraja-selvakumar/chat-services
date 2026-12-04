import { DEADLINE_EXCEEDED } from './firestore-unavailable';

/**
 * How long a request waits for Firestore. The SDK retries for minutes, and its
 * own timeout settings do not shorten that.
 */
export const FIRESTORE_TIMEOUT_MS = 10_000;

/**
 * Stops waiting after the limit, with an error that becomes a 503. The work is
 * not cancelled: a write may still be applied once Firestore is reachable.
 */
export async function withDeadline<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        Object.assign(new Error('Firestore did not answer in time'), {
          code: DEADLINE_EXCEEDED,
        }),
      );
    }, FIRESTORE_TIMEOUT_MS);
  });

  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
