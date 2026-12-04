import { validateEnvironment } from './environment';

describe('validateEnvironment', () => {
  it('applies defaults when nothing is set', () => {
    expect(validateEnvironment({})).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      SWAGGER_ENABLED: false,
    });
  });

  it('converts strings to typed values', () => {
    const environment = validateEnvironment({
      NODE_ENV: 'production',
      PORT: '8081',
      SWAGGER_ENABLED: 'true',
    });

    expect(environment).toMatchObject({
      NODE_ENV: 'production',
      PORT: 8081,
      SWAGGER_ENABLED: true,
    });
  });

  it('reads "false" as false', () => {
    expect(
      validateEnvironment({ SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED,
    ).toBe(false);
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
  ])('rejects %s="%s" and names the variable', (name, value) => {
    expect(() => validateEnvironment({ [name]: value })).toThrow(
      new RegExp(`Invalid environment configuration: .*${name}`),
    );
  });

  it('does not echo the rejected value', () => {
    expect(() => validateEnvironment({ PORT: 'super-secret' })).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('super-secret') as string,
      }) as Error,
    );
  });
});
