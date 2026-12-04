import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsString,
  IsUUID,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

import {
  LowercasedIds,
  StorableText,
  Trimmed,
} from '../../common/string-rules';
import { MAX_GROUP_MEMBERS, MAX_GROUP_NAME_LENGTH } from '../chat-limits';
import type { ChatType } from '../entities/chat.entity';

const CHAT_TYPES: ChatType[] = ['direct', 'group'];

/** Required for one chat type, and rejected for the other. */
function OnlyFor(type: ChatType): PropertyDecorator {
  return applyDecorators(
    ValidateIf(
      (dto: CreateChatDto, value: unknown) =>
        dto.type === type || value !== undefined,
    ),
    ValidateBy({
      name: 'onlyForType',
      validator: {
        validate: (_value, args) =>
          (args?.object as CreateChatDto | undefined)?.type === type,
        defaultMessage: () => `$property is only allowed for a ${type} chat`,
      },
    }),
  );
}

export class CreateChatDto {
  @ApiProperty({ enum: CHAT_TYPES })
  @IsIn(CHAT_TYPES)
  type!: ChatType;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Direct chats only. Your own ID creates a self chat.',
  })
  @LowercasedIds()
  @OnlyFor('direct')
  @IsUUID()
  participantId?: string;

  @ApiPropertyOptional({
    description: 'Groups only',
    minLength: 1,
    maxLength: MAX_GROUP_NAME_LENGTH,
  })
  @Trimmed()
  @OnlyFor('group')
  @IsString()
  @IsNotEmpty()
  @StorableText(MAX_GROUP_NAME_LENGTH)
  name?: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAX_GROUP_MEMBERS - 1,
    uniqueItems: true,
    description: 'Groups only: the other members, not including yourself',
  })
  @LowercasedIds()
  @OnlyFor('group')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_GROUP_MEMBERS - 1)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  participantIds?: string[];
}
