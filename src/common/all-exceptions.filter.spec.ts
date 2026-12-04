import { ArgumentsHost, Logger, NotFoundException } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

import { AllExceptionsFilter } from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  const reply = jest.fn();
  const filter = new AllExceptionsFilter({
    httpAdapter: { reply },
  } as unknown as HttpAdapterHost);
  const host = {
    switchToHttp: () => ({ getResponse: () => 'response' }),
  } as unknown as ArgumentsHost;

  beforeEach(() => {
    reply.mockReset();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('passes an HTTP exception through', () => {
    filter.catch(new NotFoundException('Chat not found'), host);

    expect(reply).toHaveBeenCalledWith(
      'response',
      { statusCode: 404, message: 'Chat not found', error: 'Not Found' },
      404,
    );
  });

  it.each([
    [
      'an unreachable database',
      Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), {
        code: 'ECONNREFUSED',
      }),
      503,
      'Service temporarily unavailable',
      'Service Unavailable',
    ],
    [
      'an unreachable Firestore',
      Object.assign(new Error('14 UNAVAILABLE: 10.0.0.1'), { code: 14 }),
      503,
      'Service temporarily unavailable',
      'Service Unavailable',
    ],
    [
      'anything else',
      new Error('relation "users" does not exist'),
      500,
      'Internal server error',
      'Internal Server Error',
    ],
  ])(
    'answers %s without details',
    (_case, exception, statusCode, message, error) => {
      filter.catch(exception, host);

      expect(reply).toHaveBeenCalledWith(
        'response',
        { statusCode, message, error },
        statusCode,
      );
    },
  );
});
