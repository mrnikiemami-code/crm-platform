import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { useObjectMetadataItem } from '@/object-metadata/hooks/useObjectMetadataItem';
import { getObjectRecordIdentifier } from '@/object-metadata/utils/getObjectRecordIdentifier';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { SOURCE_LOCALE } from 'twenty-shared/translations';

export const useMapToObjectRecordIdentifier = ({
  objectNameSingular,
  allowRequestsToTwentyIcons,
}: {
  objectNameSingular: string;
  allowRequestsToTwentyIcons: boolean;
}) => {
  const { objectMetadataItem } = useObjectMetadataItem({
    objectNameSingular,
  });
  const locale =
    useAtomStateValue(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;

  const mapToObjectRecordIdentifier = (record: ObjectRecord) => {
    return getObjectRecordIdentifier({
      objectMetadataItem,
      record,
      allowRequestsToTwentyIcons,
      locale,
    });
  };

  return { mapToObjectRecordIdentifier };
};
