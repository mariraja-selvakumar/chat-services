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

describe('validateEnvironment', () => {
  it('applies defaults to everything optional', () => {
    expect(validateEnvironment({ ...database })).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      SWAGGER_ENABLED: false,
      DB_PORT: 5432,
      DB_SSL: false,
    });
  });

  it('converts strings to typed values', () => {
    const environment = validateEnvironment({
      ...database,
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
      ...database,
      SWAGGER_ENABLED: 'false',
      DB_SSL: 'false',
    });

    expect(environment.SWAGGER_ENABLED).toBe(false);
    expect(environment.DB_SSL).toBe(false);
  });

  it.each(['DB_HOST', 'DB_USERNAME', 'DB_PASSWORD', 'DB_NAME'] as const)(
    'requires %s',
    (name) => {
      for (const value of [undefined, '']) {
        expect(() =>
          validateEnvironment({ ...database, [name]: value }),
        ).toThrow(new RegExp(`Invalid environment configuration: .*${name}`));
      }
    },
  );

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
  ])('rejects %s="%s" and names the variable', (name, value) => {
    expect(() => validateEnvironment({ ...database, [name]: value })).toThrow(
      new RegExp(`Invalid environment configuration: .*${name}`),
    );
  });

  it('does not echo the rejected value', () => {
    expect(() =>
      validateEnvironment({ ...database, PORT: 'super-secret' }),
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
