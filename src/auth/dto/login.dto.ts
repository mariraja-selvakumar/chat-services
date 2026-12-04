import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

import { NormalizedEmail, StorableText } from '../../common/string-rules';

export class LoginDto {
  @ApiProperty({ maxLength: 254, example: 'asha@example.com' })
  @NormalizedEmail()
  @IsString()
  @IsNotEmpty()
  @StorableText(254)
  email!: string;

  @ApiProperty({ maxLength: 128 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}
