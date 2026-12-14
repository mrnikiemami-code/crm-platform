import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { formatFieldMetadataItemAsFieldDefinition } from '@/object-metadata/utils/formatFieldMetadataItemAsFieldDefinition';
import { getFieldMetadataItemGqlFieldName } from '@/object-metadata/utils/getFieldMetadataItemGqlFieldName';
import { ExactAmountFormField, WorkspaceCurrencySelect } from '@/object-record/record-field/ui/form-types/components/FinancialRecordFieldInputs';
import { getFinancialTextFieldKind } from '@/object-record/record-field/ui/utils/financialTextField';
import { FormFieldInput } from '@/object-record/record-field/ui/components/FormFieldInput';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { styled } from '@linaria/react';
import { type JsonValue } from 'type-fest';
import { themeCssVariables } from 'twenty-ui/theme-constants';

const StyledFieldList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[3]};
`;

type RecordFormFieldInputsProps = {
  objectMetadataItem: EnrichedObjectMetadataItem;
  fieldMetadataItems: FieldMetadataItem[];
  draftRecord: Partial<ObjectRecord>;
  onFieldValueChange: (gqlFieldName: string, value: JsonValue) => void;
  onFieldValueClear: (gqlFieldName: string) => void;
  onFieldError?: (gqlFieldName: string, error: string | undefined) => void;
};

export const RecordFormFieldInputs = ({
  objectMetadataItem,
  fieldMetadataItems,
  draftRecord,
  onFieldValueChange,
  onFieldValueClear,
  onFieldError,
}: RecordFormFieldInputsProps) => (
  <StyledFieldList>
    {fieldMetadataItems.map((fieldMetadataItem) => {
      const gqlFieldName = getFieldMetadataItemGqlFieldName(fieldMetadataItem);

      const fieldKind = getFinancialTextFieldKind({
        objectMetadataNameSingular: objectMetadataItem.nameSingular,
        fieldName: fieldMetadataItem.name,
      });
      const rawValue = draftRecord[gqlFieldName];
      const textValue = typeof rawValue === 'string' ? rawValue : '';
      if (fieldKind === 'currency') {
        return (
          <WorkspaceCurrencySelect
            key={fieldMetadataItem.id}
            label={fieldMetadataItem.name === 'currencyCode' ? 'ارز' : fieldMetadataItem.label}
            value={textValue}
            selectDefault
            onChange={(code) => onFieldValueChange(gqlFieldName, code)}
            onError={(error) => onFieldError?.(gqlFieldName, error)}
          />
        );
      }
      if (fieldKind === 'amount-required' || fieldKind === 'amount-optional') {
        return (
          <ExactAmountFormField
            key={fieldMetadataItem.id}
            label={fieldMetadataItem.label}
            value={textValue}
            required={fieldKind === 'amount-required'}
            onChange={(value) => onFieldValueChange(gqlFieldName, value)}
            onError={(error) => onFieldError?.(gqlFieldName, error)}
          />
        );
      }
      return (
        <FormFieldInput
          key={fieldMetadataItem.id}
          field={formatFieldMetadataItemAsFieldDefinition({
            field: fieldMetadataItem,
            objectMetadataItem,
            showLabel: true,
          })}
          defaultValue={draftRecord[gqlFieldName]}
          onChange={(value) => onFieldValueChange(gqlFieldName, value)}
          onClear={() => onFieldValueClear(gqlFieldName)}
        />
      );
    })}
  </StyledFieldList>
);
