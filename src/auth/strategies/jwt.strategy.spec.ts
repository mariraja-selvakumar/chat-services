import { randomUUID } from 'node:crypto';

import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { EnvironmentVariables } from '../../config/environment';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  const strategy = new JwtStrategy({
    get: () => 'x'.repeat(32),
  } as unknown as ConfigService<EnvironmentVariables, true>);
  const sub = randomUUID();

  it('identifies the caller by the subject', () => {
    expect(strategy.validate({ sub, exp: 1 })).toEqual({ userId: sub });
  });

  it.each([
    ['no subject', { exp: 1 }],
    ['a subject that is not a UUID', { sub: 'admin', exp: 1 }],
    ['no expiry', { sub }],
  ])('rejects a token with %s', (_case, payload) => {
    expect(() => strategy.validate(payload)).toThrow(UnauthorizedException);
  });
});
