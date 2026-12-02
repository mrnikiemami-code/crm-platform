import { describe, expect, it } from 'vitest';

import {
  ACCOUNTING_DOCUMENT_TYPES,
  enabledAccountingDocumentTypes,
  findAccountingDocumentType,
  isAccountingDocumentTypeId,
} from 'src/domain/accounting-documents/document-types';

describe('accounting document type registry', () => {
  it('enables exactly the implemented quotation type', () => {
    expect(
      ACCOUNTING_DOCUMENT_TYPES.filter((type) => type.enabled).map(
        (type) => type.id,
      ),
    ).toEqual(['QUOTATION']);
  });

  it('keeps every declared type addressable by id', () => {
    for (const type of ACCOUNTING_DOCUMENT_TYPES) {
      expect(findAccountingDocumentType(type.id)?.id).toBe(type.id);
      expect(isAccountingDocumentTypeId(type.id)).toBe(true);
    }
  });

  it('rejects an id that is not declared', () => {
    expect(isAccountingDocumentTypeId('UNKNOWN')).toBe(false);
    expect(findAccountingDocumentType('UNKNOWN')).toBeUndefined();
  });

  it('gives every type source copy for translation', () => {
    for (const type of ACCOUNTING_DOCUMENT_TYPES) {
      expect(type.labelMessage.trim().length).toBeGreaterThan(0);
    }
  });

  it('never offers a future type as enabled', () => {
    expect(enabledAccountingDocumentTypes().map((type) => type.id)).toEqual([
      'QUOTATION',
    ]);
  });
});
