import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { formatExactPriceForDisplay } from '@/localization/utils/formatExactPriceForDisplay';
import { recordStoreFamilySelector } from '@/object-record/record-store/states/selectors/recordStoreFamilySelector';
import { useAtomFamilySelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilySelectorValue';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { SOURCE_LOCALE } from 'twenty-shared/translations';
import { useTextFieldDisplay } from '@/object-record/record-field/ui/meta-types/hooks/useTextFieldDisplay';
import { isFieldText } from '@/object-record/record-field/ui/types/guards/isFieldText';
import { TextDisplay } from 'twenty-ui/primitives/data-display';

const ExactPriceTextDisplay = ({
  recordId,
  amount,
  displayedMaxRows,
  isBasePrice = false,
}: {
  recordId: string;
  amount: string;
  displayedMaxRows?: number;
  isBasePrice?: boolean;
}) => {
  const locale = useAtomStateValue(currentWorkspaceMemberState)?.locale ?? SOURCE_LOCALE;
  const priceList = useAtomFamilySelectorValue(recordStoreFamilySelector, {
    recordId,
    fieldName: isBasePrice ? 'basePriceCurrencyCode' : 'priceList',
  }) as { currencyCode?: string } | string | null | undefined;
  const currencyCode = isBasePrice ? priceList : (typeof priceList === 'object' ? priceList?.currencyCode : undefined);

  return (
    <TextDisplay
      text={formatExactPriceForDisplay(amount, currencyCode, locale)}
      displayedMaxRows={displayedMaxRows}
    />
  );
};

export const TextFieldDisplay = () => {
  const { recordId, fieldValue, fieldDefinition, displayedMaxRows } =
    useTextFieldDisplay();

  const displayedMaxRowsFromSettings = isFieldText(fieldDefinition)
    ? fieldDefinition.metadata?.settings?.displayedMaxRows
    : undefined;

  const displayMaxRowCalculated = displayedMaxRows
    ? displayedMaxRows
    : displayedMaxRowsFromSettings;

  const isBasePrice = fieldDefinition.metadata.objectMetadataNameSingular === 'catalogItem' &&
    fieldDefinition.metadata.fieldName === 'basePriceExact';
  if (isBasePrice || (
    fieldDefinition.metadata.objectMetadataNameSingular === 'price' &&
    fieldDefinition.metadata.fieldName === 'unitPriceExact'
  )) {
    return (
      <ExactPriceTextDisplay
        recordId={recordId}
        amount={fieldValue}
        isBasePrice={isBasePrice}
        displayedMaxRows={displayMaxRowCalculated}
      />
    );
  }

  return (
    <TextDisplay text={fieldValue} displayedMaxRows={displayMaxRowCalculated} />
  );
};
