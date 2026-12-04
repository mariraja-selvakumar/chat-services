import { ApiProperty } from '@nestjs/swagger';

export class LastSeenDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ format: 'date-time' })
  lastSeenAt!: string;
}

export class LastSeenResponseDto extends LastSeenDto {
  @ApiProperty({ format: 'uuid' })
  chatId!: string;
}
