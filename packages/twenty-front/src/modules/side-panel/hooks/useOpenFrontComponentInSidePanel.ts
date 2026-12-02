import { frontComponentsSelector } from '@/front-components/states/frontComponentsSelector';
import { useSidePanelMenu } from '@/side-panel/hooks/useSidePanelMenu';
import { viewableFrontComponentIdComponentState } from '@/side-panel/pages/front-component/states/viewableFrontComponentIdComponentState';
import { viewableFrontComponentRecordContextComponentState } from '@/side-panel/pages/front-component/states/viewableFrontComponentRecordContextComponentState';
import { useStore } from 'jotai';
import { SidePanelPages } from 'twenty-shared/types';
import { type IconComponent } from 'twenty-ui/icon';
import { v4 } from 'uuid';

// Stable application manifest identity, not a workspace-specific ID or label.
export const QUOTATION_DRAFT_WIDE_DIALOG_UNIVERSAL_IDENTIFIER =
  'f4a5b6c7-d8e9-5012-8345-6789def01234';

export const useOpenFrontComponentInSidePanel = () => {
  const store = useStore();
  const { navigateSidePanelMenu } = useSidePanelMenu();

  const openFrontComponentInSidePanel = ({
    frontComponentId,
    frontComponentUniversalIdentifier,
    pageTitle,
    pageIcon,
    resetNavigationStack = false,
    recordContext,
  }: {
    frontComponentId: string;
    frontComponentUniversalIdentifier?: string | null;
    pageTitle: string;
    pageIcon: IconComponent;
    resetNavigationStack?: boolean;
    recordContext?: {
      /**
       * Every record the command was invoked on, in order. The caller passes
       * the ids it already resolved from the command context — the panel never
       * reads them from the DOM. An empty array is a real "no selection".
       */
      selectedRecordIds: string[];
      objectNameSingular: string;
    };
  }) => {
    const pageComponentInstanceId = v4();
    const universalIdentifier =
      frontComponentUniversalIdentifier ??
      store.get(frontComponentsSelector.atom).find(
        (component) => component.id === frontComponentId,
      )?.universalIdentifier;
    const useWideDialog =
      universalIdentifier === QUOTATION_DRAFT_WIDE_DIALOG_UNIVERSAL_IDENTIFIER;

    store.set(
      viewableFrontComponentIdComponentState.atomFamily({
        instanceId: pageComponentInstanceId,
      }),
      frontComponentId,
    );

    store.set(
      viewableFrontComponentRecordContextComponentState.atomFamily({
        instanceId: pageComponentInstanceId,
      }),
      recordContext ?? null,
    );

    navigateSidePanelMenu({
      page: SidePanelPages.ViewFrontComponent,
      pageTitle,
      pageIcon,
      pageId: pageComponentInstanceId,
      ...(useWideDialog
        ? { frontComponentPresentation: 'wide-dialog' as const }
        : {}),
      resetNavigationStack,
    });
  };

  return {
    openFrontComponentInSidePanel,
  };
};
