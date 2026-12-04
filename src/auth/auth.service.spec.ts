import { Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';

import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { RefreshTokensService } from './refresh-tokens.service';

describe('AuthService', () => {
  const users = { create: jest.fn(), findCredentialsByEmail: jest.fn() };
  const refreshTokens = {
    createSession: jest.fn(),
    rotate: jest.fn(),
    revokeSession: jest.fn(),
  };
  const jwt = { signAsync: jest.fn() };
  const config: Record<string, number> = {
    JWT_EXPIRES_IN: 900,
    REFRESH_TOKEN_EXPIRES_IN: 604_800,
  };
  let service: AuthService;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await argon2.hash('correct password');
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jwt.signAsync.mockResolvedValue('access');

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: RefreshTokensService, useValue: refreshTokens },
        { provide: JwtService, useValue: jwt },
        {
          provide: ConfigService,
          useValue: { get: (name: string) => config[name] },
        },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
    await service.onModuleInit();
  });

  const tokens = (refreshToken: string) => ({
    accessToken: 'access',
    tokenType: 'Bearer',
    expiresIn: 900,
    refreshToken,
    refreshExpiresIn: 604_800,
    userId: 'user-1',
  });

  it('stores an argon2id hash and returns no password data', async () => {
    users.create.mockImplementation((newUser: object) =>
      Promise.resolve({
        ...newUser,
        id: 'user-1',
        createdAt: new Date('2026-01-02T03:04:05.000Z'),
      }),
    );

    const response = await service.register({
      email: 'a@example.test',
      password: 'correct password',
      displayName: 'A',
    });

    const [stored] = users.create.mock.calls[0] as [{ passwordHash: string }];
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(
      argon2.verify(stored.passwordHash, 'correct password'),
    ).resolves.toBe(true);
    expect(response).toEqual({
      id: 'user-1',
      email: 'a@example.test',
      displayName: 'A',
      createdAt: '2026-01-02T03:04:05.000Z',
    });
  });

  it('issues both tokens for the right password', async () => {
    users.findCredentialsByEmail.mockResolvedValue({
      id: 'user-1',
      passwordHash,
    });
    refreshTokens.createSession.mockResolvedValue('refresh');

    await expect(
      service.login({
        email: 'a@example.test',
        password: 'correct password',
      }),
    ).resolves.toEqual(tokens('refresh'));
    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: 'user-1' });
  });

  it.each([
    ['a wrong password', () => ({ id: 'user-1', passwordHash })],
    ['an unknown email', () => null],
  ])('rejects %s with the same message', async (_case, found) => {
    users.findCredentialsByEmail.mockResolvedValue(found());

    await expect(
      service.login({ email: 'a@example.test', password: 'wrong password' }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    expect(refreshTokens.createSession).not.toHaveBeenCalled();
  });

  it('returns a new pair on refresh', async () => {
    refreshTokens.rotate.mockResolvedValue({
      userId: 'user-1',
      refreshToken: 'next',
    });

    await expect(service.refresh({ refreshToken: 'old' })).resolves.toEqual(
      tokens('next'),
    );
    expect(refreshTokens.rotate).toHaveBeenCalledWith('old');
  });

  it('revokes the session on logout', async () => {
    await service.logout({ refreshToken: 'old' });

    expect(refreshTokens.revokeSession).toHaveBeenCalledWith('old');
  });
});
