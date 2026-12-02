import { act, renderHook } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { type ReactNode } from 'react';
import { SidePanelPages } from 'twenty-shared/types';
import { IconFileInvoice } from 'twenty-ui/icon';

import { metadataStoreState } from '@/metadata-store/states/metadataStoreState';
import {
  QUOTATION_DRAFT_WIDE_DIALOG_UNIVERSAL_IDENTIFIER,
  useOpenFrontComponentInSidePanel,
} from '@/side-panel/hooks/useOpenFrontComponentInSidePanel';
import { useSidePanelMenu } from '@/side-panel/hooks/useSidePanelMenu';
import { viewableFrontComponentIdComponentState } from '@/side-panel/pages/front-component/states/viewableFrontComponentIdComponentState';
import { viewableFrontComponentRecordContextComponentState } from '@/side-panel/pages/front-component/states/viewableFrontComponentRecordContextComponentState';

jest.mock('@/side-panel/hooks/useSidePanelMenu');

describe('useOpenFrontComponentInSidePanel', () => {
  it.each([true, false])('scopes wide presentation to the quotation draft (draft=%s)', (isDraft) => {
    const store = createStore();
    const navigateSidePanelMenu = jest.fn();
    (useSidePanelMenu as jest.Mock).mockReturnValue({ navigateSidePanelMenu });
    const universalIdentifier = isDraft
      ? QUOTATION_DRAFT_WIDE_DIALOG_UNIVERSAL_IDENTIFIER
      : 'other-component';
    const component = { id: 'component-id', universalIdentifier };
    const metadataAtom = metadataStoreState.atomFamily('frontComponents');
    store.set(metadataAtom, {
      ...store.get(metadataAtom),
      current: [component],
    });

    const { result } = renderHook(useOpenFrontComponentInSidePanel, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>{children}</Provider>
      ),
    });

    const recordContext = { selectedRecordIds: ['party-id'], objectNameSingular: 'person' };
    act(() => result.current.openFrontComponentInSidePanel({
      frontComponentId: component.id,
      pageTitle: 'Document',
      pageIcon: IconFileInvoice,
      recordContext,
    }));

    const target = navigateSidePanelMenu.mock.calls[0][0];
    expect(target.page).toBe(SidePanelPages.ViewFrontComponent);
    expect(target.frontComponentPresentation).toBe(isDraft ? 'wide-dialog' : undefined);
    expect(store.get(viewableFrontComponentIdComponentState.atomFamily({ instanceId: target.pageId }))).toBe(component.id);
    expect(store.get(viewableFrontComponentRecordContextComponentState.atomFamily({ instanceId: target.pageId }))).toEqual(recordContext);
  });

  it('honors the authenticated network-resolved universal identity when the metadata snapshot is stale', () => {
    const store = createStore();
    const navigateSidePanelMenu = jest.fn();
    (useSidePanelMenu as jest.Mock).mockReturnValue({ navigateSidePanelMenu });
    const { result } = renderHook(useOpenFrontComponentInSidePanel, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>{children}</Provider>
      ),
    });
    act(() => result.current.openFrontComponentInSidePanel({
      frontComponentId: 'resolved-workspace-id',
      frontComponentUniversalIdentifier: QUOTATION_DRAFT_WIDE_DIALOG_UNIVERSAL_IDENTIFIER,
      pageTitle: 'Draft',
      pageIcon: IconFileInvoice,
    }));
    expect(navigateSidePanelMenu).toHaveBeenCalledWith(expect.objectContaining({
      frontComponentPresentation: 'wide-dialog',
    }));
  });
});
