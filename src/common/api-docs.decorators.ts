import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiPayloadTooLargeResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';

/** What any route that reads a body can answer. */
export function ApiBodyErrors(): MethodDecorator & ClassDecorator {
  return applyDecorators(
    ApiPayloadTooLargeResponse({ description: 'Body larger than 100 kB' }),
    ApiUnsupportedMediaTypeResponse({
      description: 'Unsupported character set or content encoding',
    }),
  );
}

/** For routes bound to NoBodyDto, which Swagger would show as requiring one. */
export function ApiNoBody(): MethodDecorator {
  return ApiBody({
    required: false,
    description: 'No body. Any property is rejected with 400.',
    schema: { type: 'object', additionalProperties: false },
  });
}
