import { ApiProperty } from '@nestjs/swagger';

import { ChatResponseDto } from '../../chats/dto/chat-response.dto';

export class ChatListItemDto extends ChatResponseDto {
  // Message data is stored in Firestore and is not read yet.
  @ApiProperty({ type: Object, nullable: true })
  lastMessage!: null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  participantLastSeenAt!: null;
}

export class ChatListDto {
  @ApiProperty({ type: [ChatListItemDto] })
  items!: ChatListItemDto[];
}
