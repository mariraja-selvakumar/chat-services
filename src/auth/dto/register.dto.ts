import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, Length } from 'class-validator';

import {
  NormalizedEmail,
  StorableText,
  Trimmed,
} from '../../common/string-rules';

export class RegisterDto {
  @ApiProperty({ maxLength: 254, example: 'asha@example.com' })
  @NormalizedEmail()
  @IsEmail()
  @StorableText(254)
  email!: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @Length(8, 128)
  password!: string;

  @ApiProperty({ minLength: 1, maxLength: 100, example: 'Asha' })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @StorableText(100)
  displayName!: string;
}
