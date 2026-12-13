import { QuotationPdfService } from 'src/modules/quotation/services/quotation-pdf.service';
import { hashQuotationRevision, type QuotationRevisionSnapshot } from 'src/modules/quotation/utils/quotation-revision-snapshot.util';
import { renderQuotationPdf } from 'src/modules/quotation/pdf/render-quotation-pdf';

jest.mock('src/modules/quotation/pdf/render-quotation-pdf', () => ({
  renderQuotationPdf: jest.fn(),
}));

const authContext = { type: 'apiKey', workspace: { id: 'workspace-1' } } as never;

const setup = () => {
  const resolveRoleId = jest.fn().mockResolvedValue('role-1');
  const quote = jest.fn().mockResolvedValue({
    id: 'quotation-1', status: 'DRAFT', personId: null, companyId: 'company-1',
  });
  const party = jest.fn().mockResolvedValue({ id: 'company-1', name: 'customer' });
  const revisionCount = jest.fn().mockResolvedValue(0);
  const revisions = jest.fn().mockResolvedValue([]);
  const lineCount = jest.fn().mockResolvedValue(2);
  const lines = jest.fn().mockResolvedValue([{ id: 'line-1' }]);
  const getRepository = jest.fn((name: string, options: Record<string, unknown>) => {
    switch (name) {
      case 'quotation': return { findOne: quote };
      case 'company': return { findOne: party };
      case 'quotationRevision': return options.shouldBypassPermissionChecks
        ? { count: revisionCount } : { find: revisions };
      case 'quotationLine': return options.shouldBypassPermissionChecks
        ? { count: lineCount } : { find: lines };
      default: throw new Error('unexpected repository');
    }
  });
  const manager = {
    getRepository,
    executeInWorkspaceContext: jest.fn((callback: () => Promise<unknown>) => callback()),
  };
  const service = new QuotationPdfService(manager as never, { resolveRoleId } as never);
  const generate = () => service.generateQuotationPdf({ authContext, quotationId: 'quotation-1' });
  return { generate, resolveRoleId, quote, party, revisionCount, revisions, lineCount, lines, getRepository };
};

describe('QuotationPdfService original actor authority', () => {
  beforeEach(() => { jest.clearAllMocks(); });

  it('denies missing actor role without reading records', async () => {
    const { generate, resolveRoleId, getRepository } = setup();
    resolveRoleId.mockResolvedValue(null);
    await expect(generate()).rejects.toThrow(/PERMISSION_MISSING/);
    expect(getRepository).not.toHaveBeenCalled();
  });

  it('does not read child data for a hidden quotation', async () => {
    const { generate, quote, getRepository, revisionCount } = setup();
    quote.mockResolvedValue(null);
    await expect(generate()).rejects.toThrow(/quotation not found/);
    expect(getRepository).toHaveBeenCalledWith('quotation', { unionOf: ['role-1'] });
    expect(revisionCount).not.toHaveBeenCalled();
  });

  it('refuses an inaccessible customer for an editable draft PDF', async () => {
    const { generate, party, revisionCount, lines } = setup();
    party.mockResolvedValue(null);
    await expect(generate()).rejects.toThrow(/PERMISSION_MISSING/);
    expect(revisionCount).toHaveBeenCalled();
    expect(lines).not.toHaveBeenCalled();
  });

  it('never falls back to a live PDF when the sealed revision is hidden', async () => {
    const { generate, revisionCount, getRepository, lines } = setup();
    revisionCount.mockResolvedValue(1);
    await expect(generate()).rejects.toThrow(/PERMISSION_MISSING/);
    expect(getRepository).toHaveBeenCalledWith('quotationRevision', { unionOf: ['role-1'] });
    expect(lines).not.toHaveBeenCalled();
    expect(renderQuotationPdf).not.toHaveBeenCalled();
  });

  it('renders a valid legacy seal without consulting mutable customer or catalog records', async () => {
    const { generate, quote, party, revisionCount, revisions, getRepository } = setup();
    quote.mockResolvedValue({ id: 'quotation-1', status: 'READY_TO_SEND', companyId: 'company-1', personId: null, sentAt: '2026-12-12T00:00:00.000Z' });
    party.mockRejectedValue(new Error('live customer unavailable'));
    const snapshot: QuotationRevisionSnapshot = {
      quotationId: 'quotation-1', version: 2, quotationNumber: 'QT-1',
      currencyCode: 'IRR', customerRef: 'company-1', taxPolicy: 'ZERO',
      taxRateBasisPoints: '0', paymentTerms: null, issuedAt: '2026-12-06T00:00:00.000Z',
      lines: [{ lineId: 'line-1', description: 'sealed item', unit: 'عدد',
        quantityScaled: '1000000', unitPriceMicros: '1000000', discountMicros: '0',
        taxMicros: '0', totalMicros: '1000000' }],
      totals: { grossMicros: '1000000', discountMicros: '0', netMicros: '1000000',
        taxMicros: '0', totalMicros: '1000000' },
    };
    revisionCount.mockResolvedValue(1);
    revisions.mockResolvedValue([{ id: 'revision-1', version: 1,
      snapshotJson: snapshot, snapshotHash: hashQuotationRevision(snapshot) }]);
    jest.mocked(renderQuotationPdf).mockResolvedValueOnce(Buffer.from('%PDF-'));
    await expect(generate()).resolves.toMatchObject({ fileName: 'quotation-QT-1.pdf' });
    expect(party).not.toHaveBeenCalled();
    expect(getRepository).not.toHaveBeenCalledWith('company', expect.anything());
    expect(renderQuotationPdf).toHaveBeenCalledWith(expect.objectContaining({
      customerName: '—', identityNote: expect.stringContaining('نسخه قدیمی'),
      documentTimestamp: '2026-12-06T00:00:00.000Z',
    }));
  });

  it('does not render a partial document when some lines are not visible', async () => {
    const { generate, getRepository } = setup();
    await expect(generate()).rejects.toThrow(/PERMISSION_MISSING/);
    expect(getRepository).toHaveBeenCalledWith('quotationLine', { unionOf: ['role-1'] });
    expect(renderQuotationPdf).not.toHaveBeenCalled();
  });
});
