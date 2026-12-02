import { Suspense, lazy, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { IconArrowsDiagonal, IconMaximize, IconX } from 'twenty-ui/icon';
import { IconButton } from 'twenty-ui/components';
import { Dialog } from 'twenty-ui/primitives/surfaces';
import { useIsMobile } from 'twenty-ui/utilities';

import { useSidePanelMenu } from '@/side-panel/hooks/useSidePanelMenu';
import { DialogContainerContext } from '@/ui/layout/dialog/contexts/DialogContainerContext';
import { sidePanelNavigationStackState } from '@/side-panel/states/sidePanelNavigationStackState';
import { isSidePanelOpenedState } from '@/side-panel/states/isSidePanelOpenedState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';

import { FrontComponentSkeletonLoader } from '@/front-components/components/FrontComponentSkeletonLoader';
import { viewableFrontComponentIdComponentState } from '@/side-panel/pages/front-component/states/viewableFrontComponentIdComponentState';
import { viewableFrontComponentRecordContextComponentState } from '@/side-panel/pages/front-component/states/viewableFrontComponentRecordContextComponentState';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';
import { isDefined } from 'twenty-shared/utils';

const FrontComponentRenderer = lazy(() =>
  import('@/front-components/components/FrontComponentRenderer').then(
    (module) => ({ default: module.FrontComponentRenderer }),
  ),
);

export const SidePanelFrontComponentPage = () => {
  const { t } = useLingui();
  const { closeSidePanelMenu } = useSidePanelMenu();
  const isOpen = useAtomStateValue(isSidePanelOpenedState);
  const navigationItem = useAtomStateValue(sidePanelNavigationStackState).at(-1);
  const isMobile = useIsMobile();
  const [maximized, setMaximized] = useState(false);
  const fullscreen = maximized;
  const viewableFrontComponentId = useAtomComponentStateValue(
    viewableFrontComponentIdComponentState,
  );

  const viewableFrontComponentRecordContext = useAtomComponentStateValue(
    viewableFrontComponentRecordContextComponentState,
  );

  if (!isDefined(viewableFrontComponentId)) {
    return null;
  }

  // The FULL selection is forwarded, together with the OBJECT the records were
  // selected from. The ids alone do not say which kind of record they are, so a
  // component that must act on a specific entity cannot work without this.
  const selectedRecordIds =
    viewableFrontComponentRecordContext?.selectedRecordIds;
  const objectNameSingular =
    viewableFrontComponentRecordContext?.objectNameSingular;

  const content = (
    <Suspense fallback={<FrontComponentSkeletonLoader />}>
      <FrontComponentRenderer
        frontComponentId={viewableFrontComponentId}
        selectedRecordIds={selectedRecordIds}
        objectNameSingular={objectNameSingular}
        loadingFallback={<FrontComponentSkeletonLoader />}
      />
    </Suspense>
  );

  // The native mobile panel already occupies the viewport. Do not nest a
  // second modal or create a second focus trap on mobile.
  if (isMobile || navigationItem?.frontComponentPresentation !== 'wide-dialog') {
    return content;
  }

  const resizeLabel = maximized ? t`Restore size` : t`Full screen`;
  const closeLabel = t`Close side panel`;

  // Same renderer and record context in both sizes. Resize does not unmount
  // the editor, clear the customer or discard unsubmitted lines.
  return (
    <Dialog.Root
      open={isOpen}
      modal
      onOpenChange={(open, details) => {
        if (open) return;
        if (details.reason === 'outside-press') {
          details.cancel();
          return;
        }
        void closeSidePanelMenu();
      }}
    >
      <Dialog.Popup
        size={fullscreen ? 'fullscreen' : 'xl'}
        style={{
          inlineSize: fullscreen ? '100%' : '92vw',
          blockSize: fullscreen ? '100dvh' : '90dvh',
          maxBlockSize: fullscreen ? '100dvh' : '90dvh',
          overflow: 'hidden',
          visibility: 'visible',
          pointerEvents: 'auto',
        }}
        data-testid="wide-front-component-dialog"
      >
        <Dialog.Header
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Dialog.Title>{navigationItem.pageTitle}</Dialog.Title>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconButton
              size="sm"
              variant="ghost"
              tooltip={resizeLabel}
              aria-label={resizeLabel}
              onClick={() => setMaximized((value) => !value)}
            >
              {maximized ? <IconArrowsDiagonal /> : <IconMaximize />}
            </IconButton>
            <IconButton
              size="sm"
              variant="outline"
              tooltip={closeLabel}
              aria-label={closeLabel}
              onClick={() => void closeSidePanelMenu()}
            >
              <IconX />
            </IconButton>
          </div>
        </Dialog.Header>
        <Dialog.Body
          style={{ flex: 1, minHeight: 0, padding: 0, overflow: 'auto' }}
        >
          {/* Nested host dialogs must not portal into the hidden side panel. */}
          <DialogContainerContext.Provider value={{ container: null }}>
            <div style={{ height: '100%', minWidth: 0 }}>{content}</div>
          </DialogContainerContext.Provider>
        </Dialog.Body>
      </Dialog.Popup>
    </Dialog.Root>
  );
};
