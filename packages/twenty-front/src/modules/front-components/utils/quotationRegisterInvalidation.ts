// Host-local invalidation for the REST-backed quotation register. Never reload
// the browser or remount unrelated guest components. A same-register action
// already reloads its own list, so only cross-component writes invalidate it.
const EVENT = 'twenty:quotation-register-changed';
const ACCOUNTING_REGISTER_ID = '5f8a2c31-9d47-4e6b-b1a8-3c7d9e0f2a41';

type QuotationRegisterChange = { applicationId: string; sourceFrontComponentId: string };

export const isQuotationAccountingRegister = (identifier: string | null | undefined) =>
  identifier === ACCOUNTING_REGISTER_ID;

// Prefer the stable manifest name from FindOne when the metadata snapshot is
// incomplete or keyed only by workspace record id.
export const isQuotationAccountingRegisterComponent = (params: {
  name?: string | null;
  universalIdentifier?: string | null;
}) =>
  params.name === 'accounting-documents' ||
  isQuotationAccountingRegister(params.universalIdentifier);

export const notifyQuotationRegisterChanged = (detail: QuotationRegisterChange) => {
  window.dispatchEvent(new CustomEvent<QuotationRegisterChange>(EVENT, { detail }));
};

export const subscribeQuotationRegisterChanges = (
  applicationId: string, frontComponentId: string, onChange: () => void,
) => {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<QuotationRegisterChange>).detail;
    if (detail?.applicationId === applicationId && detail.sourceFrontComponentId !== frontComponentId) onChange();
  };
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
};
