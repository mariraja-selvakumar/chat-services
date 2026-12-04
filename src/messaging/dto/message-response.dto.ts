import { ApiProperty } from '@nestjs/swagger';

import { LastSeenDto } from './last-seen.dto';

export class MessageResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ format: 'uuid' })
  chatId!: string;

  @ApiProperty({ format: 'uuid' })
  senderId!: string;

  @ApiProperty()
  content!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', format: 'date-time' },
    description: 'User ID to the time they read the message',
  })
  readBy!: Record<string, string>;
}

export class MessageListDto {
  @ApiProperty({ type: [MessageResponseDto] })
  items!: MessageResponseDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;

  @ApiProperty({ type: [LastSeenDto] })
  lastSeen!: LastSeenDto[];
}
