import { randomBytes } from 'node:crypto';

import {
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';

import { EnvironmentVariables } from '../config/environment';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { TokenResponseDto } from './dto/token-response.dto';
import { RefreshTokensService } from './refresh-tokens.service';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessSeconds: number;
  private readonly refreshSeconds: number;
  private dummyHash = '';

  constructor(
    private readonly usersService: UsersService,
    private readonly refreshTokens: RefreshTokensService,
    private readonly jwtService: JwtService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.accessSeconds = config.get('JWT_EXPIRES_IN', { infer: true });
    this.refreshSeconds = config.get('REFRESH_TOKEN_EXPIRES_IN', {
      infer: true,
    });
  }

  async onModuleInit(): Promise<void> {
    this.dummyHash = await argon2.hash(randomBytes(32));
  }

  async register(dto: RegisterDto): Promise<UserResponseDto> {
    const user = await this.usersService.create({
      email: dto.email,
      passwordHash: await argon2.hash(dto.password),
      displayName: dto.displayName,
    });

    // Listed field by field so that the hash can never slip into a response.
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async login(dto: LoginDto): Promise<TokenResponseDto> {
    const user = await this.usersService.findCredentialsByEmail(dto.email);
    // Verify even for an unknown email, so timing does not reveal who exists.
    const matches = await argon2.verify(
      user?.passwordHash ?? this.dummyHash,
      dto.password,
    );

    if (!user || !matches) {
      this.logger.warn('Login failed');
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.tokensFor(
      user.id,
      await this.refreshTokens.createSession(user.id),
    );
  }

  async refresh(dto: RefreshTokenDto): Promise<TokenResponseDto> {
    const { userId, refreshToken } = await this.refreshTokens.rotate(
      dto.refreshToken,
    );
    return this.tokensFor(userId, refreshToken);
  }

  logout(dto: RefreshTokenDto): Promise<void> {
    return this.refreshTokens.revokeSession(dto.refreshToken);
  }

  private async tokensFor(
    userId: string,
    refreshToken: string,
  ): Promise<TokenResponseDto> {
    return {
      accessToken: await this.jwtService.signAsync({ sub: userId }),
      tokenType: 'Bearer',
      expiresIn: this.accessSeconds,
      refreshToken,
      refreshExpiresIn: this.refreshSeconds,
      userId,
    };
  }
}
