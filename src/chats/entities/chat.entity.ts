import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';

import { User } from '../../users/entities/user.entity';
import { ChatMember } from './chat-member.entity';

export type ChatType = 'direct' | 'group';

@Entity({ name: 'chats' })
@Unique('uq_chats_direct_key', ['directKey'])
@Check('chk_chats_type', `"type" IN ('direct', 'group')`)
@Check(
  'chk_chats_shape',
  `("type" = 'direct' AND "direct_key" IS NOT NULL AND "name" IS NULL) OR ("type" = 'group' AND "direct_key" IS NULL AND "name" IS NOT NULL)`,
)
export class Chat {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'pk_chats' })
  id!: string;

  /** A chat with oneself is a direct chat with one member. */
  @Column({ type: 'varchar', length: 10 })
  type!: ChatType;

  /** Groups only. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  name!: string | null;

  /** Direct chats only: both user IDs, sorted and joined with ":". */
  @Column({ name: 'direct_key', type: 'varchar', length: 73, nullable: true })
  directKey!: string | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdById!: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'fk_chats_created_by',
  })
  createdBy?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @OneToMany(() => ChatMember, (member) => member.chat)
  members?: Relation<ChatMember[]>;
}
