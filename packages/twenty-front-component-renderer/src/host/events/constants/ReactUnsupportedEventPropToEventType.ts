import { type ReactUnsupportedEventType } from '@/host/events/types/ReactUnsupportedEventType';

export const REACT_UNSUPPORTED_EVENT_PROP_TO_EVENT_TYPE: Record<
  string,
  ReactUnsupportedEventType
> = {
  onBeforeInput: 'beforeinput',
  onFocusIn: 'focusin',
  onFocusOut: 'focusout',
  // Bind directly to the scrolling element: scrollbar thumb dragging is native
  // browser UI and scroll/scrollend do not bubble like pointer events.
  onScroll: 'scroll',
  onScrollEnd: 'scrollend',
};
