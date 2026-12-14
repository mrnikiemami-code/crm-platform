import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { RecordCreationFormCancellationEffect } from '@/object-record/record-form/components/RecordCreationFormCancellationEffect';
import {
  RecordCreationFormContextProvider,
  type RecordCreationFormContextValue,
} from '@/object-record/record-form/contexts/RecordCreationFormContext';
import { type ObjectRecord } from '@/object-record/types/ObjectRecord';
import { useSidePanelHistory } from '@/side-panel/hooks/useSidePanelHistory';
import { isSidePanelOpenedState } from '@/side-panel/states/isSidePanelOpenedState';
import { sidePanelNavigationStackState } from '@/side-panel/states/sidePanelNavigationStackState';
import { useSidePanelMenu } from '@/side-panel/hooks/useSidePanelMenu';
import { recordCreationFormRequestComponentState } from '@/side-panel/pages/record-creation-form/states/recordCreationFormRequestComponentState';
import { t } from '@lingui/core/macro';
import { useStore } from 'jotai';
import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { SidePanelPages } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { IconPlus } from 'twenty-ui/icon';
import { v4 } from 'uuid';

type PendingRecordCreation = {
  requestId: string;
  objectMetadataLabelSingular: string;
  createRecord: (draftRecord: Partial<ObjectRecord>) => Promise<ObjectRecord>;
  resolve: (createdRecord: ObjectRecord | null) => void;
};

type RecordCreationFormProviderProps = {
  children: ReactNode;
};

export const RecordCreationFormProvider = ({
  children,
}: RecordCreationFormProviderProps) => {
  const store = useStore();
  const { navigateSidePanelMenu } = useSidePanelMenu();
  const { goBackFromSidePanel } = useSidePanelHistory();
  const settlingRequests = useRef(new Set<string>());

  const [pendingRecordCreations, setPendingRecordCreations] = useState<
    PendingRecordCreation[]
  >([]);

  const settleRecordCreationDraft = useCallback(
    async ({
      requestId,
      draftRecord,
    }: {
      requestId: string;
      draftRecord: Partial<ObjectRecord> | null;
    }) => {
      const pendingRecordCreation = pendingRecordCreations.find(
        (candidate) => candidate.requestId === requestId,
      );

      if (
        !isDefined(pendingRecordCreation) ||
        settlingRequests.current.has(requestId)
      ) {
        return false;
      }

      const removePending = () => {
        setPendingRecordCreations((previous) =>
          previous.filter((candidate) => candidate.requestId !== requestId),
        );
      };

      if (draftRecord === null) {
        pendingRecordCreation.resolve(null);
        removePending();
        return false;
      }

      settlingRequests.current.add(requestId);
      let createdRecord: ObjectRecord;

      try {
        createdRecord = await pendingRecordCreation.createRecord(draftRecord);
      } catch (error) {
        // Never reopen a cancelled form or clear an open draft on a failed write.
        const isStillOpen =
          store.get(isSidePanelOpenedState.atom) &&
          store.get(sidePanelNavigationStackState.atom).some(
            (page) => page.pageId === requestId,
          );
        if (!isStillOpen) {
          pendingRecordCreation.resolve(null);
          removePending();
        }
        throw error;
      } finally {
        settlingRequests.current.delete(requestId);
      }

      removePending();
      // Pop only this form, never a page the user or a custom caller opened.
      if (
        store.get(isSidePanelOpenedState.atom) &&
        store.get(sidePanelNavigationStackState.atom).at(-1)?.pageId === requestId
      ) {
        goBackFromSidePanel();
      }
      pendingRecordCreation.resolve(createdRecord);
      return true;
    },
    [goBackFromSidePanel, pendingRecordCreations, store],
  );

  const requestRecordCreation = useCallback(
    ({
      objectMetadataItem,
      initialDraftRecord,
      createRecord,
    }: {
      objectMetadataItem: EnrichedObjectMetadataItem;
      initialDraftRecord?: Partial<ObjectRecord>;
      createRecord: (
        draftRecord: Partial<ObjectRecord>,
      ) => Promise<ObjectRecord>;
    }) => {
      const requestId = v4();

      store.set(
        recordCreationFormRequestComponentState.atomFamily({
          instanceId: requestId,
        }),
        {
          requestId,
          objectMetadataId: objectMetadataItem.id,
          initialDraftRecord: initialDraftRecord ?? {},
        },
      );

      return new Promise<ObjectRecord | null>((resolve) => {
        setPendingRecordCreations((previousPendingRecordCreations) => [
          ...previousPendingRecordCreations,
          {
            requestId,
            objectMetadataLabelSingular: objectMetadataItem.labelSingular,
            createRecord,
            resolve,
          },
        ]);

        navigateSidePanelMenu({
          page: SidePanelPages.RecordCreationForm,
          pageTitle: t`New ${objectMetadataItem.labelSingular}`,
          pageIcon: IconPlus,
          pageId: requestId,
        });
      });
    },
    [navigateSidePanelMenu, store],
  );

  const cancelPendingRecordCreation = useCallback(
    ({ requestId }: { requestId: string }) => {
      void settleRecordCreationDraft({ requestId, draftRecord: null });
    },
    [settleRecordCreationDraft],
  );

  const contextValue = useMemo<RecordCreationFormContextValue>(
    () => ({ requestRecordCreation, settleRecordCreationDraft }),
    [requestRecordCreation, settleRecordCreationDraft],
  );

  return (
    <RecordCreationFormContextProvider value={contextValue}>
      {children}
      {pendingRecordCreations.map(({ requestId }) => (
        <RecordCreationFormCancellationEffect
          key={requestId}
          requestId={requestId}
          onCancel={cancelPendingRecordCreation}
        />
      ))}
    </RecordCreationFormContextProvider>
  );
};
