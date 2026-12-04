import { randomUUID } from 'node:crypto';

import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import type { AuthenticatedUser } from '../../src/common/current-user.decorator';
import { CurrentUser } from '../../src/common/current-user.decorator';
import { createApp } from '../setup/create-app';
import { emptyTables, prepareTestDatabase } from '../setup/test-database';

// Test-only protected route: the application has none until Phase 4.
@Controller('probe')
class ProtectedController {
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}

const account = {
  email: 'asha@example.test',
  password: 'a long password',
  displayName: 'Asha',
};

const credentials = { email: account.email, password: account.password };

interface Tokens {
  accessToken: string;
  refreshToken: string;
  userId: string;
}

describe('Authentication (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    // Rate limits have their own suite.
    app = await createApp({
      controllers: [ProtectedController],
      override: (builder) =>
        builder
          .overrideGuard(ThrottlerGuard)
          .useValue({ canActivate: () => true }),
    });
    dataSource = app.get<DataSource>(getDataSourceToken());
    await prepareTestDatabase(dataSource);
  });

  afterEach(async () => {
    await emptyTables(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/auth/${path}`).send(body);

  const me = (authorization?: string) => {
    const call = request(app.getHttpServer()).get('/probe/me');
    return authorization ? call.set('Authorization', authorization) : call;
  };

  async function registerAndLogin(): Promise<Tokens> {
    await post('register', account).expect(201);
    const response = await post('login', credentials).expect(200);
    return response.body as Tokens;
  }

  describe('POST /auth/register', () => {
    it('creates a user and returns no password data', async () => {
      const response = await post('register', {
        ...account,
        email: '  Asha@Example.TEST ',
        displayName: '  Asha  ',
      }).expect(201);

      const body = response.body as Record<string, string>;
      expect(Object.keys(body).sort()).toEqual([
        'createdAt',
        'displayName',
        'email',
        'id',
      ]);
      expect(body).toMatchObject({
        email: 'asha@example.test',
        displayName: 'Asha',
      });
      expect(new Date(body.createdAt).toISOString()).toBe(body.createdAt);

      const [row] = await dataSource.query<{ password_hash: string }[]>(
        'SELECT password_hash FROM users',
      );
      expect(row.password_hash).toMatch(/^\$argon2id\$/);
    });

    it('answers 409 for a registered email in any letter case', async () => {
      await post('register', account).expect(201);

      await post('register', {
        ...account,
        email: 'ASHA@example.test',
      }).expect(409, {
        statusCode: 409,
        message: 'Email already registered',
        error: 'Conflict',
      });
    });

    it('creates one account for two simultaneous requests', async () => {
      const responses = await Promise.all([
        post('register', account),
        post('register', account),
      ]);

      expect(
        responses.map((response) => response.status).sort((a, b) => a - b),
      ).toEqual([201, 409]);
    });

    it.each([
      ['a missing email', { email: undefined }],
      ['an invalid email', { email: 'asha' }],
      ['an email with NUL', { email: 'a\u0000@example.test' }],
      ['a short password', { password: '1234567' }],
      ['a long password', { password: 'x'.repeat(129) }],
      ['a numeric password', { password: 123456789 }],
      ['a blank name', { displayName: '   ' }],
      ['a long name', { displayName: 'x'.repeat(101) }],
      ['a name too long for the column', { displayName: '❤️'.repeat(51) }],
      ['a name with NUL', { displayName: 'a\u0000b' }],
      ['an unknown property', { role: 'admin' }],
    ])('answers 400 for %s', async (_case, change) => {
      await post('register', { ...account, ...change }).expect(400);
    });

    it.each([
      ['the shortest password', { password: '12345678' }],
      ['the longest password', { password: 'x'.repeat(128) }],
      ['100 emoji as the name', { displayName: '😀'.repeat(100) }],
      ['unusual letters in the email', { email: 'İǅ@example.test' }],
    ])('accepts %s', async (_case, change) => {
      await post('register', { ...account, ...change }).expect(201);
    });
  });

  describe('POST /auth/login', () => {
    it('returns tokens that open protected routes', async () => {
      const response = await post('register', account).expect(201);
      const { id } = response.body as { id: string };

      const login = await post('login', {
        email: ' ASHA@example.test ',
        password: account.password,
      }).expect(200);

      expect(login.body).toEqual({
        accessToken: expect.any(String) as string,
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: expect.any(String) as string,
        refreshExpiresIn: 604_800,
        userId: id,
      });
      const { accessToken } = login.body as Tokens;
      await me(`Bearer ${accessToken}`).expect(200, { userId: id });

      const payload = app.get(JwtService).decode<object>(accessToken);
      expect(Object.keys(payload).sort()).toEqual([
        'aud',
        'exp',
        'iat',
        'iss',
        'sub',
      ]);
    });

    it('gives the same answer for a wrong password and unknown email', async () => {
      await post('register', account).expect(201);
      const expected = {
        statusCode: 401,
        message: 'Invalid email or password',
        error: 'Unauthorized',
      };

      await post('login', {
        email: account.email,
        password: 'not the password',
      }).expect(401, expected);
      await post('login', {
        email: 'nobody@example.test',
        password: account.password,
      }).expect(401, expected);
    });

    it.each([
      ['no password', { email: account.email }],
      ['an empty email', { email: '', password: 'x' }],
      ['an email with NUL', { email: 'a\u0000@b.test', password: 'x' }],
      [
        'an oversized password',
        { email: 'a@b.test', password: 'x'.repeat(129) },
      ],
    ])('answers 400 for %s', async (_case, body) => {
      await post('login', body).expect(400);
    });
  });

  describe('refresh and logout', () => {
    it('exchanges the refresh token for a new pair', async () => {
      const first = await registerAndLogin();

      const response = await post('refresh', {
        refreshToken: first.refreshToken,
      }).expect(200);
      const second = response.body as Tokens;

      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(second.userId).toBe(first.userId);
      await me(`Bearer ${second.accessToken}`).expect(200);
    });

    it('ends the session when a used token is presented again', async () => {
      const first = await registerAndLogin();
      const response = await post('refresh', {
        refreshToken: first.refreshToken,
      }).expect(200);
      const second = response.body as Tokens;

      await post('refresh', { refreshToken: first.refreshToken }).expect(401);

      await post('refresh', { refreshToken: second.refreshToken }).expect(401, {
        statusCode: 401,
        message: 'Invalid refresh token',
        error: 'Unauthorized',
      });
    });

    it('logs out one session and leaves the others', async () => {
      const phone = await registerAndLogin();
      const login = await post('login', credentials).expect(200);
      const laptop = login.body as Tokens;

      await post('logout', { refreshToken: phone.refreshToken }).expect(204);
      await post('logout', { refreshToken: phone.refreshToken }).expect(204);
      await post('logout', { refreshToken: 'unknown' }).expect(204);

      await post('refresh', { refreshToken: phone.refreshToken }).expect(401);
      await post('refresh', { refreshToken: laptop.refreshToken }).expect(200);
    });

    it.each(['refresh', 'logout'])(
      'answers 400 for a bad body to %s',
      async (path) => {
        await post(path, {}).expect(400);
        await post(path, { refreshToken: '' }).expect(400);
        await post(path, { refreshToken: 'x'.repeat(201) }).expect(400);
      },
    );
  });

  describe('protected routes', () => {
    function sign(options: JwtSignOptions = {}, payload?: object): string {
      const config = app.get(ConfigService);
      return new JwtService().sign(payload ?? { sub: randomUUID() }, {
        secret: config.get<string>('JWT_SECRET'),
        issuer: 'chat-services',
        audience: 'chat-services-api',
        ...(payload && 'exp' in payload ? {} : { expiresIn: 60 }),
        ...options,
      });
    }

    function expiredPayload(): object {
      return { sub: randomUUID(), exp: Math.floor(Date.now() / 1000) - 1 };
    }

    it('accepts a correctly signed token', async () => {
      await me(`Bearer ${sign()}`).expect(200);
    });

    it.each([
      ['no header', () => undefined],
      ['another scheme', () => `Basic ${sign()}`],
      ['a bare token', () => sign()],
      ['a malformed token', () => 'Bearer not.a.token'],
      ['an expired token', () => `Bearer ${sign({}, expiredPayload())}`],
      ['another secret', () => `Bearer ${sign({ secret: 'y'.repeat(32) })}`],
      ['another issuer', () => `Bearer ${sign({ issuer: 'elsewhere' })}`],
      ['another audience', () => `Bearer ${sign({ audience: 'elsewhere' })}`],
      ['another algorithm', () => `Bearer ${sign({ algorithm: 'HS384' })}`],
      [
        'no signature',
        () => {
          const [, payload] = sign().split('.');
          const header = Buffer.from('{"alg":"none","typ":"JWT"}').toString(
            'base64url',
          );
          return `Bearer ${header}.${payload}.`;
        },
      ],
      [
        'a changed payload',
        () => {
          const [header, , signature] = sign().split('.');
          const payload = sign().split('.')[1];
          return `Bearer ${header}.${payload}.${signature}`;
        },
      ],
    ])('answers 401 for %s', async (_case, authorization) => {
      await me(authorization()).expect(401);
    });

    it('answers 401 for a token that never expires', async () => {
      const config = app.get(ConfigService);
      const token = new JwtService().sign(
        { sub: randomUUID() },
        {
          secret: config.get<string>('JWT_SECRET'),
          issuer: 'chat-services',
          audience: 'chat-services-api',
        },
      );

      await me(`Bearer ${token}`).expect(401);
    });
  });
});
