import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

import { EnvironmentVariables } from './config/environment';

/** Application settings shared by the real bootstrap and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.enableShutdownHooks();
  // Must come before anything that registers routes.
  app.use(helmet());

  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    const options = new DocumentBuilder()
      .setTitle('chat-services')
      .setVersion('0.0.1')
      // Protected controllers opt in with @ApiBearerAuth().
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, () =>
      SwaggerModule.createDocument(app, options),
    );
  }
}
