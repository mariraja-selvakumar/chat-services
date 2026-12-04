import { ApiProperty } from '@nestjs/swagger';

export class TokenResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ enum: ['Bearer'] })
  tokenType!: 'Bearer';

  @ApiProperty({ description: 'Access token lifetime in seconds' })
  expiresIn!: number;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty({ description: 'Refresh token lifetime in seconds' })
  refreshExpiresIn!: number;

  @ApiProperty({ format: 'uuid' })
  userId!: string;
}
