import { ApiProperty } from '@nestjs/swagger';

export class ReadReceiptDto {
  @ApiProperty()
  messageId!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ format: 'date-time' })
  readAt!: string;
}
