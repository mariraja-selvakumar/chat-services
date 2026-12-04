import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { isUUID } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';

import type { AuthenticatedUser } from '../../common/current-user.decorator';
import { EnvironmentVariables } from '../../config/environment';

/** Signing and verification must agree on this. */
export const JWT_ALGORITHM = 'HS256';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService<EnvironmentVariables, true>) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_SECRET', { infer: true }),
      issuer: config.get('JWT_ISSUER', { infer: true }),
      audience: config.get('JWT_AUDIENCE', { infer: true }),
      algorithms: [JWT_ALGORITHM],
      ignoreExpiration: false,
    });
  }

  /** Runs after the signature and claims above have been verified. */
  validate(payload: { sub?: unknown; exp?: unknown }): AuthenticatedUser {
    // The library checks "exp" only when present, so require it here.
    if (!isUUID(payload.sub) || typeof payload.exp !== 'number') {
      throw new UnauthorizedException();
    }
    return { userId: payload.sub as string };
  }
}
