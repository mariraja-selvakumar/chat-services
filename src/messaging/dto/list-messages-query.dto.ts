import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MESSAGE_ID_PATTERN,
} from '../message.limits';

export class ListMessagesQueryDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({
    description: 'A message ID; returns the messages older than it',
    pattern: MESSAGE_ID_PATTERN.source,
  })
  @IsOptional()
  @Matches(MESSAGE_ID_PATTERN, { message: 'before must be a message ID' })
  before?: string;
}
