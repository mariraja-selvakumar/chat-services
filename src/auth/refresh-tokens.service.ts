import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull } from 'typeorm';

import { EnvironmentVariables } from '../config/environment';
import { RefreshToken } from './entities/refresh-token.entity';

export interface RotatedToken {
  userId: string;
  refreshToken: string;
}

function hashToken(token: string): string {
  // A fast hash is enough: the token is 32 random bytes, not a password.
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class RefreshTokensService {
  private readonly logger = new Logger(RefreshTokensService.name);
  private readonly lifetimeSeconds: number;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.lifetimeSeconds = config.get('REFRESH_TOKEN_EXPIRES_IN', {
      infer: true,
    });
  }

  /** Starts a new session and returns its first token. */
  createSession(userId: string): Promise<string> {
    return this.issue(this.dataSource.manager, userId, randomUUID());
  }

  /** Exchanges a token for the next one of the same session. */
  async rotate(token: string): Promise<RotatedToken> {
    const rotated = await this.withSessionLock(
      token,
      async (manager, current): Promise<RotatedToken | null> => {
        const { id, userId, sessionId } = current;

        if (current.usedAt) {
          // Someone holds a copy. Returning, not throwing, commits this.
          await this.revoke(manager, sessionId);
          this.logger.warn(
            `Refresh token reused by user ${userId}; session revoked`,
          );
          return null;
        }
        if (current.revokedAt || current.expiresAt <= new Date()) return null;

        const claimed = await manager.update(
          RefreshToken,
          { id, usedAt: IsNull(), revokedAt: IsNull() },
          { usedAt: new Date() },
        );
        if (claimed.affected !== 1) return null;

        return {
          userId,
          refreshToken: await this.issue(manager, userId, sessionId),
        };
      },
    );

    if (!rotated) throw new UnauthorizedException('Invalid refresh token');
    return rotated;
  }

  /** Ends the token's session. An unknown token is ignored. */
  async revokeSession(token: string): Promise<void> {
    await this.withSessionLock(token, async (manager, current) => {
      await this.revoke(manager, current.sessionId);
      return null;
    });
  }

  /**
   * Runs `work` in a transaction that holds a lock on the token's session, so a
   * revocation cannot miss a token that a concurrent rotation is creating.
   * Returns null for an unknown token.
   */
  private withSessionLock<T>(
    token: string,
    work: (manager: EntityManager, current: RefreshToken) => Promise<T>,
  ): Promise<T | null> {
    const tokenHash = hashToken(token);

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const found = await manager.findOneBy(RefreshToken, { tokenHash });
      if (!found) return null;

      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [found.sessionId],
      );
      // Read again: the row may have changed while waiting for the lock.
      const current = await manager.findOneByOrFail(RefreshToken, {
        id: found.id,
      });
      return work(manager, current);
    });
  }

  private async issue(
    manager: EntityManager,
    userId: string,
    sessionId: string,
  ): Promise<string> {
    const token = randomBytes(32).toString('base64url');

    await manager.insert(RefreshToken, {
      userId,
      sessionId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + this.lifetimeSeconds * 1000),
    });
    return token;
  }

  private async revoke(
    manager: EntityManager,
    sessionId: string,
  ): Promise<void> {
    await manager.update(
      RefreshToken,
      { sessionId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
