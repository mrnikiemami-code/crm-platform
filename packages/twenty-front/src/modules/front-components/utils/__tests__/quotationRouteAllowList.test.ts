import { isAllowedQuotationAction } from '@/front-components/utils/quotationRouteAllowList';

describe('quotationRouteAllowList', () => {
  it('allows lifecycle, pdf, customer-link, share, and draft-save actions only', () => {
    expect(isAllowedQuotationAction('get-lifecycle')).toBe(true);
    expect(isAllowedQuotationAction('transition')).toBe(true);
    expect(isAllowedQuotationAction('generate-pdf')).toBe(true);
    expect(isAllowedQuotationAction('create-customer-link')).toBe(true);
    expect(isAllowedQuotationAction('revoke-customer-link')).toBe(true);
    expect(isAllowedQuotationAction('share-quotation')).toBe(true);
    expect(isAllowedQuotationAction('accounting-documents-list')).toBe(true);
    expect(isAllowedQuotationAction('save-draft')).toBe(true);
    expect(isAllowedQuotationAction('catalog-picker-page')).toBe(true);
    expect(isAllowedQuotationAction('catalog-picker-lists')).toBe(true);
    expect(isAllowedQuotationAction('catalog-picker-transition-preview')).toBe(true);
    expect(isAllowedQuotationAction('catalog-picker-write')).toBe(false);
    expect(isAllowedQuotationAction('price-list-members-page')).toBe(true);
    expect(isAllowedQuotationAction('price-list-candidates-page')).toBe(true);
    expect(isAllowedQuotationAction('price-list-member-save')).toBe(true);
    expect(isAllowedQuotationAction('price-list-member-remove')).toBe(true);
    expect(isAllowedQuotationAction('price-list-workspace')).toBe(true);
    expect(isAllowedQuotationAction('price-list-version-create')).toBe(true);
    expect(isAllowedQuotationAction('price-list-version-save')).toBe(true);
    expect(isAllowedQuotationAction('price-list-version-publish')).toBe(true);
    expect(isAllowedQuotationAction('quotation-issuer-profile-get')).toBe(true);
    expect(isAllowedQuotationAction('quotation-issuer-profile-save')).toBe(
      true,
    );
    expect(isAllowedQuotationAction('quotation-seller-picker-page')).toBe(true);
    expect(
      isAllowedQuotationAction('accounting-connection-visitor-mappings-get'),
    ).toBe(true);
    expect(
      isAllowedQuotationAction('accounting-connection-visitor-mappings-save'),
    ).toBe(true);
    expect(isAllowedQuotationAction('price-list-version-destroy')).toBe(false);
    expect(isAllowedQuotationAction('price-list-member-destroy')).toBe(false);
    expect(isAllowedQuotationAction('delete-everything')).toBe(false);
  });
});
