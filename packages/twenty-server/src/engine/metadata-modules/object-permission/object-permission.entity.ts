import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { type RecordAccessPolicy } from 'twenty-shared/types';

import { ADD_RECORD_ACCESS_POLICY_STATE_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-42/add-record-access-policy-state-to-object-permission-upgrade-command-name.constant';
import { ADD_RECORD_ACCESS_POLICY_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-42/add-record-access-policy-to-object-permission-upgrade-command-name.constant';
import { WasIntroducedInUpgrade } from 'src/engine/core-modules/upgrade/decorators/was-introduced-in-upgrade.decorator';
import { ObjectMetadataEntity } from 'src/engine/metadata-modules/object-metadata/object-metadata.entity';
import { RoleEntity } from 'src/engine/metadata-modules/role/role.entity';
import { SyncableEntity } from 'src/engine/workspace-manager/types/syncable-entity.interface';
import { type JsonbProperty } from 'src/engine/workspace-manager/workspace-migration/universal-flat-entity/types/jsonb-property.type';

@Entity('objectPermission')
@Unique('IDX_OBJECT_PERMISSION_OBJECT_METADATA_ID_ROLE_ID_UNIQUE', [
  'objectMetadataId',
  'roleId',
])
@Index('IDX_OBJECT_PERMISSION_WORKSPACE_ID_ROLE_ID', ['workspaceId', 'roleId'])
export class ObjectPermissionEntity extends SyncableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: false, type: 'uuid' })
  roleId: string;

  @ManyToOne(() => RoleEntity, (role) => role.objectPermissions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'roleId' })
  role: Relation<RoleEntity>;

  @Column({ nullable: false, type: 'uuid' })
  objectMetadataId: string;

  @ManyToOne(
    () => ObjectMetadataEntity,
    (objectMetadata) => objectMetadata.objectPermissions,
    {
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'objectMetadataId' })
  objectMetadata: Relation<ObjectMetadataEntity>;

  @Column({ nullable: true, type: 'boolean' })
  canReadObjectRecords?: boolean | null;

  @Column({ nullable: true, type: 'boolean' })
  canUpdateObjectRecords?: boolean | null;

  @Column({ nullable: true, type: 'boolean' })
  canSoftDeleteObjectRecords?: boolean | null;

  @Column({ nullable: true, type: 'boolean' })
  canDestroyObjectRecords?: boolean | null;

  // RecordAccessPolicy; null keeps the native behaviour of seeing every record
  @WasIntroducedInUpgrade({
    upgradeCommandName:
      ADD_RECORD_ACCESS_POLICY_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME,
  })
  @Column({ nullable: true, type: 'jsonb' })
  recordAccessPolicy: JsonbProperty<RecordAccessPolicy> | null;

  // lifecycle marker: a null JSONB policy is only open when the state says it
  // was never defined or explicitly cleared; nullable keeps pre-backfill rows
  // distinguishable from a decided state
  @WasIntroducedInUpgrade({
    upgradeCommandName:
      ADD_RECORD_ACCESS_POLICY_STATE_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME,
  })
  @Column({ nullable: true, type: 'varchar', length: 32 })
  recordAccessPolicyState:
    | 'never_defined'
    | 'active'
    | 'cleared'
    | null;

  // object universal identifiers whose object-level permissions cap this one
  @WasIntroducedInUpgrade({
    upgradeCommandName:
      ADD_RECORD_ACCESS_POLICY_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME,
  })
  @Column({ nullable: true, type: 'uuid', array: true })
  inheritsObjectPermissionsFrom: string[] | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
