import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';

import { User } from '../../users/entities/user.entity';
import { Chat } from './chat.entity';

export type ChatMemberRole = 'admin' | 'member';

@Entity({ name: 'chat_members' })
@Index('idx_chat_members_user_id', ['userId'])
// At most one admin per chat.
@Index('uq_chat_members_admin', ['chatId'], {
  unique: true,
  where: `"role" = 'admin'`,
})
@Check('chk_chat_members_role', `"role" IN ('admin', 'member')`)
export class ChatMember {
  @PrimaryColumn({
    name: 'chat_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_chat_members',
  })
  chatId!: string;

  @PrimaryColumn({
    name: 'user_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_chat_members',
  })
  userId!: string;

  @Column({ type: 'varchar', length: 10, default: 'member' })
  role!: ChatMemberRole;

  @CreateDateColumn({ name: 'joined_at', type: 'timestamptz' })
  joinedAt!: Date;

  /** Null means full history. Set only for members added later. */
  @Column({ name: 'history_from', type: 'timestamptz', nullable: true })
  historyFrom!: Date | null;

  @ManyToOne(() => Chat, (chat) => chat.members, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'chat_id',
    foreignKeyConstraintName: 'fk_chat_members_chat',
  })
  chat?: Relation<Chat>;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_chat_members_user',
  })
  user?: Relation<User>;
}
