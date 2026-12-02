import { type ReactNode } from 'react';

export type LedgerRegisterColumn = {
  key: string;
  header: ReactNode;
  className?: string;
};

export type LedgerRegisterState = 'loading' | 'error' | 'empty' | 'ready';

export type LedgerRegisterProps = {
  classPrefix: string;
  direction: 'rtl' | 'ltr';
  css: string;
  columns: readonly LedgerRegisterColumn[];
  state: LedgerRegisterState;
  children?: ReactNode;
  header?: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  dismiss?: ReactNode;
  loading?: ReactNode;
  error?: ReactNode;
  empty?: ReactNode;
  headAriaHidden?: boolean;
};

// The shared frame for every settings/accounting register: one root, one style
// block, one dismiss layer, one header row and one grid. Callers own their own
// loading/error/empty blocks so a surface can keep the copy and skeleton that
// fits it while the register itself stays consistent.
export const LedgerRegister = ({
  classPrefix,
  direction,
  css,
  columns,
  state,
  children,
  header,
  toolbar,
  footer,
  dismiss,
  loading,
  error,
  empty,
  headAriaHidden = true,
}: LedgerRegisterProps) => (
  <div className={`${classPrefix}-root`} dir={direction}>
    <style>{css}</style>
    {dismiss}
    {header}
    {toolbar}
    {state === 'loading' ? loading : null}
    {state === 'error' ? error : null}
    {state === 'empty' ? empty : null}
    {state === 'ready' ? (
      <div className={`${classPrefix}-register`}>
        <div
          className={`${classPrefix}-head`}
          aria-hidden={headAriaHidden ? 'true' : undefined}
        >
          {columns.map((column) => (
            <span key={column.key} className={column.className}>
              {column.header}
            </span>
          ))}
        </div>
        {children}
      </div>
    ) : null}
    {footer}
  </div>
);
