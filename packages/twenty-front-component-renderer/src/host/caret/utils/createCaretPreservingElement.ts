import { isFunction, isNonEmptyString, isNumber } from '@sniptt/guards';
import React from 'react';

import { type SetEditableFocused } from '@/host/caret/types/SetEditableFocused';
import { type ElementRefCallback } from '@/host/elements/types/ElementRefCallback';
import { isDecimalInputKind, localizeDecimalInputInPlace, prepareMoneyInputForEditing, rejectDecimalTypo } from '@/host/caret/utils/decimalInputPolicy';

type CaretPreservingElement = HTMLInputElement | HTMLTextAreaElement;

const resolveInitialValue = (candidate: unknown): string | undefined => {
  if (isNonEmptyString(candidate)) {
    return candidate;
  }

  if (isNumber(candidate)) {
    return String(candidate);
  }

  return undefined;
};

type CreateCaretPreservingElementParams = {
  htmlTag: 'input' | 'textarea';
  reactBindableProps: Record<string, unknown>;
  hostEnforcedProps: Record<string, unknown>;
  setEditableFocused: SetEditableFocused | null;
  caretPreservingElementRef: ElementRefCallback;
};

export const createCaretPreservingElement = ({
  htmlTag,
  reactBindableProps,
  hostEnforcedProps,
  setEditableFocused,
  caretPreservingElementRef,
}: CreateCaretPreservingElementParams) => {
  const {
    value,
    defaultValue,
    onFocus: forwardedOnFocus,
    onBlur: forwardedOnBlur,
    onKeyDown: forwardedOnKeyDown,
    onChange: forwardedOnChange,
    ...rest
  } = reactBindableProps;
  const initialValue =
    resolveInitialValue(defaultValue) ?? resolveInitialValue(value);

  const handleFocus = (event: React.FocusEvent<CaretPreservingElement>) => {
    if (htmlTag === 'input' && rest['data-decimal-input'] === 'money') {
      prepareMoneyInputForEditing(event.currentTarget as HTMLInputElement);
    }
    setEditableFocused?.(true);
    if (isFunction(forwardedOnFocus)) {
      forwardedOnFocus(event);
    }
  };

  const handleBlur = (event: React.FocusEvent<CaretPreservingElement>) => {
    setEditableFocused?.(false);
    if (isFunction(forwardedOnBlur)) {
      forwardedOnBlur(event);
    }
  };

  const decimalInput = htmlTag === 'input' && isDecimalInputKind(rest['data-decimal-input']);
  const handleKeyDown = (event: React.KeyboardEvent<CaretPreservingElement>) => {
    if (decimalInput && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !event.nativeEvent.isComposing && rejectDecimalTypo(event.key)) {
      event.preventDefault();
      return;
    }
    if (isFunction(forwardedOnKeyDown)) forwardedOnKeyDown(event);
  };

  return React.createElement(htmlTag, {
    ...rest,
    ...hostEnforcedProps,
    defaultValue: initialValue,
    onFocus: handleFocus,
    onBlur: handleBlur,
    onKeyDown: handleKeyDown,
    onChange: (event: React.ChangeEvent<CaretPreservingElement>) => {
      if (decimalInput && !(event.nativeEvent as InputEvent).isComposing) {
        localizeDecimalInputInPlace(event.currentTarget as HTMLInputElement);
      }
      if (isFunction(forwardedOnChange)) forwardedOnChange(event);
    },
    ref: caretPreservingElementRef,
  });
};
