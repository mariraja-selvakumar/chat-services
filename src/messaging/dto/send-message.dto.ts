import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

import { StorableText } from '../../common/string-rules';
import { MAX_CONTENT_LENGTH } from '../message.limits';

export class SendMessageDto {
  @ApiProperty({ minLength: 1, maxLength: MAX_CONTENT_LENGTH })
  @IsString()
  // Not only whitespace. The content is otherwise stored as sent.
  @Matches(/\S/, { message: 'content should not be empty' })
  @StorableText(MAX_CONTENT_LENGTH)
  content!: string;
}
