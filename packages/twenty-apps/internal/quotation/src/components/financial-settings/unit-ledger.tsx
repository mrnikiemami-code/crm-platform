import { useState } from 'react';

import { RowMenu } from 'src/components/financial-settings/row-menu';

export type UnitView = {
  id: string;
  code: string;
  name: string;
  accountingCode: string;
  isActive: boolean;
  catalogItemCount: number;
};

export type UnitLedgerProps = {
  rows: UnitView[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCreate?: () => void;
  onEdit: (id: string) => void;
  onToggleActive: (id: string) => void;
  emptyTitle?: string;
  emptyBody?: string;
};

const CSS = `
.ul-register { border: 1px solid var(--t-color-gray5); border-radius: 8px; background: var(--t-color-gray1); }
.ul-head { display: grid; grid-template-columns: minmax(180px, 1.5fr) minmax(150px, 1fr) minmax(160px, 1fr) auto; gap: 12px; padding: 9px 18px; border-bottom: 1px solid var(--t-color-gray4); background: var(--t-color-gray2); border-radius: 7px 7px 0 0; font-size: 11.5px; font-weight: 600; color: var(--t-color-gray11); }
.ul-row { position: relative; display: grid; grid-template-columns: minmax(180px, 1.5fr) minmax(150px, 1fr) minmax(160px, 1fr) auto; gap: 12px; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--t-color-gray4); transition: background 0.15s ease; }
.ul-row:last-child { border-bottom: 0; }
.ul-row:hover { background: var(--t-color-gray2); }
.ul-row.is-off .ul-name { color: var(--t-color-gray11); }
.ul-ident { min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.ul-name { font-size: 16px; font-weight: 500; color: var(--t-color-gray12); margin: 0; line-height: 1.4; }
.ul-badges { display: flex; flex-wrap: wrap; gap: 5px; }
.ul-badge { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; font-size: 11.5px; font-weight: 600; padding: 2px 9px; line-height: 1.6; white-space: nowrap; }
.ul-badge-on { background: var(--t-color-gray4); color: var(--t-color-gray11); }
.ul-badge-on::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--t-color-turquoise9); }
.ul-badge-off { background: var(--t-color-gray4); color: var(--t-color-gray11); }
.ul-code { font-size: 12px; color: var(--t-color-gray11); direction: ltr; unicode-bidi: isolate; font-family: var(--t-code-font-family, ui-monospace, monospace); }
.ul-acct { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.ul-acct-chip { display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; background: var(--t-color-gray3); border: 1px solid var(--t-color-gray4); border-radius: 4px; padding: 3px 8px; font-size: 13px; color: var(--t-color-gray12); direction: ltr; unicode-bidi: isolate; font-family: var(--t-code-font-family, ui-monospace, monospace); }
.ul-acct-empty { color: var(--t-color-gray9); }
.ul-used { font-size: 12.5px; color: var(--t-color-gray11); }
.ul-count { font-size: 20px; font-weight: 600; line-height: 1.2; color: var(--t-color-gray12); font-variant-numeric: tabular-nums; }
.ul-count-cap { display: block; font-size: 11.5px; color: var(--t-color-gray11); margin-bottom: 1px; }
.ul-actions { display: inline-flex; align-items: center; gap: 8px; justify-self: end; }
.ul-root { position: relative; }
.ul-root .fs-menu-root.is-open { position: relative; z-index: 40; }
.ul-menu-dismiss { position: absolute; inset: 0; z-index: 30; background: transparent; border: 0; padding: 0; margin: 0; cursor: default; }
.ul-empty { border: 1px solid var(--t-color-gray5); border-radius: 8px; background: var(--t-color-gray1); padding: 52px 28px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.ul-empty-ic { width: 46px; height: 46px; border-radius: 12px; background: var(--t-color-gray4); display: flex; align-items: center; justify-content: center; color: var(--t-color-gray11); margin-bottom: 4px; }
.ul-empty-ic svg { width: 22px; height: 22px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ul-empty h3 { margin: 0; font-size: 17px; font-weight: 600; color: var(--t-color-gray12); }
.ul-empty p { margin: 0; font-size: 14px; color: var(--t-color-gray11); max-width: 420px; line-height: 1.7; }
.ul-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 14px; border-radius: 6px; border: 1px solid transparent; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; margin-top: 10px; transition: background 0.15s ease, transform 0.1s ease; }
.ul-btn:active { transform: scale(0.98); }
.ul-btn:focus-visible { outline: 2px solid var(--t-color-blue9); outline-offset: 2px; }
.ul-btn-primary { background: var(--t-color-blue9); color: var(--t-color-gray1); }
.ul-btn-primary:hover { background: var(--t-color-blue10); }
.ul-btn-ghost { background: var(--t-color-gray1); border-color: var(--t-color-gray6); color: var(--t-color-gray12); margin-top: 0; }
.ul-btn-ghost:hover { background: var(--t-color-gray4); }
.ul-err { display: flex; align-items: flex-start; gap: 10px; padding: 13px 16px; margin-bottom: 16px; background: var(--t-background-danger); border: 1px solid var(--t-color-red5); border-radius: 8px; font-size: 14px; color: var(--t-color-red12); line-height: 1.6; }
.ul-err svg { width: 16px; height: 16px; stroke: var(--t-color-red11); fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; margin-top: 3px; flex: none; }
.ul-err-body { flex: 1; min-width: 0; }
.ul-err .ul-btn { height: 30px; font-size: 13px; margin-top: 2px; }
.ul-skel-note { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--t-color-gray11); margin-bottom: 14px; }
.ul-skel-note svg { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; animation: ul-spin 1s linear infinite; }
@keyframes ul-spin { to { transform: rotate(360deg); } }
.ul-skel-row { display: grid; grid-template-columns: 1.5fr 1fr 1fr 44px; gap: 16px; align-items: center; padding: 18px; border-bottom: 1px solid var(--t-color-gray4); }
.ul-skel-row:last-child { border-bottom: 0; }
.ul-skel { background: var(--t-color-gray4); border-radius: 6px; animation: ul-pulse 1.2s ease-in-out infinite alternate; }
@keyframes ul-pulse { from { opacity: 1; } to { opacity: 0.45; } }
.ul-skel-col { display: flex; flex-direction: column; gap: 8px; }
.ul-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 720px) {
  .ul-head { display: none; }
  .ul-row { grid-template-columns: 1fr auto; gap: 8px 10px; padding: 14px 16px; align-items: start; }
  .ul-ident { grid-column: 1; grid-row: 1; }
  .ul-actions { grid-column: 2; grid-row: 1; justify-self: end; }
  .ul-acct, .ul-count-cell { grid-column: 1 / -1; grid-row: 2; }
  .ul-acct { flex-direction: row; align-items: center; gap: 10px; flex-wrap: wrap; }
  .ul-skel-row { grid-template-columns: 1fr; gap: 10px; }
}
@media (prefers-reduced-motion: reduce) {
  .ul-skel, .ul-skel-note svg { animation: none !important; }
}
`;

const faDigits = (value: string | number): string =>
  String(value).replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

const InboxIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
    <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
  </svg>
);

const AlertIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);

const RefreshIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M23 4v6h-6" />
    <path d="M1 20v-6h6" />
    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" />
    <path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
  </svg>
);

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: 15, height: 15, stroke: 'currentColor', fill: 'none', strokeWidth: 1.8, strokeLinecap: 'round' }}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const UnitLedger = ({
  rows,
  loading = false,
  error = null,
  onRetry,
  onCreate,
  onEdit,
  onToggleActive,
  emptyTitle = 'هنوز واحدی ثبت نشده',
  emptyBody = 'واحد اندازه‌گیری، کالاها را در پیش‌فاکتور قابل انتخاب می‌کند. یک واحد بسازید تا کالاها بتوانند به آن اشاره کنند.',
}: UnitLedgerProps) => {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  return (
    <div
      className="ul-root"
      dir="rtl"
      onPointerDown={() => {
        if (openMenuId !== null) {
          setOpenMenuId(null);
        }
      }}
    >
      <style>{CSS}</style>
      {openMenuId !== null ? (
        <button
          type="button"
          className="ul-menu-dismiss"
          data-ledger-menu-dismiss="true"
          aria-label="بستن منو"
          onClick={() => setOpenMenuId(null)}
        />
      ) : null}

      {loading && (
        <>
          <div className="ul-skel-note">
            <RefreshIcon />
            در حال بارگذاری واحدها…
          </div>
          <div className="ul-register" aria-busy="true">
            <span className="ul-sr">در حال بارگذاری</span>
            {[0, 1, 2].map((index) => (
              <div key={index} className="ul-skel-row">
                <div className="ul-skel-col">
                  <div className="ul-skel" style={{ height: 16, width: '62%' }} />
                  <div className="ul-skel" style={{ height: 12, width: '40%' }} />
                </div>
                <div className="ul-skel" style={{ height: 26, width: '58%' }} />
                <div className="ul-skel" style={{ height: 26, width: '46%' }} />
                <div className="ul-skel" style={{ height: 26, width: 26, borderRadius: 6 }} />
              </div>
            ))}
          </div>
        </>
      )}

      {!loading && error && (
        <div className="ul-err" role="alert">
          <AlertIcon />
          <div className="ul-err-body">{error}</div>
          {onRetry && (
            <button type="button" className="ul-btn ul-btn-ghost" onClick={onRetry}>
              تلاش مجدد
            </button>
          )}
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="ul-empty">
          <div className="ul-empty-ic">
            <InboxIcon />
          </div>
          <h3>{emptyTitle}</h3>
          <p>{emptyBody}</p>
          {onCreate && (
            <button type="button" className="ul-btn ul-btn-primary" onClick={onCreate}>
              <PlusIcon />
              واحد جدید
            </button>
          )}
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="ul-register">
          <div className="ul-head" aria-hidden="true">
            <span>واحد</span>
            <span>کد حسابداری</span>
            <span>کالاها</span>
            <span />
          </div>
          {rows.map((row) => (
            <div
              key={row.id}
              className={row.isActive ? 'ul-row' : 'ul-row is-off'}
              data-record-id={row.id}
            >
              <div className="ul-ident">
                <p className="ul-name">{row.name}</p>
                <div className="ul-badges">
                  <span className={row.isActive ? 'ul-badge ul-badge-on' : 'ul-badge ul-badge-off'}>
                    {row.isActive ? 'فعال' : 'غیرفعال'}
                  </span>
                  {row.catalogItemCount > 0 && (
                    <span className="ul-badge ul-badge-off">در کالاها استفاده شده</span>
                  )}
                </div>
                <span className="ul-code">{row.code}</span>
              </div>

              <div className="ul-acct">
                {row.accountingCode.trim() === '' ? (
                  <span className="ul-acct-chip ul-acct-empty">—</span>
                ) : (
                  <span className="ul-acct-chip">{row.accountingCode}</span>
                )}
                <span className="ul-used">
                  {row.accountingCode.trim() === ''
                    ? 'کد حسابداری ثبت نشده'
                    : 'در اسناد مالی با این کد ثبت می‌شود'}
                </span>
              </div>

              <div className="ul-count-cell">
                <span className="ul-count-cap">کالاهای وابسته</span>
                <span className="ul-count">{faDigits(row.catalogItemCount)}</span>
              </div>

              <div className="ul-actions">
                <RowMenu
                  label={`عملیات ${row.name}`}
                  open={openMenuId === row.id}
                  onOpenChange={(next) =>
                    setOpenMenuId((current) =>
                      next ? row.id : current === row.id ? null : current,
                    )
                  }
                  items={[
                    {
                      id: 'edit',
                      label: 'ویرایش',
                      onSelect: () => onEdit(row.id),
                    },
                    {
                      id: 'toggle',
                      label: row.isActive ? 'غیرفعال' : 'فعال',
                      onSelect: () => onToggleActive(row.id),
                    },
                  ]}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
