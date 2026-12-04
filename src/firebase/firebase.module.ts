import { randomUUID } from 'node:crypto';

import { Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type App,
  applicationDefault,
  deleteApp,
  initializeApp,
} from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';

import { EnvironmentVariables } from '../config/environment';
import { FIREBASE_APP, FIRESTORE } from './firebase.tokens';

const MAX_RECONNECT_BACKOFF_MS = 5000;

@Module({
  providers: [
    {
      provide: FIREBASE_APP,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>): App =>
        // Credentials come from the environment, never from code (D-023).
        // The SDK itself honours FIRESTORE_EMULATOR_HOST.
        initializeApp(
          {
            credential: applicationDefault(),
            projectId: config.get('FIREBASE_PROJECT_ID', { infer: true }),
          },
          // Unique, so that several applications can exist in one test run.
          `chat-services-${randomUUID()}`,
        ),
    },
    {
      provide: FIRESTORE,
      inject: [FIREBASE_APP, ConfigService],
      useFactory: (
        app: App,
        config: ConfigService<EnvironmentVariables, true>,
      ): Firestore => {
        const firestore = getFirestore(
          app,
          config.get('FIRESTORE_DATABASE_ID', { infer: true }),
        );
        // By default the delay between reconnection attempts grows to two
        // minutes, which keeps requests failing long after an outage ends.
        firestore.settings({
          'grpc.max_reconnect_backoff_ms': MAX_RECONNECT_BACKOFF_MS,
        });
        return firestore;
      },
    },
  ],
  exports: [FIRESTORE],
})
export class FirebaseModule implements OnApplicationShutdown {
  constructor(@Inject(FIREBASE_APP) private readonly app: App) {}

  // Firestore.terminate() is deliberately not called: after an outage the SDK
  // is still retrying, and closing under it crashes the process on shutdown.
  async onApplicationShutdown(): Promise<void> {
    await deleteApp(this.app);
  }
}
