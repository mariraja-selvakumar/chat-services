import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';

import { AuthModule } from './auth/auth.module';
import { ChatsModule } from './chats/chats.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { RequestShapePipe } from './common/request-shape.pipe';
import { envFilePath } from './config/env-file';
import { validateEnvironment } from './config/environment';
import { DatabaseModule } from './database/database.module';
import { MessagingModule } from './messaging/messaging.module';
import { UserChatsModule } from './user-chats/user-chats.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePath(),
      validate: validateEnvironment,
    }),
    DatabaseModule,
    AuthModule,
    ChatsModule,
    MessagingModule,
    UserChatsModule,
  ],
  providers: [
    // Pipes run in this order.
    { provide: APP_PIPE, useClass: RequestShapePipe },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
