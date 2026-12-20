import { forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Temporal } from 'temporal-polyfill';
import { IconCalendar } from 'twenty-ui/icon';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { DatePicker } from '@/ui/input/components/internal/date/components/DatePicker';
import { useDateTimeFormat } from '@/localization/hooks/useDateTimeFormat';
import { DateFormat } from '@/localization/constants/DateFormat';
import { formatJalaliDateInputString } from '@/localization/utils/jalali/formatJalaliDateInputString';
import { formatDigitsAsPersian } from '@/localization/utils/jalali/formatDigitsAsPersian';

type Props = {
  title?: string;
  'aria-label'?: string;
  onClick?: (event: unknown) => void;
};

// The quotation/SettingsDialog overlay uses z-index 10000. Mount at the
// same viewport-overlay layer as the searchable combobox, not below the modal.
const CALENDAR_OVERLAY_Z_INDEX = 10020;
const VIEWPORT_MARGIN = 8;

const parseValue = (value: unknown): string | null => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try { return Temporal.PlainDate.from(value).toString(); } catch { return null; }
};

export const NativeQuotationDateField = forwardRef<HTMLDivElement, Props>((props, ref) => {
  const { calendar } = useDateTimeFormat();
  const instanceId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => root.current!, []);
  let config: { value?: unknown; disabled?: boolean } = {};
  try { config = JSON.parse(props.title ?? '{}') ?? {}; } catch {}
  const initial = parseValue(config.value);
  const [selected, setSelected] = useState(initial);
  const [anchor, setAnchor] = useState(initial);
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  const label = props['aria-label'] ?? 'تاریخ';
  const display = selected === null ? 'انتخاب تاریخ…' : calendar === 'persian'
    ? formatDigitsAsPersian(formatJalaliDateInputString({ isoPlainDate: selected, dateFormat: DateFormat.YEAR_FIRST }))
    : selected;
  const commit = (next: string | null) => {
    if (config.disabled) return;
    if (next !== null && parseValue(next) === null) return;
    setSelected(next);
    setAnchor(next);
    setOpen(false);
    props.onClick?.({ type: 'click', target: { value: next ?? '' } });
  };

  useLayoutEffect(() => {
    if (!open) return;
    const win = root.current?.ownerDocument.defaultView;
    if (!win) return;
    const position = () => {
      const anchorRect = trigger.current?.getBoundingClientRect();
      const panelRect = panel.current?.getBoundingClientRect();
      if (!anchorRect || !panelRect) return;
      const below = win.innerHeight - anchorRect.bottom - VIEWPORT_MARGIN;
      const above = anchorRect.top - VIEWPORT_MARGIN;
      const flip = below < panelRect.height && above > below;
      const preferredTop = flip ? anchorRect.top - 4 - panelRect.height : anchorRect.bottom + 4;
      const top = Math.max(VIEWPORT_MARGIN, Math.min(preferredTop, win.innerHeight - VIEWPORT_MARGIN - panelRect.height));
      const right = Math.max(VIEWPORT_MARGIN, win.innerWidth - anchorRect.right);
      const left = Math.max(VIEWPORT_MARGIN, win.innerWidth - right - panelRect.width);
      setPanelStyle({ top, left });
    };
    position();
    win.addEventListener('resize', position);
    win.addEventListener('scroll', position, true);
    const observer = new ResizeObserver(position);
    if (panel.current) observer.observe(panel.current);
    return () => { observer.disconnect(); win.removeEventListener('resize', position); win.removeEventListener('scroll', position, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const doc = root.current?.ownerDocument;
    if (!doc) return;
    const outside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target === null) return;
      if (root.current?.contains(target) || panel.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-floating-ui-portal]') !== null) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    };
    doc.addEventListener('mousedown', outside, true);
    doc.addEventListener('keydown', escape, true);
    return () => { doc.removeEventListener('mousedown', outside, true); doc.removeEventListener('keydown', escape, true); };
  }, [open]);

  return (
    <div ref={root} className="qd-native-date" style={{ minWidth: 0 }}>
      <button ref={trigger} type="button" aria-label={label} aria-expanded={open} disabled={config.disabled}
        onClick={() => { setAnchor(selected); setPanelStyle({ visibility: 'hidden' }); setOpen((value) => !value); }}
        style={{
          width: '100%', boxSizing: 'border-box', minHeight: 'var(--qd-control-height, 36px)',
          border: `1px solid ${themeCssVariables.border.color.medium}`, borderRadius: 6,
          background: themeCssVariables.background.primary, color: themeCssVariables.font.color.primary,
          fontFamily: 'inherit', fontSize: 13, padding: '6px 9px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
        }}>
        <span dir={selected === null ? undefined : 'ltr'}>{display}</span>
        <IconCalendar size={16} />
      </button>
      {open && !config.disabled && root.current !== null && createPortal(
        <div ref={panel} role="dialog" aria-label={label} data-testid="quotation-date-overlay"
          style={{
            position: 'fixed', zIndex: CALENDAR_OVERLAY_Z_INDEX, top: 0, left: 0,
            direction: 'rtl', maxHeight: 'calc(100vh - 16px)', overflow: 'auto',
            background: themeCssVariables.background.primary, borderRadius: 8,
            boxShadow: themeCssVariables.boxShadow.strong, ...panelStyle,
          }}>
          <DatePicker instanceId={instanceId} plainDateString={anchor}
            hideHeaderInput
            nativeHeaderSelects
            onChange={setAnchor}
            onClose={commit}
            onClear={() => commit(null)} />
        </div>,
        root.current.ownerDocument.body,
      )}
    </div>
  );
});
