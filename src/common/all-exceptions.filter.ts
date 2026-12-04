import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

import { isDatabaseUnavailable } from '../database/database-unavailable';
import { isFirestoreUnavailable } from '../firebase/firestore-unavailable';

// The body parser quotes the request in its message, which can include a
// password. Nest keeps the parser's error as the cause.
function isUnparsableBody(error: HttpException): boolean {
  const cause = error.cause as { type?: unknown } | undefined;
  return cause?.type === 'entity.parse.failed';
}

/**
 * Passes HTTP exceptions through, except that a parser's message is replaced.
 * Anything else is logged and
 * answered with a generic 503 (data store unreachable) or 500, so internal
 * details never reach the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response: unknown = host.switchToHttp().getResponse();
    const { httpAdapter } = this.adapterHost;

    if (exception instanceof HttpException) {
      const safe = isUnparsableBody(exception)
        ? new BadRequestException('Request body is not valid JSON')
        : exception;
      const status = safe.getStatus();
      const body = safe.getResponse();
      httpAdapter.reply(
        response,
        typeof body === 'string' ? { statusCode: status, message: body } : body,
        status,
      );
      return;
    }

    this.logger.error(
      'Unhandled exception',
      exception instanceof Error ? exception.stack : typeof exception,
    );
    const unavailable =
      isDatabaseUnavailable(exception) || isFirestoreUnavailable(exception);
    const failure = unavailable
      ? new ServiceUnavailableException('Service temporarily unavailable')
      : new InternalServerErrorException('Internal server error');
    httpAdapter.reply(response, failure.getResponse(), failure.getStatus());
  }
}
