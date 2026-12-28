import { MetadataReadability } from '@/types/MetadataReadability';
import { MetadataWritability } from '@/types/MetadataWritability';

export const isRecordOwnershipObjectEligible = (objectMetadata: {
  isActive: boolean;
  isSystem: boolean;
  isRemote: boolean;
  isUIEditable: boolean;
  readability: MetadataReadability;
  writability: MetadataWritability;
}): boolean =>
  objectMetadata.isActive &&
  !objectMetadata.isSystem &&
  !objectMetadata.isRemote &&
  objectMetadata.isUIEditable &&
  objectMetadata.readability === MetadataReadability.OPEN &&
  objectMetadata.writability === MetadataWritability.OPEN;
