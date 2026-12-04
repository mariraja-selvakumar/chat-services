// gRPC status codes.
export const DEADLINE_EXCEEDED = 4;
const UNAVAILABLE = 14;

/** True when Firestore could not be reached or did not answer in time. */
export function isFirestoreUnavailable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;

  const { code } = error as { code?: unknown };
  return code === DEADLINE_EXCEEDED || code === UNAVAILABLE;
}
