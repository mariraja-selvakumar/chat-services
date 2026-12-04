// Network failures between this application and the server.
const NETWORK_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ETIMEDOUT',
]);

// PostgreSQL: too many connections, shutting down or starting up.
const SERVER_STATES = new Set(['53300', '57P01', '57P02', '57P03']);

// The driver reports these without any code.
const DRIVER_MESSAGES = [
  'Connection terminated',
  'timeout exceeded when trying to connect',
  'Client has encountered a connection error',
];

interface DriverError {
  code?: unknown;
  message?: unknown;
  driverError?: DriverError;
}

/**
 * True when PostgreSQL could not be reached or dropped the connection, as
 * opposed to rejecting a query.
 */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;

  // Properties, not instanceof: socket errors can come from another realm.
  const { code, message } =
    (error as DriverError).driverError ?? (error as DriverError);

  if (typeof code === 'string') {
    return (
      NETWORK_CODES.has(code) ||
      SERVER_STATES.has(code) ||
      // SQLSTATE class 08: connection exception.
      /^08[0-9A-Z]{3}$/.test(code)
    );
  }
  return (
    typeof message === 'string' &&
    DRIVER_MESSAGES.some((known) => message.includes(known))
  );
}
