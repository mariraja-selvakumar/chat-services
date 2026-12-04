import {
  ArgumentsHost,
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

/**
 * Passes HTTP exceptions through unchanged. Anything else is logged and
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
      const status = exception.getStatus();
      const body = exception.getResponse();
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
