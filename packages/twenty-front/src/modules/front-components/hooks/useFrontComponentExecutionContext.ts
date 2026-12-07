import { useApolloCoreClient } from '@/object-metadata/hooks/useApolloCoreClient';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { getFieldMetadataItemById } from '@/object-metadata/utils/getFieldMetadataItemById';
import { resolveOpenRecordIn } from '@/object-record/record-index/utils/resolveOpenRecordIn';
import { useSetAtomState } from '@/ui/utilities/state/jotai/hooks/useSetAtomState';
import { type FrontComponentToolCall } from 'twenty-sdk/front-component';
import { useLingui } from '@lingui/react/macro';
import { useApolloClient } from '@apollo/client/react';
import { isNonEmptyString } from '@sniptt/guards';
import { useRef } from 'react';
import {
  buildFrontComponentStorageNamespace,
  clearFrontComponentStorage,
  deleteFrontComponentStorageItem,
  setFrontComponentStorageItem,
  type FrontComponentExecutionContext,
  type FrontComponentHostCommunicationApi,
} from 'twenty-front-component-renderer';
import { type AppLocale } from 'twenty-shared/translations';
import {
  AppPath,
  FieldMetadataType,
  ObjectOpenRecordIn,
  OpenRecordIn,
  SidePanelPages,
  type EnqueueSnackbarParams,
} from 'twenty-shared/types';

import { useOpenAskAiPageWithPreprompt } from '@/ai/hooks/useOpenAskAiPageWithPreprompt';
import { currentUserState } from '@/auth/states/currentUserState';
import { frontComponentsSelector } from '@/front-components/states/frontComponentsSelector';
import { isAllowedCommunicationAction } from '@/front-components/utils/communicationRouteAllowList';
import { notifyQuotationRegisterChanged } from '@/front-components/utils/quotationRegisterInvalidation';
import { downloadQuotationPdfFromHost } from '@/front-components/utils/downloadQuotationPdfFromHost';
import { isAllowedQuotationAction } from '@/front-components/utils/quotationRouteAllowList';
import { REACT_APP_SERVER_BASE_URL } from '~/config';
import { useCommandMenuConfirmationModal } from '@/command-menu-item/confirmation-modal/hooks/useCommandMenuConfirmationModal';
import { useUnmountCommand } from '@/command-menu-item/engine-command/hooks/useUnmountEngineCommand';
import { commandMenuItemProgressFamilyState } from '@/command-menu-item/states/commandMenuItemProgressFamilyState';
import { MAIN_CONTEXT_STORE_INSTANCE_ID } from '@/context-store/constants/MainContextStoreInstanceId';
import { contextStoreRecordShowParentViewComponentState } from '@/context-store/states/contextStoreRecordShowParentViewComponentState';
import { useDirectFileUpload } from '@/file/hooks/useDirectFileUpload';
import { useRequestApplicationTokenRefresh } from '@/front-components/hooks/useRequestApplicationTokenRefresh';
import { getMediaFileExtension } from '@/front-components/media-session/utils/getMediaFileExtension';
import { setRecordPageActiveTabId } from '@/page-layout/utils/setRecordPageActiveTabId';
import { recordPageLayoutByObjectMetadataIdFamilySelector } from '@/page-layout/states/selectors/recordPageLayoutByObjectMetadataIdFamilySelector';
import { useNavigateSidePanel } from '@/side-panel/hooks/useNavigateSidePanel';
import { useOpenComposeEmailInSidePanel } from '@/side-panel/hooks/useOpenComposeEmailInSidePanel';
import { useOpenFrontComponentInSidePanel } from '@/side-panel/hooks/useOpenFrontComponentInSidePanel';
import { useOpenRecordInSidePanel } from '@/side-panel/hooks/useOpenRecordInSidePanel';
import { useOpenRichTextInSidePanel } from '@/side-panel/hooks/useOpenRichTextInSidePanel';
import { useSidePanelMenu } from '@/side-panel/hooks/useSidePanelMenu';
import { useOpenRoutedPageInSidePanel } from '@/side-panel/routing/hooks/useOpenRoutedPageInSidePanel';
import { sidePanelSearchState } from '@/side-panel/states/sidePanelSearchState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useSetAtomFamilyState } from '@/ui/utilities/state/jotai/hooks/useSetAtomFamilyState';
import { useStore } from 'jotai';
import { CustomError, getAppPath, isDefined } from 'twenty-shared/utils';
import { useToast } from 'twenty-ui/primitives/feedback';
import { useIcons } from 'twenty-ui/icon';
import { useIsMobile } from 'twenty-ui/utilities';
import { FileFolder, FindManyFrontComponentsDocument } from '~/generated-metadata/graphql';
import { useCopyToClipboard } from '~/hooks/useCopyToClipboard';
import { useNavigateApp } from '~/hooks/useNavigateApp';

const FRONT_COMPONENT_CLIPBOARD_MAX_LENGTH = 64 * 1024;
const FRONT_COMPONENT_CLIPBOARD_RATE_LIMIT_MS = 1000;

const FRONT_COMPONENT_UPLOAD_FILE_NAME_MAX_LENGTH = 200;

const CONFIRM_BUTTON_ACCENT_TO_COLOR = {
  blue: 'accent',
  default: 'neutral',
  danger: 'danger',
} as const;

type OpenSidePanelPageParams = Parameters<
  FrontComponentHostCommunicationApi['openSidePanelPage']
>[0];

type AskAiOpenSidePanelPageParams = Extract<
  OpenSidePanelPageParams,
  { page: SidePanelPages.AskAI }
>;

// Runtime-only compatibility for front components built with older SDKs.
type LegacyOpenSidePanelPageParams =
  | {
      page: SidePanelPages.RoutedPage;
      path: string;
      pageTitle?: string;
      resetNavigationStack?: boolean;
    }
  | {
      page: SidePanelPages.ViewRecord;
      recordId: string;
      objectNameSingular: string;
      tab?: string;
      resetNavigationStack?: boolean;
    }
  | (Omit<AskAiOpenSidePanelPageParams, 'page'> & {
      page: SidePanelPages.Copilot;
    })
  | {
      page: SidePanelPages.ViewRecords;
      pageTitle?: string;
      pageIcon?: string;
      shouldResetSearchState?: boolean;
    };

const sanitizeUploadFileName = (fileName: string, mimeType: string): string => {
  const withoutSeparators = fileName.replace(/[/\\\u0000-\u001f]/g, '').trim();

  if (withoutSeparators === '') {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

    return `upload-${timestamp}.${getMediaFileExtension(mimeType)}`;
  }

  return withoutSeparators.slice(
    0,
    FRONT_COMPONENT_UPLOAD_FILE_NAME_MAX_LENGTH,
  );
};

export const useFrontComponentExecutionContext = ({
  frontComponentId,
  applicationId,
  commandMenuItemId,
  selectedRecordIds,
  objectNameSingular,
  timelineActivityId,
  toolCall,
  colorScheme,
}: {
  frontComponentId: string;
  applicationId: string;
  commandMenuItemId?: string;
  selectedRecordIds?: string[];
  /** `nameSingular` of the object the records were selected from. */
  objectNameSingular?: string;
  timelineActivityId?: string;
  toolCall?: FrontComponentToolCall;
  colorScheme: 'light' | 'dark';
}): {
  executionContext: FrontComponentExecutionContext;
  frontComponentHostCommunicationApi: FrontComponentHostCommunicationApi;
  storageNamespace?: string;
} => {
  const currentUser = useAtomStateValue(currentUserState);
  const frontComponents = useAtomStateValue(frontComponentsSelector);
  const navigateApp = useNavigateApp();
  const store = useStore();
  const apolloCoreClient = useApolloCoreClient();
  const metadataClient = useApolloClient();
  const { requestAccessTokenRefresh } = useRequestApplicationTokenRefresh({
    frontComponentId,
  });
  const { openConfirmationModal } = useCommandMenuConfirmationModal();
  const { openAskAiPageWithPreprompt } = useOpenAskAiPageWithPreprompt();
  const { navigateSidePanel } = useNavigateSidePanel();
  const { openRecordInSidePanel: openRecordInSidePanelInternal } =
    useOpenRecordInSidePanel();
  const { openRoutedPageInSidePanel } = useOpenRoutedPageInSidePanel();
  const { openRichTextInSidePanel } = useOpenRichTextInSidePanel();
  const { openComposeEmailInSidePanel } = useOpenComposeEmailInSidePanel();
  const { openFrontComponentInSidePanel } = useOpenFrontComponentInSidePanel();
  const isMobile = useIsMobile();
  const { objectMetadataItems } = useObjectMetadataItems();
  const setSidePanelSearch = useSetAtomState(sidePanelSearchState);
  const { getIcon } = useIcons();
  const unmountEngineCommand = useUnmountCommand();
  const { enqueueToast } = useToast();
  const { closeSidePanelMenu } = useSidePanelMenu();
  const { copyToClipboardWithoutSuccessToast } = useCopyToClipboard();
  const { uploadFile: uploadFileToFilesField } = useDirectFileUpload();
  const { i18n } = useLingui();
  // oxlint-disable-next-line twenty/no-state-useref
  const lastCopyToClipboardCallAtRef = useRef<number>(Number.NEGATIVE_INFINITY);
  const setCommandMenuItemProgress = useSetAtomFamilyState(
    commandMenuItemProgressFamilyState,
    commandMenuItemId ?? '',
  );

  const navigate: FrontComponentHostCommunicationApi['navigate'] = async (
    to,
    params,
    queryParams,
    options,
  ) => {
    if (to === AppPath.RecordShowPage) {
      const targetObjectNameSingular = (
        params as { objectNameSingular?: string | null } | undefined
      )?.objectNameSingular;

      const parentViewAtom =
        contextStoreRecordShowParentViewComponentState.atomFamily({
          instanceId: MAIN_CONTEXT_STORE_INSTANCE_ID,
        });

      const parentView = store.get(parentViewAtom);

      if (
        isDefined(parentView) &&
        isDefined(targetObjectNameSingular) &&
        parentView.parentViewObjectNameSingular !== targetObjectNameSingular
      ) {
        store.set(parentViewAtom, undefined);
      }
    }

    navigateApp(
      to as AppPath,
      params as Parameters<typeof navigateApp>[1],
      queryParams,
      options,
    );
  };

  const openSidePanelPage: FrontComponentHostCommunicationApi['openSidePanelPage'] =
    async (params: OpenSidePanelPageParams | LegacyOpenSidePanelPageParams) => {
      if ('to' in params) {
        if (params.to.includes(':') && !isDefined(params.params)) {
          throw new CustomError(
            `Missing params for side-panel route: ${params.to}`,
            'FRONT_COMPONENT_SIDE_PANEL_ROUTE_PARAMS_REQUIRED',
          );
        }

        const path = getAppPath(
          params.to,
          params.params as never,
          params.queryParams,
        );
        const pathWithHash = isNonEmptyString(params.hash)
          ? `${path}#${encodeURIComponent(params.hash)}`
          : path;

        const pageId = openRoutedPageInSidePanel({
          path: pathWithHash,
          pageTitle: params.pageTitle,
          resetNavigationStack: params.resetNavigationStack,
        });

        if (!isDefined(pageId)) {
          throw new CustomError(
            `Unsupported side-panel route: ${pathWithHash}`,
            'FRONT_COMPONENT_UNSUPPORTED_SIDE_PANEL_ROUTE',
          );
        }

        return;
      }

      if (params.page === SidePanelPages.RoutedPage) {
        const pageId = openRoutedPageInSidePanel({
          path: params.path,
          pageTitle: params.pageTitle,
          resetNavigationStack: params.resetNavigationStack,
        });

        if (!isDefined(pageId)) {
          throw new CustomError(
            `Unsupported side-panel route: ${params.path}`,
            'FRONT_COMPONENT_UNSUPPORTED_SIDE_PANEL_ROUTE',
          );
        }

        return;
      }

      if (params.page === SidePanelPages.ViewRecords) {
        throw new CustomError(
          'ViewRecords is no longer supported. Open AppPath.RecordIndexPage with typed params instead.',
          'FRONT_COMPONENT_VIEW_RECORDS_UNSUPPORTED',
        );
      }

      if (params.page === SidePanelPages.Copilot) {
        return openSidePanelPage({
          ...params,
          page: SidePanelPages.AskAI,
        });
      }

      if (params.page === SidePanelPages.ViewRecord) {
        const { recordId, objectNameSingular, resetNavigationStack } = params;
        let tab = params.tab;

        const objectMetadataItem = objectMetadataItems.find(
          (item) => item.nameSingular === objectNameSingular,
        );

        // Apps may request the native timeline semantically; the actual tab
        // identity is a workspace-specific layout UUID, not the string "timeline".
        if (tab === 'timeline' && isDefined(objectMetadataItem)) {
          const layout = store.get(
            recordPageLayoutByObjectMetadataIdFamilySelector.selectorFamily({
              objectMetadataId: objectMetadataItem.id,
            }),
          );
          const timelineTab = layout?.tabs.find((candidate) =>
            candidate.widgets.some((widget) => String(widget.type) === 'TIMELINE'),
          );
          if (!isDefined(timelineTab)) {
            throw new CustomError(
              'No native timeline tab is configured for this object',
              'FRONT_COMPONENT_TIMELINE_TAB_NOT_FOUND',
            );
          }
          tab = timelineTab.id;
        }

        const resolvedOpenRecordIn = resolveOpenRecordIn({
          objectOpenRecordIn:
            objectMetadataItem?.openRecordIn ?? ObjectOpenRecordIn.USER_CHOICE,
          openRecordInPreference: OpenRecordIn.SIDE_PANEL,
          canDisplaySidePanel: !isMobile,
        });

        if (resolvedOpenRecordIn === OpenRecordIn.RECORD_PAGE) {
          if (isDefined(tab)) {
            setRecordPageActiveTabId({
              recordId,
              objectNameSingular,
              tabId: tab,
              store,
            });
          }

          await navigate(AppPath.RecordShowPage, {
            objectNameSingular,
            objectRecordId: recordId,
          });

          return;
        }

        openRecordInSidePanelInternal({
          recordId,
          objectNameSingular,
          tab,
          resetNavigationStack,
        });

        return;
      }

      if (params.page === SidePanelPages.EditRichText) {
        openRichTextInSidePanel(
          params.recordId,
          params.objectNameSingular,
          params.fieldName,
        );

        return;
      }

      if (params.page === SidePanelPages.ComposeEmail) {
        openComposeEmailInSidePanel({
          connectedAccountId: params.connectedAccountId,
          threadId: params.threadId,
          defaultTo: params.defaultTo,
          defaultSubject: params.defaultSubject,
          defaultInReplyTo: params.defaultInReplyTo,
          pageTitle: params.pageTitle,
          pageIcon: isDefined(params.pageIcon)
            ? getIcon(params.pageIcon)
            : undefined,
        });

        return;
      }

      if (params.page === SidePanelPages.ViewFrontComponent) {
        // Application code only knows the front component's universal
        // identifier (that is what the manifest declares); the panel renders by
        // record id. Resolving here keeps `openSidePanelPage` usable from apps
        // without leaking workspace ids into application bundles.
        const matchesRequestedComponent = (component: {
          id: string;
          universalIdentifier?: string | null;
        }) =>
          component.id === params.frontComponentId ||
          component.universalIdentifier === params.frontComponentId;

        let resolvedFrontComponent: {
          id: string;
          universalIdentifier?: string | null;
        } | undefined = frontComponents.find(matchesRequestedComponent);

        // A just-synced application can be missing from the local metadata
        // snapshot. Resolve against the authenticated metadata API instead of
        // opening an empty panel with an unresolved universal identifier.
        if (!isDefined(resolvedFrontComponent)) {
          const { data } = await metadataClient.query({
            query: FindManyFrontComponentsDocument,
            fetchPolicy: 'network-only',
          });
          resolvedFrontComponent = data?.frontComponents.find(
            matchesRequestedComponent,
          );
        }

        if (!isDefined(resolvedFrontComponent)) {
          throw new CustomError(
            'Requested front component is unavailable in the current workspace',
            'FRONT_COMPONENT_NOT_FOUND',
          );
        }

        const recordContext =
          isDefined(params.recordId) && isDefined(params.objectNameSingular)
            ? {
                // The SDK's ViewFrontComponent params carry a single recordId;
                // it becomes a one-element array so the panel/renderer contract
                // stays uniform. (No SDK change.)
                selectedRecordIds: [params.recordId],
                objectNameSingular: params.objectNameSingular,
              }
            : undefined;

        openFrontComponentInSidePanel({
          frontComponentId: resolvedFrontComponent.id,
          frontComponentUniversalIdentifier: resolvedFrontComponent.universalIdentifier,
          pageTitle: params.pageTitle,
          pageIcon: getIcon(params.pageIcon),
          resetNavigationStack: params.resetNavigationStack,
          recordContext,
        });

        return;
      }

      if (
        params.page === SidePanelPages.AskAI &&
        isDefined(params.preprompt) &&
        isNonEmptyString(params.preprompt.text)
      ) {
        openAskAiPageWithPreprompt({
          text: params.preprompt.text,
          mode: params.preprompt.mode,
          model: params.preprompt.model,
        });

        if (params.shouldResetSearchState === true) {
          setSidePanelSearch('');
        }

        return;
      }

      navigateSidePanel({
        page: params.page,
        pageTitle: params.pageTitle,
        pageIcon: getIcon(params.pageIcon),
      });

      if (params.shouldResetSearchState === true) {
        setSidePanelSearch('');
      }
    };

  const openCommandConfirmationModal: FrontComponentHostCommunicationApi['openCommandConfirmationModal'] =
    async ({
      title,
      subtitle,
      confirmButtonText,
      confirmButtonAccent = 'danger',
    }) => {
      openConfirmationModal({
        caller: { type: 'frontComponent', frontComponentId },
        title,
        subtitle,
        confirmButtonText,
        confirmButtonColor: CONFIRM_BUTTON_ACCENT_TO_COLOR[confirmButtonAccent],
      });
    };

  const enqueueSnackbar: FrontComponentHostCommunicationApi['enqueueSnackbar'] =
    async ({
      message,
      variant,
      duration,
      detailedMessage,
      dedupeKey,
    }: EnqueueSnackbarParams) => {
      enqueueToast({
        children: message,
        variant,
        duration,
        description: detailedMessage,
        dedupeKey,
      });
    };

  const executionContext: FrontComponentExecutionContext = {
    frontComponentId,
    userId: currentUser?.id ?? null,
    recordId: selectedRecordIds?.length === 1 ? selectedRecordIds[0] : null,
    selectedRecordIds: selectedRecordIds ?? [],
    // Resolved by the host from the command context, never guessed from an id.
    // `null` means "no record context", which is not the same as no selection.
    objectNameSingular: objectNameSingular ?? null,
    timelineActivityId: timelineActivityId ?? null,
    toolCall,
    colorScheme,
    // i18n.locale is a Lingui string; the host is always configured with the
    // APP_LOCALES set, so it is a valid AppLocale.
    locale: i18n.locale as AppLocale,
  };

  const unmountFrontComponent: FrontComponentHostCommunicationApi['unmountFrontComponent'] =
    async () => {
      if (isDefined(commandMenuItemId)) {
        unmountEngineCommand(commandMenuItemId);
      }
    };

  const closeSidePanel: FrontComponentHostCommunicationApi['closeSidePanel'] =
    async () => {
      closeSidePanelMenu();
    };

  const updateProgress: FrontComponentHostCommunicationApi['updateProgress'] =
    async (progress) => {
      if (!isDefined(commandMenuItemId)) {
        return;
      }

      setCommandMenuItemProgress(Math.max(0, Math.min(100, progress)));
    };

  const copyToClipboard: FrontComponentHostCommunicationApi['copyToClipboard'] =
    async (text) => {
      if (!isNonEmptyString(text)) {
        return;
      }

      if (text.length > FRONT_COMPONENT_CLIPBOARD_MAX_LENGTH) {
        return;
      }

      const now = Date.now();
      if (
        now - lastCopyToClipboardCallAtRef.current <
        FRONT_COMPONENT_CLIPBOARD_RATE_LIMIT_MS
      ) {
        return;
      }
      lastCopyToClipboardCallAtRef.current = now;

      // Front components notify their own users, so a host success toast
      // would show up on top of theirs.
      await copyToClipboardWithoutSuccessToast(text);
    };

  const hostUploadFile: FrontComponentHostCommunicationApi['uploadFile'] =
    async (file, params) => {
      // Arguments come from sandboxed application code: reject malformed
      // shapes here. fieldMetadataId is mandatory — a file uploaded outside
      // a FILES field could never be attached to a record and would leak.
      if (
        !(file instanceof Blob) ||
        file.size === 0 ||
        !isDefined(params) ||
        !isNonEmptyString(params.fieldMetadataId)
      ) {
        return { status: 'failed', reason: 'invalid-params' };
      }

      // A non-FILES target would upload fine and then fail at attach time,
      // stranding the file; reject it before uploading anything.
      const { fieldMetadataItem } = getFieldMetadataItemById({
        fieldMetadataId: params.fieldMetadataId,
        objectMetadataItems,
      });

      if (fieldMetadataItem?.type !== FieldMetadataType.FILES) {
        return { status: 'failed', reason: 'invalid-params' };
      }

      const fileName = sanitizeUploadFileName(
        isNonEmptyString(params.fileName) ? params.fileName : '',
        file.type,
      );

      try {
        const uploadedFile = await uploadFileToFilesField(
          new File([file], fileName, { type: file.type }),
          {
            fileFolder: FileFolder.FilesField,
            fieldMetadataId: params.fieldMetadataId,
          },
        );

        return {
          status: 'uploaded',
          file: {
            fileId: uploadedFile.id,
            path: uploadedFile.path,
            url: uploadedFile.url,
            size: uploadedFile.size,
            mimeType: file.type.split(';')[0],
          },
        };
      } catch {
        return { status: 'failed', reason: 'upload-failed' };
      }
    };

  const currentUserId = currentUser?.id;

  const storageNamespace = isDefined(currentUserId)
    ? buildFrontComponentStorageNamespace({
        applicationId,
        userId: currentUserId,
      })
    : undefined;

  const requireStorageNamespace = (): string => {
    if (!isDefined(storageNamespace)) {
      throw new CustomError(
        'Device storage requires a signed-in user',
        'FRONT_COMPONENT_STORAGE_REQUIRES_SIGNED_IN_USER',
      );
    }

    return storageNamespace;
  };

  const storageSet: FrontComponentHostCommunicationApi['storageSet'] = async ({
    storageType,
    key,
    serializedValue,
  }) => {
    setFrontComponentStorageItem({
      namespace: requireStorageNamespace(),
      storageType,
      key,
      serializedValue,
    });
  };

  const storageDelete: FrontComponentHostCommunicationApi['storageDelete'] =
    async ({ storageType, key }) => {
      deleteFrontComponentStorageItem({
        namespace: requireStorageNamespace(),
        storageType,
        key,
      });
    };

  const storageClear: FrontComponentHostCommunicationApi['storageClear'] =
    async ({ storageType }) => {
      clearFrontComponentStorage({
        namespace: requireStorageNamespace(),
        storageType,
      });
    };

  /**
   * Runs a user-scoped Communication operation on behalf of the signed-in user.
   *
   * The identity comes from the BROWSER'S OWN SESSION: this fetch uses
   * `credentials: 'include'`, so the session cookie authenticates the request and
   * the server resolves the real user — the same mechanism the app's own settings
   * panels use to reach an app route. The consequence that matters here is that
   * no token is ever handed to the worker, written to storage or logged, and the
   * worker cannot name an identity because it never supplies one.
   *
   * The route is FIXED and the action is checked against an allow-list, so a
   * component can only reach the specific Communication operations it is meant to
   * have — there is no generic URL proxy and no free GraphQL. The server still
   * applies the real record/field authorization on top.
   */
  const callCommunicationRoute: FrontComponentHostCommunicationApi['callCommunicationRoute'] =
    async ({ action, payload }) => {
      if (!isAllowedCommunicationAction(action)) {
        return { success: false, errorCode: 'INVALID_INPUT' };
      }

      const response = await fetch(
        `${REACT_APP_SERVER_BASE_URL}/s/communication/template-studio`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ ...(payload ?? {}), action }),
        },
      );

      const text = await response.text();

      try {
        return text.length > 0 ? JSON.parse(text) : {};
      } catch {
        return { success: false, errorCode: 'UNEXPECTED' };
      }
    };

  // Same session-cookie bridge as Communication: front components only hold the
  // application token, so privileged quotation lifecycle/PDF must run as the user.
  const callQuotationRoute: FrontComponentHostCommunicationApi['callQuotationRoute'] =
    async ({ action, payload }) => {
      if (!isAllowedQuotationAction(action)) {
        return { success: false, errorCode: 'INVALID_INPUT' };
      }

      const response = await fetch(
        `${REACT_APP_SERVER_BASE_URL}/rest/quotation/actions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ ...(payload ?? {}), action }),
        },
      );

      const text = await response.text();

      let parsed: Record<string, unknown>;

      try {
        parsed =
          text.length > 0
            ? (JSON.parse(text) as Record<string, unknown>)
            : {};
      } catch {
        return { success: false, errorCode: 'UNEXPECTED' };
      }

      // A transition writes the record outside Apollo, so the open record page and
      // the list behind it would keep showing the old status and a missing number.
      if (parsed.success === true && (action === 'save-draft' || action === 'transition')) {
        notifyQuotationRegisterChanged({ applicationId, sourceFrontComponentId: frontComponentId });
      }
      if (action === 'transition' && parsed.success === true) {
        void apolloCoreClient
          .refetchQueries({ include: 'active' })
          .catch(() => {
            // The toast already reports the transition; a stale cache is not worth
            // a second error the user cannot act on.
          });
      }

      // Worker cannot click a download anchor; strip base64 after host save.
      if (
        action === 'generate-pdf' &&
        parsed.success === true &&
        typeof parsed.pdfBase64 === 'string' &&
        parsed.pdfBase64.length > 0
      ) {
        downloadQuotationPdfFromHost({
          fileName:
            typeof parsed.fileName === 'string'
              ? parsed.fileName
              : 'quotation.pdf',
          pdfBase64: parsed.pdfBase64,
        });

        const { pdfBase64: _pdfBase64, ...withoutPdfBody } = parsed;

        return { ...withoutPdfBody, downloadedOnHost: true };
      }

      return parsed;
    };

  // A draft is written by an app route, so the Apollo cache never learns about it.
  // Refetching the active queries is the cache-neutral way to show the new row (or
  // the edited total) in the table behind the panel, instead of a silently stale
  // list until the operator reloads.
  const refreshRecordData: FrontComponentHostCommunicationApi['refreshRecordData'] =
    async () => {
      try {
        await apolloCoreClient.refetchQueries({ include: 'active' });
      } catch {
        // The write already succeeded; the panel reports it. A stale background
        // row is not an error the operator can act on.
      }
    };

  const frontComponentHostCommunicationApi: FrontComponentHostCommunicationApi =
    {
      navigate,
      requestAccessTokenRefresh,
      openSidePanelPage,
      openCommandConfirmationModal,
      enqueueSnackbar,
      unmountFrontComponent,
      closeSidePanel,
      updateProgress,
      copyToClipboard,
      uploadFile: hostUploadFile,
      storageSet,
      storageDelete,
      storageClear,
      callCommunicationRoute,
      callQuotationRoute,
      refreshRecordData,
    };

  return {
    executionContext,
    frontComponentHostCommunicationApi,
    storageNamespace,
  };
};
