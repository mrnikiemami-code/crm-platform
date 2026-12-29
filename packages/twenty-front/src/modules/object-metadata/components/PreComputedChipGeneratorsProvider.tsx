import React, { useMemo } from 'react';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';

import { allowExternalCompanyIconsState } from '@/client-config/states/allowExternalCompanyIcons';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { PreComputedChipGeneratorsContext } from '@/object-metadata/contexts/PreComputedChipGeneratorsContext';
import { objectMetadataItemsSelector } from '@/object-metadata/states/objectMetadataItemsSelector';
import { getRecordChipGenerators } from '@/object-record/utils/getRecordChipGenerators';

export const PreComputedChipGeneratorsProvider = ({
  children,
}: React.PropsWithChildren) => {
  const objectMetadataItems = useAtomStateValue(objectMetadataItemsSelector);
  const locale = useAtomStateValue(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;
  const allowExternalCompanyIcons = useAtomStateValue(
    allowExternalCompanyIconsState,
  );
  const { chipGeneratorPerObjectPerField, identifierChipGeneratorPerObject } =
    useMemo(() => {
      return getRecordChipGenerators(
        objectMetadataItems,
        allowExternalCompanyIcons,
        locale,
      );
    }, [allowExternalCompanyIcons, objectMetadataItems, locale]);

  return (
    <>
      <PreComputedChipGeneratorsContext.Provider
        value={{
          chipGeneratorPerObjectPerField,
          identifierChipGeneratorPerObject,
        }}
      >
        {children}
      </PreComputedChipGeneratorsContext.Provider>
    </>
  );
};
