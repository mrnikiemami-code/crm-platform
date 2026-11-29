// Form chrome shared by every prerequisite dialog so a new tab cannot invent its
// own look. Scoped by class name only; the panel adds its own root and media rules.
export const FINANCIAL_FORM_CSS = `
.tax-split-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.tax-field { display: flex; flex-direction: column; gap: 6px; }
.tax-field label {
  font-size: 12px;
  font-weight: 600;
  color: var(--t-color-gray11);
}
.tax-field input {
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--t-color-gray6);
  border-radius: 8px;
  background: var(--t-color-gray1);
  color: var(--t-color-gray12);
  font: inherit;
}
.tax-field.is-invalid input {
  border-color: var(--t-color-red7);
}
.tax-field input:focus-visible {
  outline: 2px solid var(--t-color-blue9);
  outline-offset: 1px;
}
.tax-field input:disabled {
  background: var(--t-color-gray3);
  color: var(--t-color-gray11);
}
.tax-hint {
  margin: 0;
  font-size: 12.5px;
  color: var(--t-color-gray11);
  line-height: 1.6;
}
.tax-computed {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--t-color-gray2);
  border: 1px solid var(--t-color-gray4);
  font-size: 13px;
}
.tax-computed strong {
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
.tax-unsaved {
  margin: 0;
  font-size: 12.5px;
  color: var(--t-color-orange11);
}
.tax-field-error, .tax-row-error {
  margin: 0;
  font-size: 12.5px;
  color: var(--t-color-red11);
}
.tax-row-notice {
  margin: 0;
  font-size: 12.5px;
  color: var(--t-color-orange11);
}
.tax-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  height: 36px;
  padding: 0 14px;
  border-radius: 6px;
  border: 1px solid var(--t-color-gray6);
  background: var(--t-color-gray1);
  color: var(--t-color-gray12);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.tax-btn:hover:not(:disabled) { background: var(--t-color-gray3); }
.tax-btn:focus-visible {
  outline: 2px solid var(--t-color-blue9);
  outline-offset: 2px;
}
.tax-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.tax-btn-primary {
  background: var(--t-color-blue9);
  border-color: var(--t-color-blue9);
  color: var(--t-color-gray1);
}
.tax-btn-primary:hover:not(:disabled) {
  background: var(--t-color-blue10);
}
`;

export const FINANCIAL_FORM_MEDIA_CSS = `
@media (max-width: 720px) {
  .tax-split-2 { grid-template-columns: 1fr; }
  .tax-field input { height: 44px; }
  .tax-btn { min-height: 44px; height: 44px; }
}
`;
