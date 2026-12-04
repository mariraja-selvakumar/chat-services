import {
  validateDatabaseEnvironment,
  validateEnvironment,
} from './environment';

const database = {
  DB_HOST: 'localhost',
  DB_USERNAME: 'chat_app',
  DB_PASSWORD: 'not-a-real-password',
  DB_NAME: 'chat_services',
};

const required = {
  ...database,
  JWT_SECRET: 'x'.repeat(32),
  FIREBASE_PROJECT_ID: 'demo-chat-services',
};

describe('validateEnvironment', () => {
  it('applies defaults to everything optional', () => {
    expect(validateEnvironment({ ...required })).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      SWAGGER_ENABLED: false,
      DB_PORT: 5432,
      DB_SSL: false,
      JWT_EXPIRES_IN: 900,
      REFRESH_TOKEN_EXPIRES_IN: 604_800,
      JWT_ISSUER: 'chat-services',
      JWT_AUDIENCE: 'chat-services-api',
      FIRESTORE_DATABASE_ID: '(default)',
    });
  });

  it('converts strings to typed values', () => {
    const environment = validateEnvironment({
      ...required,
      NODE_ENV: 'production',
      PORT: '8081',
      SWAGGER_ENABLED: 'true',
      DB_PORT: '6543',
      DB_SSL: 'true',
    });

    expect(environment).toMatchObject({
      NODE_ENV: 'production',
      PORT: 8081,
      SWAGGER_ENABLED: true,
      DB_PORT: 6543,
      DB_SSL: true,
    });
  });

  it('reads "false" as false', () => {
    const environment = validateEnvironment({
      ...required,
      SWAGGER_ENABLED: 'false',
      DB_SSL: 'false',
    });

    expect(environment.SWAGGER_ENABLED).toBe(false);
    expect(environment.DB_SSL).toBe(false);
  });

  it.each([
    'DB_HOST',
    'DB_USERNAME',
    'DB_PASSWORD',
    'DB_NAME',
    'JWT_SECRET',
    'FIREBASE_PROJECT_ID',
  ] as const)('requires %s', (name) => {
    for (const value of [undefined, '']) {
      expect(() => validateEnvironment({ ...required, [name]: value })).toThrow(
        new RegExp(`Invalid environment configuration: .*${name}`),
      );
    }
  });

  it.each([
    ['NODE_ENV', 'staging'],
    ['PORT', 'abc'],
    ['PORT', ''],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '30.5'],
    ['SWAGGER_ENABLED', 'yes'],
    ['SWAGGER_ENABLED', '1'],
    ['DB_PORT', 'abc'],
    ['DB_SSL', 'yes'],
    ['JWT_SECRET', 'x'.repeat(31)],
    ['JWT_EXPIRES_IN', '0'],
    ['REFRESH_TOKEN_EXPIRES_IN', '7d'],
    ['JWT_ISSUER', ''],
    ['FIRESTORE_DATABASE_ID', ''],
  ])('rejects %s="%s" and names the variable', (name, value) => {
    expect(() => validateEnvironment({ ...required, [name]: value })).toThrow(
      new RegExp(`Invalid environment configuration: .*${name}`),
    );
  });

  it('does not echo the rejected value', () => {
    expect(() =>
      validateEnvironment({ ...required, PORT: 'super-secret' }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('super-secret') as string,
      }) as Error,
    );
  });
});

describe('validateDatabaseEnvironment', () => {
  it('needs only the database variables', () => {
    expect(
      validateDatabaseEnvironment({ ...database, PORT: 'ignored' }),
    ).toMatchObject(database);
  });
});
