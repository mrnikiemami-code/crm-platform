// Asan Factor wire fields that CRM quotation/proforma must not invent without explicit mapping.
// Guide: proforma does not record serial; header StorageID ignored for proforma;
// VisitorID=0 means none. Free-text visitorName alone never fabricates a VisitorID;
// non-zero VisitorID travels only via an explicit destination-scoped workspaceMember -> VisitorID mapping.

export const PROFORMA_UNSUPPORTED_VENDOR_FIELDS = [
  {
    wireField: 'VisitorID',
    reason:
      'CRM visitorName is a label only; no vendor VisitorID is fabricated without explicit destination workspaceMember mapping',
  },
  {
    wireField: 'StorageID',
    reason:
      'Proforma header StorageID is ignored by guide; warehouse ids are not invented',
  },
  {
    wireField: 'Serial',
    reason:
      'Proforma does not record serial; serials stay read-only catalog observation',
  },
] as const;

export const isProformaVendorFieldSupported = (wireField: string): boolean =>
  !PROFORMA_UNSUPPORTED_VENDOR_FIELDS.some(
    (entry) => entry.wireField === wireField,
  );
