import { useEffect } from 'react';
import { COMMAND_MENU_CONFIRMATION_MODAL_RESULT_BROWSER_EVENT_NAME } from 'twenty-shared/constants';
import { type CommandMenuConfirmationModalResult } from 'twenty-shared/types';

import { type FrontComponentThread } from '@/types/FrontComponentThread';

type FrontComponentConfirmationModalResultEffectProps = {
  thread: FrontComponentThread;
  frontComponentId: string;
  onError: (error: Error) => void;
};

// The running Dev probe observed the older flat caller shape. During a host /
// renderer version transition, accept only an explicitly matching component ID
// and a valid result. Never fall back to a flat ID when a typed caller is present.
export const resolveFrontComponentConfirmationResult = (
  detail: unknown,
  frontComponentId: string,
): CommandMenuConfirmationModalResult | undefined => {
  if (typeof detail !== 'object' || detail === null) return;
  const result = detail as Record<string, unknown>;
  if (result.confirmationResult !== 'confirm' && result.confirmationResult !== 'cancel') return;

  if ('caller' in result) {
    const caller = result.caller;
    if (typeof caller !== 'object' || caller === null) return;
    const typedCaller = caller as Record<string, unknown>;
    if (typedCaller.type !== 'frontComponent' || typedCaller.frontComponentId !== frontComponentId) return;
  } else if (result.frontComponentId !== frontComponentId) {
    return;
  }

  return result.confirmationResult;
};

export const FrontComponentConfirmationModalResultEffect = ({
  thread,
  frontComponentId,
  onError,
}: FrontComponentConfirmationModalResultEffectProps) => {
  useEffect(() => {
    const handleConfirmationModalResult = (
      event: CustomEvent<unknown>,
    ) => {
      const confirmationResult = resolveFrontComponentConfirmationResult(
        event.detail,
        frontComponentId,
      );
      if (confirmationResult === undefined) return;

      thread.imports
        .onConfirmationModalResult(confirmationResult)
        .catch(onError);
    };

    window.addEventListener(
      COMMAND_MENU_CONFIRMATION_MODAL_RESULT_BROWSER_EVENT_NAME,
      handleConfirmationModalResult as EventListener,
    );

    return () => {
      window.removeEventListener(
        COMMAND_MENU_CONFIRMATION_MODAL_RESULT_BROWSER_EVENT_NAME,
        handleConfirmationModalResult as EventListener,
      );
    };
  }, [thread, frontComponentId, onError]);

  return null;
};
