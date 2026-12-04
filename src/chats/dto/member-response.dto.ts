import { ApiProperty } from '@nestjs/swagger';

import type { ChatMemberRole } from '../entities/chat-member.entity';

export class MemberResponseDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty({ enum: ['admin', 'member'] })
  role!: ChatMemberRole;

  @ApiProperty({ format: 'date-time' })
  joinedAt!: string;
}

export class MemberListDto {
  @ApiProperty({ type: [MemberResponseDto] })
  items!: MemberResponseDto[];
}
