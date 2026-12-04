import { ApiProperty } from '@nestjs/swagger';

import type { ChatType } from '../entities/chat.entity';

export class ParticipantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  displayName!: string;
}

export class ChatResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['direct', 'group'] })
  type!: ChatType;

  @ApiProperty({ type: String, nullable: true, description: 'Groups only' })
  name!: string | null;

  @ApiProperty({
    type: ParticipantDto,
    nullable: true,
    description: 'Direct chats: the other user, or yourself in a self chat',
  })
  participant!: ParticipantDto | null;

  @ApiProperty({ type: 'integer' })
  memberCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
