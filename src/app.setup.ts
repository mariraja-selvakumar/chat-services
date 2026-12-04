import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import helmet from 'helmet';

import { EnvironmentVariables } from './config/environment';

export function openApiOptions(): Omit<OpenAPIObject, 'paths'> {
  return (
    new DocumentBuilder()
      .setTitle('chat-services')
      .setVersion('0.0.1')
      // Protected controllers opt in with @ApiBearerAuth().
      .addBearerAuth()
      .addGlobalResponse(
        { status: 500, description: 'Unexpected error' },
        {
          status: 503,
          description: 'A data store is temporarily unavailable',
        },
      )
      .build()
  );
}

/** Application settings shared by the real bootstrap and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.enableShutdownHooks();
  // Must come before anything that registers routes.
  app.use(helmet());

  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    SwaggerModule.setup('docs', app, () =>
      SwaggerModule.createDocument(app, openApiOptions()),
    );
  }
}
