import { ApiProperty } from '@nestjs/swagger';

import { ChatResponseDto } from '../../chats/dto/chat-response.dto';

export class LastMessageDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ format: 'uuid' })
  senderId!: string;

  @ApiProperty()
  preview!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class ChatListItemDto extends ChatResponseDto {
  @ApiProperty({ type: LastMessageDto, nullable: true })
  lastMessage!: LastMessageDto | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Direct chats only',
  })
  participantLastSeenAt!: string | null;
}

export class ChatListDto {
  @ApiProperty({ type: [ChatListItemDto] })
  items!: ChatListItemDto[];
}
