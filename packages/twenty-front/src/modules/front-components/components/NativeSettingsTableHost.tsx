import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactNode, type ElementType } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { NativeSearchableComboboxBoundary } from '@/front-components/components/NativeSearchableComboboxBoundary';
import { NativeQuotationDateField } from '@/front-components/components/NativeQuotationDateField';
import { NativeSpreadsheetFileField } from '@/front-components/components/NativeSpreadsheetFileField';
import { SettingsPaginationControls } from '@/settings/components/SettingsPaginationControls';
import { Table } from '@/ui/layout/table/components/Table';
import { TableBody } from '@/ui/layout/table/components/TableBody';
import { TableRow } from '@/ui/layout/table/components/TableRow';
import { TableHeader } from '@/ui/layout/table/components/TableHeader';
import { TableCell } from '@/ui/layout/table/components/TableCell';

type Props = { children?: ReactNode; style?: CSSProperties; id?: string; title?: string; 'aria-label'?: string; 'data-connection-id'?: string; 'data-default'?: string; 'data-state'?: string; onClick?: (event: unknown) => void; colSpan?: number | string; };
const NativeTable = forwardRef<HTMLDivElement, Props>(({ children, style, ...props }, ref) => <Table ref={ref} role="table" aria-label={props['aria-label']} style={{ minWidth: style?.minWidth }}>{children}</Table>);
const NativeHead = forwardRef<HTMLDivElement, Props>(({ children }, ref) => <div ref={ref} role="rowgroup" style={{ position: 'sticky', top: 0, background: themeCssVariables.background.primary, zIndex: 1 }}>{children}</div>);
const NativeBody = forwardRef<HTMLDivElement, Props>(({ children }, ref) => <TableBody ref={ref} role="rowgroup">{children}</TableBody>);
const NativeRow = forwardRef<HTMLDivElement, Props>(({ children, style, ...props }, ref) => <TableRow ref={ref} id={props.id} role="row" dataAttributes={{ ...(typeof props['data-connection-id'] === 'string' ? { 'data-connection-id': props['data-connection-id'] } : {}), ...(typeof props['data-default'] === 'string' ? { 'data-default': props['data-default'] } : {}) }} gridTemplateColumns={typeof style?.gridTemplateColumns === 'string' ? style.gridTemplateColumns : undefined} style={style}>{children}</TableRow>);
const NativeHeader = forwardRef<HTMLDivElement, Props>(({ children }, ref) => <TableHeader ref={ref} role="columnheader" style={{ justifyContent: 'flex-start', textAlign: 'start', minWidth: 0 }}>{children}</TableHeader>);
const NativeCell = forwardRef<HTMLDivElement, Props>(({ children, style, colSpan }, ref) => <TableCell ref={ref} role="cell" height="auto" minWidth="0" style={{ minHeight: 32, direction: style?.direction, justifyContent: style?.direction === 'ltr' ? 'flex-end' : 'flex-start', textAlign: 'right', gridColumn: Number(colSpan) > 1 ? 'span ' + Number(colSpan) : undefined }}>{children}</TableCell>);

// The worker sends presentation-only state through an existing remote HTML
// event. It cannot call CRM functions or choose a native component dynamically.
const NativePager = forwardRef<HTMLDivElement, Props>(({ title, onClick }, ref) => {
  let config: { page?: number; total?: number; size?: number; busy?: boolean } = {};
  try { config = JSON.parse(title ?? '{}'); } catch { return null; }
  const { page, total, size, busy } = config;
  if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 ||
      typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0 ||
      typeof size !== 'number' || ![25, 50, 100].includes(size) ||
      page > Math.max(1, Math.ceil(total / size))) return null;
  const send = (value: string) => onClick?.({ type: 'click', target: { value } });
  return <div ref={ref} style={{ flexShrink: 0, minWidth: 0, width: '100%' }}><SettingsPaginationControls page={page - 1} pageCount={Math.max(1, Math.ceil(total / size))} isLoading={busy === true}
    onPageChange={(index) => send('page:' + (index + 1))}
    numbered={{ total, pageSize: size, locale: 'fa-IR', onPageSizeChange: (next) => send('size:' + next) }} /></div>;
});
// A pointer press on a node mounted after the guest's initial sync is delivered to
// the worker as separate pointer/mouse events, and the guest never runs the click
// handler that follows. Suppress the press sequence and re-activate the node on the
// next task, which the worker does receive.
const ACTIVATION_EVENT_TYPES = [
  'pointerdown',
  'mousedown',
  'pointerup',
  'mouseup',
] as const;

// Outside events and focus belong to the real host DOM, not the guest worker.
// The only event sent to the guest is the presentation-only dismissal signal.
// Do not gate listeners on remote `title`: Front Component prop updates for title
// stay stuck at the initial "closed" value across the host boundary. Detect open
// state from the mounted menu node instead, and keep data-state as a durable signal.
export const NativeRowMenuBoundary = forwardRef<HTMLDivElement, Props>((props, forwardedRef) => {
  const { children } = props;
  const dataState = typeof props['data-state'] === 'string' ? props['data-state'] : undefined;
  const root = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef, () => root.current!, []);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const isOpen = () =>
      dataState === 'open' || element.querySelector('[role="menu"]') !== null;
    // Prefer the ledger-level dismiss button (proven remote onClick path), then the
    // per-row bridge button. Never synthesize a value on a plain div.
    const dismiss = () => {
      if (!isOpen()) return;
      const ledgerDismiss = element.closest('.tl-root, .rl-root, .ul-root')?.querySelector<HTMLButtonElement>(
        'button[data-ledger-menu-dismiss="true"]',
      );
      if (ledgerDismiss) {
        ledgerDismiss.click();
        return;
      }
      element.querySelector<HTMLButtonElement>('button[data-row-menu-dismiss="true"]')?.click();
    };
    // A press inside the ledger is answered by the ledger's own dismiss button, so
    // the host must not synthesize a second activation. Closing the guest tree from
    // inside the browser's dispatch of that same press leaves the worker's commit
    // unfinished and the whole component inert, so any host-driven dismissal waits
    // for the press to finish.
    const outside = (event: PointerEvent) => {
      if (!isOpen()) return;
      const path = event.composedPath();
      if (path.includes(element)) return;
      const ledgerRoot = element.closest('.tl-root, .rl-root, .ul-root');
      if (ledgerRoot !== null && path.includes(ledgerRoot)) return;
      setTimeout(dismiss, 0);
    };
    // The guest's own `document` keydown listener never sees host keystrokes, so
    // an Escape that should close a mounted dialog has to be bridged here too.
    const closeDialog = () => {
      const dialog = element.ownerDocument.querySelector<HTMLElement>(
        '[role="dialog"]',
      );
      const closeButton = dialog?.querySelector<HTMLButtonElement>(
        'button.fs-dialog-close, button[aria-label="بستن"]',
      );
      if (!closeButton || closeButton.disabled) return false;
      closeButton.click();
      return true;
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && !isOpen() && closeDialog()) {
        event.preventDefault();

        return;
      }
      if (!isOpen()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss();
        element.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus();
      } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && element.contains(document.activeElement)) {
        const items = Array.from(element.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'));
        if (!items.length) return;
        event.preventDefault();
        const index = items.findIndex(item => item === document.activeElement);
        const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1) : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }
    };
    // A pointer press on a menu node mounted after the guest's initial sync is
    // delivered to the worker as separate pointer/mouse events, and the guest
    // never runs the click handler that follows. Suppress the press sequence and
    // re-activate the node on the next task, which the worker does receive.
    const findMenuNode = (event: Event) => {
      if (!isOpen() || !event.composedPath().includes(element)) return undefined;
      return event.composedPath().find(
        (node): node is HTMLButtonElement =>
          node instanceof HTMLButtonElement &&
          element.contains(node) &&
          !node.disabled &&
          node.getAttribute('role') === 'menuitem',
      );
    };
    const suppressMenuPress = (event: Event) => {
      if (!findMenuNode(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const armedMenuNodes = new WeakSet<HTMLButtonElement>();
    const activateMenuNode = (event: Event) => {
      const menuNode = findMenuNode(event);
      if (!menuNode || armedMenuNodes.has(menuNode)) return;
      event.preventDefault();
      event.stopPropagation();
      armedMenuNodes.add(menuNode);
      setTimeout(() => {
        try {
          if (menuNode.isConnected && element.contains(menuNode) && !menuNode.disabled && isOpen()) {
            menuNode.click();
          }
        } finally {
          armedMenuNodes.delete(menuNode);
        }
      }, 0);
    };
    const doc = element.ownerDocument;
    doc.addEventListener('pointerdown', outside, true);
    doc.addEventListener('keydown', keyboard, true);
    for (const eventType of ACTIVATION_EVENT_TYPES) {
      doc.addEventListener(eventType, suppressMenuPress, true);
    }
    doc.addEventListener('click', activateMenuNode, true);
    return () => {
      doc.removeEventListener('pointerdown', outside, true);
      doc.removeEventListener('keydown', keyboard, true);
      for (const eventType of ACTIVATION_EVENT_TYPES) {
        doc.removeEventListener(eventType, suppressMenuPress, true);
      }
      doc.removeEventListener('click', activateMenuNode, true);
    };
  }, [dataState]);
  return <div ref={root}>{children}</div>;
});
const optIn = (marker: string, component: ElementType) => (props: Readonly<Record<string, unknown>>) => props.className === marker ? component : undefined;

// Dialog controls are mounted by the guest long after the initial sync, so the
// guest never runs their click handlers and never sees host keystrokes: a modal
// could only be dismissed by a lucky press. This boundary re-activates every button
// it owns and forwards Escape to the dialog close control.
export const NativeActionBoundary = forwardRef<HTMLDivElement, Props>((props, forwardedRef) => {
  const { children } = props;
  const root = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef, () => root.current!, []);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const findAction = (event: Event) => {
      if (!event.composedPath().includes(element)) return undefined;
      return event.composedPath().find(
        (node): node is HTMLButtonElement =>
          node instanceof HTMLButtonElement &&
          element.contains(node) &&
          !node.disabled,
      );
    };
    const suppressActionPress = (event: Event) => {
      if (!findAction(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const armed = new WeakSet<HTMLButtonElement>();
    const activateAction = (event: Event) => {
      const action = findAction(event);
      if (!action || armed.has(action)) return;
      event.preventDefault();
      event.stopPropagation();
      armed.add(action);
      setTimeout(() => {
        try {
          if (action.isConnected && element.contains(action) && !action.disabled) {
            action.click();
          }
        } finally {
          armed.delete(action);
        }
      }, 0);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      // An open combobox owns the first Escape, not the containing dialog.
      if (element.querySelector('.shared-combobox-popup')) return;
      const close = element.querySelector<HTMLButtonElement>('button.fs-dialog-close');
      if (!close || close.disabled) return;
      event.preventDefault();
      close.click();
    };
    const doc = element.ownerDocument;
    for (const eventType of ACTIVATION_EVENT_TYPES) {
      doc.addEventListener(eventType, suppressActionPress, true);
    }
    doc.addEventListener('click', activateAction, true);
    doc.addEventListener('keydown', keyboard, true);
    return () => {
      for (const eventType of ACTIVATION_EVENT_TYPES) {
        doc.removeEventListener(eventType, suppressActionPress, true);
      }
      doc.removeEventListener('click', activateAction, true);
      doc.removeEventListener('keydown', keyboard, true);
    };
  }, []);
  return <div ref={root}>{children}</div>;
});

// No dynamic registry access from the guest. Unmarked HTML renders exactly as before.
export const nativeSettingsTableResolvers = {
  table: optIn('twenty-native-settings-table', NativeTable),
  thead: optIn('twenty-native-settings-head', NativeHead),
  tbody: optIn('twenty-native-settings-body', NativeBody),
  tr: optIn('twenty-native-settings-row', NativeRow),
  th: optIn('twenty-native-settings-header', NativeHeader),
  td: optIn('twenty-native-settings-cell', NativeCell),
  div: (props: Readonly<Record<string, unknown>>) => props.className === 'twenty-native-searchable-combobox' ? NativeSearchableComboboxBoundary : props.className === 'twenty-native-quotation-date' ? NativeQuotationDateField : props.className === 'twenty-native-spreadsheet-file' ? NativeSpreadsheetFileField : props.className === 'twenty-native-row-menu-boundary' ? NativeRowMenuBoundary : props.className === 'twenty-native-action-boundary' ? NativeActionBoundary : optIn('twenty-native-settings-pager', NativePager)(props),
};
