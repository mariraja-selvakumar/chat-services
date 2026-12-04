import { Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';

import { RefreshToken } from '../../src/auth/entities/refresh-token.entity';
import { RefreshTokensService } from '../../src/auth/refresh-tokens.service';
import { validateDatabaseEnvironment } from '../../src/config/environment';
import { buildDataSourceOptions } from '../../src/database/database.options';
import { User } from '../../src/users/entities/user.entity';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';

const LIFETIME_SECONDS = 3600;

describe('RefreshTokensService (integration)', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let service: RefreshTokensService;
  let userId: string;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot(
          buildDataSourceOptions(validateDatabaseEnvironment(process.env)),
        ),
      ],
      providers: [
        RefreshTokensService,
        {
          provide: ConfigService,
          useValue: { get: () => LIFETIME_SECONDS },
        },
      ],
    }).compile();
    dataSource = moduleRef.get<DataSource>(getDataSourceToken());
    service = moduleRef.get(RefreshTokensService);
    await prepareTestDatabase(dataSource);
  });

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const user = await dataSource.getRepository(User).save({
      email: 'a@example.test',
      passwordHash: 'hash',
      displayName: 'A',
    });
    userId = user.id;
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await emptyTables(dataSource);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  const rows = () => dataSource.getRepository(RefreshToken).find();

  /** Tokens that could still be exchanged. */
  const usable = () =>
    dataSource
      .getRepository(RefreshToken)
      .countBy({ usedAt: IsNull(), revokedAt: IsNull() });

  const rejected = new UnauthorizedException('Invalid refresh token');

  it('stores only a hash, with an expiry', async () => {
    const token = await service.createSession(userId);

    const [row] = await rows();
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(token);
    const lifetime = row.expiresAt.getTime() - Date.now();
    expect(lifetime).toBeGreaterThan((LIFETIME_SECONDS - 60) * 1000);
    expect(lifetime).toBeLessThanOrEqual(LIFETIME_SECONDS * 1000);
  });

  it('rotates within the session, with a fresh expiry', async () => {
    const first = await service.createSession(userId);
    await dataSource.query(
      `UPDATE refresh_tokens SET expires_at = now() + interval '1 minute'`,
    );

    const next = await service.rotate(first);

    expect(next.userId).toBe(userId);
    expect(next.refreshToken).not.toBe(first);
    const all = await rows();
    expect(new Set(all.map((row) => row.sessionId)).size).toBe(1);
    await expect(usable()).resolves.toBe(1);
    const newest = all.find((row) => row.usedAt === null);
    expect(newest?.expiresAt.getTime()).toBeGreaterThan(
      Date.now() + 60 * 60 * 900,
    );
  });

  it('revokes the whole session when a used token comes back', async () => {
    const first = await service.createSession(userId);
    const { refreshToken: second } = await service.rotate(first);

    await expect(service.rotate(first)).rejects.toThrow(rejected);

    await expect(service.rotate(second)).rejects.toThrow(rejected);
    await expect(usable()).resolves.toBe(0);
  });

  it('leaves other sessions of the user alone', async () => {
    const phone = await service.createSession(userId);
    const laptop = await service.createSession(userId);
    await service.rotate(phone);

    await expect(service.rotate(phone)).rejects.toThrow(rejected);

    await expect(service.rotate(laptop)).resolves.toMatchObject({ userId });
  });

  it.each([
    ['an expired', `expires_at = now() - interval '1 second'`],
    ['a revoked', 'revoked_at = now()'],
  ])('rejects %s token', async (_case, change) => {
    const token = await service.createSession(userId);
    await dataSource.query(`UPDATE refresh_tokens SET ${change}`);

    await expect(service.rotate(token)).rejects.toThrow(rejected);
    await expect(rows()).resolves.toHaveLength(1);
  });

  it('rejects an unknown token, and ignores it on logout', async () => {
    await expect(service.rotate('unknown')).rejects.toThrow(rejected);
    await expect(service.revokeSession('unknown')).resolves.toBeUndefined();
  });

  it('revokes the session on logout, however often', async () => {
    const first = await service.createSession(userId);
    const { refreshToken: second } = await service.rotate(first);

    await service.revokeSession(second);
    await service.revokeSession(second);

    await expect(service.rotate(second)).rejects.toThrow(rejected);
    await expect(usable()).resolves.toBe(0);
  });

  it('lets at most one of two concurrent refreshes succeed', async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const token = await service.createSession(userId);

      const results = await Promise.allSettled([
        service.rotate(token),
        service.rotate(token),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
    }
    // The loser counts as reuse, so no session survives.
    await expect(usable()).resolves.toBe(0);
  });

  it.each([
    ['reuse of an old token', (old: string) => service.rotate(old)],
    ['logout', (old: string) => service.revokeSession(old)],
  ])('leaves no live token when %s races a rotation', async (_case, revoke) => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const old = await service.createSession(userId);
      const { refreshToken: current } = await service.rotate(old);

      await Promise.allSettled([service.rotate(current), revoke(old)]);

      await expect(usable()).resolves.toBe(0);
    }
  });
});
