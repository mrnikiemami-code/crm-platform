import { resolveTemplateCreationEditor } from '@/side-panel/pages/record-creation-form/utils/resolveTemplateCreationEditor';
import { Suspense, lazy } from 'react';
import { FrontComponentSkeletonLoader } from '@/front-components/components/FrontComponentSkeletonLoader';
import { frontComponentsSelector } from '@/front-components/states/frontComponentsSelector';

import { SIDE_PANEL_FOCUS_ID } from '@/side-panel/constants/SidePanelFocusId';
import { currentFocusIdSelector } from '@/ui/utilities/focus/states/currentFocusIdSelector';
import { useHotkeysOnFocusedElement } from '@/ui/utilities/hotkey/hooks/useHotkeysOnFocusedElement';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useObjectMetadataItemById } from '@/object-metadata/hooks/useObjectMetadataItemById';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { RecordFormFieldInputs } from '@/object-record/record-form/components/RecordFormFieldInputs';
import { useRecordCreationFormSettle } from '@/object-record/record-form/hooks/useRecordCreationFormSettle';
import { useRecordFormFieldMetadataItems } from '@/object-record/record-form/hooks/useRecordFormFieldMetadataItems';
import { computeRecordFormCreateRecordInput } from '@/object-record/record-form/utils/computeRecordFormCreateRecordInput';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { recordCreationFormDraftComponentState } from '@/side-panel/pages/record-creation-form/states/recordCreationFormDraftComponentState';
import { recordCreationFormRequestComponentState } from '@/side-panel/pages/record-creation-form/states/recordCreationFormRequestComponentState';
import { SidePanelFooter } from '@/ui/layout/side-panel/components/SidePanelFooter';
import { useAtomComponentState } from '@/ui/utilities/state/jotai/hooks/useAtomComponentState';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { useRef, useState } from 'react';
import { useToast } from 'twenty-ui/primitives/feedback';
import { getToastOptionsFromError } from '@/error-handler/utils/getToastOptionsFromError';
import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';
import { Key } from 'ts-key-enum';
import { type JsonValue } from 'type-fest';
import { isDefined } from 'twenty-shared/utils';
import { IconPlus } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/primitives/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { getOsControlSymbol } from 'twenty-ui/utilities';

const TemplateFrontComponentRenderer = lazy(() =>
  import('@/front-components/components/FrontComponentRenderer').then(
    (module) => ({ default: module.FrontComponentRenderer }),
  ),
);

const StyledContainer = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
`;

const StyledContent = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[4]};
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[4]};
`;

export const SidePanelRecordCreationFormPage = () => {
  const recordCreationFormRequest = useAtomComponentStateValue(
    recordCreationFormRequestComponentState,
  );

  const { objectMetadataItems } = useObjectMetadataItems();
  const frontComponents = useAtomStateValue(frontComponentsSelector);
  const objectMetadataItem = objectMetadataItems.find(
    (object) => object.id === recordCreationFormRequest?.objectMetadataId,
  );

  if (!isDefined(recordCreationFormRequest)) {
    return null;
  }

  const editor = resolveTemplateCreationEditor(
    objectMetadataItem,
    frontComponents,
  );
  if (editor.kind === 'UNAVAILABLE') {
    return (
      <p role="alert">{t`ویرایشگر الگو در دسترس نیست. برنامهٔ ارتباطات را به‌روز کنید.`}</p>
    );
  }
  if (editor.kind === 'EDITOR' && isDefined(objectMetadataItem)) {
    return (
      <Suspense fallback={<FrontComponentSkeletonLoader />}>
        <TemplateFrontComponentRenderer
          key={recordCreationFormRequest.requestId}
          frontComponentId={editor.componentId}
          selectedRecordIds={[recordCreationFormRequest.requestId]}
          objectNameSingular={objectMetadataItem.nameSingular}
          loadingFallback={<FrontComponentSkeletonLoader />}
        />
      </Suspense>
    );
  }

  return (
    <SidePanelRecordCreationForm
      key={recordCreationFormRequest.requestId}
      requestId={recordCreationFormRequest.requestId}
      objectMetadataId={recordCreationFormRequest.objectMetadataId}
      initialDraftRecord={recordCreationFormRequest.initialDraftRecord}
    />
  );
};

const SidePanelRecordCreationForm = ({
  requestId,
  objectMetadataId,
  initialDraftRecord,
}: {
  requestId: string;
  objectMetadataId: string;
  initialDraftRecord: Partial<ObjectRecord>;
}) => {
  const { objectMetadataItem } = useObjectMetadataItemById({
    objectId: objectMetadataId,
  });

  const { objectMetadataItems } = useObjectMetadataItems();

  const { settleRecordCreationDraft } = useRecordCreationFormSettle();
  const { enqueueToast } = useToast();
  const submittingRef = useRef(false);

  const [recordCreationFormDraft, setRecordCreationFormDraft] =
    useAtomComponentState(recordCreationFormDraftComponentState);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const handleFieldError = (fieldName: string, error: string | undefined) => {
    setFieldErrors((previous) => previous[fieldName] === error ? previous : { ...previous, [fieldName]: error });
  };
  const currentFocusId = useAtomStateValue(currentFocusIdSelector);

  const draftRecord = recordCreationFormDraft ?? initialDraftRecord;

  const { recordFormFieldMetadataItems } = useRecordFormFieldMetadataItems({
    objectMetadataItem,
  });

  const handleFieldValueChange = (gqlFieldName: string, value: JsonValue) => {
    setRecordCreationFormDraft((previousDraftRecord) => ({
      ...(previousDraftRecord ?? initialDraftRecord),
      [gqlFieldName]: value,
    }));
  };

  const handleFieldValueClear = (gqlFieldName: string) => {
    setRecordCreationFormDraft((previousDraftRecord) => ({
      ...(previousDraftRecord ?? initialDraftRecord),
      [gqlFieldName]: null,
    }));
  };

  const handleCreateClick = async () => {
    if (submittingRef.current) {
      return;
    }

    if (Object.values(fieldErrors).some(Boolean)) {
      enqueueToast({ variant: 'error', children: t`لطفاً خطاهای فرم را پیش از ذخیره برطرف کنید.` });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const saved = await settleRecordCreationDraft({
        requestId,
        draftRecord: computeRecordFormCreateRecordInput({
          draftRecord,
          fieldMetadataItems: recordFormFieldMetadataItems,
          objectMetadataItems,
        }),
      });
      if (saved) {
        enqueueToast({ variant: 'success', children: t`رکورد با موفقیت ذخیره شد.` });
      }
    } catch (error) {
      const details = error instanceof Error
        ? getToastOptionsFromError({ error })
        : undefined;
      enqueueToast({
        ...details,
        variant: 'error',
        children: details?.children ?? t`ذخیره انجام نشد.`,
        description: t`ذخیره انجام نشد. اطلاعات فرم حفظ شده است؛ خطا را بررسی و دوباره تلاش کنید.`,
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const containerRef = useHotkeysOnFocusedElement({
    keys: [`${Key.Meta}+${Key.Enter}`, `${Key.Control}+${Key.Enter}`],
    focusId: currentFocusId ?? SIDE_PANEL_FOCUS_ID,
    callback: handleCreateClick,
    dependencies: [currentFocusId, handleCreateClick],
  });

  return (
    <StyledContainer ref={containerRef} data-testid="record-creation-form">
      <StyledContent>
        <RecordFormFieldInputs
          objectMetadataItem={objectMetadataItem}
          fieldMetadataItems={recordFormFieldMetadataItems}
          draftRecord={draftRecord}
          onFieldValueChange={handleFieldValueChange}
          onFieldValueClear={handleFieldValueClear}
          onFieldError={handleFieldError}
        />
      </StyledContent>
      <SidePanelFooter
        actions={[
          <Button
            key="create-record"
            startIcon={<IconPlus />}
            size="sm"
            onClick={handleCreateClick}
            disabled={isSubmitting}
            hotkeys={[getOsControlSymbol(), '⏎']}
            data-testid="record-creation-form-create-button"
            variant="solid"
            color="accent"
          >{isSubmitting ? t`در حال ذخیره‌سازی…` : t`Create`}</Button>,
        ]}
      />
    </StyledContainer>
  );
};
