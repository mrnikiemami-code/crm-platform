import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  shift,
  size,
  useFloating,
} from '@floating-ui/react';
import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';

import { FormFieldInputContainer } from '@/ui/input/components/FormFieldInputContainer';
import { FormFieldInputInnerContainer } from '@/object-record/record-field/ui/form-types/components/FormFieldInputInnerContainer';
import { FormFieldInputRowContainer } from '@/object-record/record-field/ui/form-types/components/FormFieldInputRowContainer';
import { FormFieldPlaceholder } from '@/object-record/record-field/ui/form-types/components/FormFieldPlaceholder';
import { VariableChipStandalone } from '@/object-record/record-field/ui/form-types/components/VariableChipStandalone';
import { type VariablePickerComponent } from '@/object-record/record-field/ui/form-types/types/VariablePickerComponent';
import { SELECT_FIELD_INPUT_SELECTABLE_LIST_COMPONENT_INSTANCE_ID } from '@/object-record/record-field/ui/meta-types/input/constants/SelectFieldInputSelectableListComponentInstanceId';
import { type FieldMultiSelectValue } from '@/object-record/record-field/ui/types/FieldMetadata';
import { MultiSelectDisplay } from '@/ui/field/display/components/MultiSelectDisplay';
import { MultiSelectInput } from '@/ui/field/input/components/MultiSelectInput';
import { Field, type SelectOption } from 'twenty-ui/primitives/input';
import { RootStackingContextZIndices } from '@/ui/layout/constants/RootStackingContextZIndices';
import { GenericDropdownContentWidth } from '@/ui/layout/dropdown/constants/GenericDropdownContentWidth';
import { OverlayContainer } from '@/ui/layout/overlay/components/OverlayContainer';
import { getFloatingReferenceScale } from '@/ui/layout/overlay/utils/getFloatingReferenceScale';
import { usePushFocusItemToFocusStack } from '@/ui/utilities/focus/hooks/usePushFocusItemToFocusStack';
import { useRemoveFocusItemFromFocusStackById } from '@/ui/utilities/focus/hooks/useRemoveFocusItemFromFocusStackById';
import { FocusComponentType } from '@/ui/utilities/focus/types/FocusComponentType';
import { isStandaloneVariableString } from 'twenty-shared/workflow';
import { isArray } from '@sniptt/guards';
import { useContext, useId, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { VisibilityHidden } from 'twenty-ui/primitives/accessibility';
import { IconChevronDown } from 'twenty-ui/icon';
import { ThemeContext, themeCssVariables } from 'twenty-ui/theme-constants';

type FormMultiSelectFieldInputProps = {
  label?: string;
  defaultValue: FieldMultiSelectValue | string | undefined;
  options: SelectOption[];
  onChange: (value: FieldMultiSelectValue | string) => void;
  VariablePicker?: VariablePickerComponent;
  readonly?: boolean;
  placeholder?: string;
  testId?: string;
  hint?: string;
  dropdownWidth?: number;
  fitDropdownToControl?: boolean;
};

const StyledFormFieldInputRowContainer = styled(FormFieldInputRowContainer)`
  height: auto;
  min-height: ${themeCssVariables.spacing[8]};
  &[data-compact] {
    height: ${themeCssVariables.spacing[8]};
  }
`;

const StyledMultiSelectDisplay = styled(MultiSelectDisplay)`
  flex-wrap: wrap;

  [data-compact] & {
    flex-wrap: nowrap;
    min-width: 0;
  }
`;

const StyledDisplayModeReadonlyContainer = styled.div`
  align-items: center;
  background: transparent;
  border: none;
  display: flex;
  font-family: inherit;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  width: 100%;
`;

const StyledDisplayModeContainer = styled.div`
  align-items: center;
  background: transparent;
  border: none;
  cursor: pointer;
  display: flex;
  font-family: inherit;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[2]};
  width: 100%;
`;

const StyledSelectInputContainer = styled.div`
  position: absolute;
  top: calc(100% + ${themeCssVariables.spacing[1]});
  z-index: 1;
`;

const StyledFloatingSelectInputContainer = styled.div`
  z-index: ${RootStackingContextZIndices.DropdownPortalBelowModal};
`;

const StyledFloatingOverlay = styled(OverlayContainer)`
  align-items: flex-start;
  box-sizing: border-box;
  max-height: var(--multi-select-available-height);
  overflow: auto;
  width: 100%;

  > * {
    min-width: 0;
  }
`;

const StyledPlaceholderContainer = styled.div`
  width: 100%;
`;

const safeParsedValue = (value: string) => {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

export const FormMultiSelectFieldInput = ({
  label,
  defaultValue,
  options,
  onChange,
  VariablePicker,
  readonly,
  placeholder,
  testId,
  hint,
  dropdownWidth,
  fitDropdownToControl = false,
}: FormMultiSelectFieldInputProps) => {
  const { theme } = useContext(ThemeContext);
  const instanceId = useId();

  const { pushFocusItemToFocusStack } = usePushFocusItemToFocusStack();
  const { removeFocusItemFromFocusStackById } =
    useRemoveFocusItemFromFocusStackById();

  const [draftValue, setDraftValue] = useState<
    | {
        type: 'static';
        value: FieldMultiSelectValue | string;
        editingMode: 'view' | 'edit';
      }
    | {
        type: 'variable';
        value: string;
      }
  >(
    isStandaloneVariableString(defaultValue)
      ? {
          type: 'variable',
          value: defaultValue,
        }
      : {
          type: 'static',
          value: isDefined(defaultValue) ? defaultValue : [],
          editingMode: 'view',
        },
  );

  const isEditingStaticValue =
    draftValue.type === 'static' && draftValue.editingMode === 'edit';

  const { refs, floatingStyles } = useFloating({
    open: fitDropdownToControl && isEditingStaticValue,
    placement: 'bottom-start',
    strategy: 'fixed',
    middleware: [
      offset(2),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply: ({ availableHeight, availableWidth, rects, elements }) => {
          elements.floating.style.width = `${Math.max(0, Math.min(rects.reference.width, availableWidth))}px`;
          elements.floating.style.setProperty(
            '--multi-select-available-height',
            `${Math.max(0, availableHeight) / getFloatingReferenceScale({ rects, elements })}px`,
          );
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });

  const handleDisplayModeClick = () => {
    if (draftValue.type !== 'static') {
      throw new Error(
        'This function can only be called when editing a static value.',
      );
    }

    setDraftValue({
      ...draftValue,
      editingMode: 'edit',
    });

    pushFocusItemToFocusStack({
      focusId: instanceId,
      component: {
        type: FocusComponentType.FORM_FIELD_INPUT,
        instanceId,
      },
      globalHotkeysConfig: {
        enableGlobalHotkeysConflictingWithKeyboard: false,
      },
    });
  };

  const onOptionSelected = (value: FieldMultiSelectValue) => {
    if (draftValue.type !== 'static') {
      throw new Error('Can only be called when editing a static value');
    }

    setDraftValue({
      type: 'static',
      value,
      editingMode: 'edit',
    });

    onChange(value);
  };

  const onCancel = () => {
    if (draftValue.type !== 'static') {
      throw new Error('Can only be called when editing a static value');
    }

    setDraftValue({
      ...draftValue,
      editingMode: 'view',
    });

    removeFocusItemFromFocusStackById({ focusId: instanceId });
  };

  const handleVariableTagInsert = (variableName: string) => {
    setDraftValue({
      type: 'variable',
      value: variableName,
    });

    onChange(variableName);
  };

  const handleUnlinkVariable = () => {
    setDraftValue({
      type: 'static',
      value: [],
      editingMode: 'view',
    });

    onChange([]);
  };

  const selectedNames =
    draftValue.type === 'static' && isDefined(draftValue.value)
      ? isArray(draftValue.value)
        ? draftValue.value
        : safeParsedValue(draftValue.value)
      : undefined;

  const selectedOptions =
    isDefined(selectedNames) && isDefined(options) && isArray(selectedNames)
      ? options.filter((option) =>
          selectedNames.some((name) => option.value === name),
        )
      : undefined;

  const placeholderText = placeholder ?? label;
  const selectInput = isEditingStaticValue && (
    <MultiSelectInput
      selectableListComponentInstanceId={
        SELECT_FIELD_INPUT_SELECTABLE_LIST_COMPONENT_INSTANCE_ID
      }
      focusId={instanceId}
      options={options}
      onCancel={onCancel}
      onOptionSelected={onOptionSelected}
      values={selectedNames}
      dropdownWidth={dropdownWidth ?? GenericDropdownContentWidth.ExtraLarge}
      fullWidth={fitDropdownToControl}
    />
  );

  return (
    <FormFieldInputContainer data-testid={testId}>
      {label ? <Field.Label>{label}</Field.Label> : null}

      <StyledFormFieldInputRowContainer
        data-compact={fitDropdownToControl || undefined}
      >
        <FormFieldInputInnerContainer
          ref={fitDropdownToControl ? refs.setReference : undefined}
          formFieldInputInstanceId={instanceId}
          hasRightElement={isDefined(VariablePicker) && !readonly}
          hoverable={!readonly}
        >
          {draftValue.type === 'static' ? (
            readonly ? (
              <StyledDisplayModeReadonlyContainer>
                {isDefined(selectedOptions) && selectedOptions.length > 0 ? (
                  <StyledMultiSelectDisplay
                    values={selectedNames}
                    options={selectedOptions}
                  />
                ) : (
                  <StyledPlaceholderContainer>
                    <FormFieldPlaceholder />
                  </StyledPlaceholderContainer>
                )}
                <IconChevronDown
                  size={theme.icon.size.md}
                  color={theme.font.color.light}
                />
              </StyledDisplayModeReadonlyContainer>
            ) : (
              <StyledDisplayModeContainer
                data-open={draftValue.editingMode === 'edit'}
                onClick={handleDisplayModeClick}
              >
                <VisibilityHidden>{t`Edit`}</VisibilityHidden>

                {isDefined(selectedOptions) && selectedOptions.length > 0 ? (
                  <StyledMultiSelectDisplay
                    values={selectedNames}
                    options={selectedOptions}
                  />
                ) : (
                  <StyledPlaceholderContainer>
                    <FormFieldPlaceholder>
                      {placeholderText}
                    </FormFieldPlaceholder>
                  </StyledPlaceholderContainer>
                )}
                <IconChevronDown
                  size={theme.icon.size.md}
                  color={theme.font.color.tertiary}
                />
              </StyledDisplayModeContainer>
            )
          ) : (
            <VariableChipStandalone
              rawVariableName={draftValue.value}
              onRemove={readonly ? undefined : handleUnlinkVariable}
            />
          )}
        </FormFieldInputInnerContainer>
        {fitDropdownToControl ? (
          isEditingStaticValue && (
            <FloatingPortal>
              <StyledFloatingSelectInputContainer
                data-floating-ui-viewport
                ref={refs.setFloating}
                style={floatingStyles}
              >
                <StyledFloatingOverlay>{selectInput}</StyledFloatingOverlay>
              </StyledFloatingSelectInputContainer>
            </FloatingPortal>
          )
        ) : (
          <StyledSelectInputContainer>
            {isEditingStaticValue && (
              <OverlayContainer>{selectInput}</OverlayContainer>
            )}
          </StyledSelectInputContainer>
        )}

        {VariablePicker && !readonly && (
          <VariablePicker
            instanceId={instanceId}
            onVariableSelect={handleVariableTagInsert}
          />
        )}
      </StyledFormFieldInputRowContainer>
      {hint ? <Field.Description>{hint}</Field.Description> : null}
    </FormFieldInputContainer>
  );
};
