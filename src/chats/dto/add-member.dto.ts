import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

import { LowercasedIds } from '../../common/string-rules';

export class AddMemberDto {
  @ApiProperty({ format: 'uuid' })
  @LowercasedIds()
  @IsUUID()
  userId!: string;
}
