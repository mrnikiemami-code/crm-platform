import { type QuotationDraftSaveHeader } from 'src/modules/quotation/types/quotation-draft-save.type';
import {
  EMPTY_QUOTATION_ISSUER_PROFILE,
  type QuotationIssuerProfile,
} from 'src/modules/quotation/utils/quotation-issuer-profile.util';

export type ResolvedDraftSalesRepresentative = {
  id: string;
  code: string;
  connectionId: string;
};

export type ResolvedDraftCommercialIdentity = {
  issuerProfile: QuotationIssuerProfile;
  sellerWorkspaceMemberId: string | null;
  visitorName: string | null;
  salesRepresentative?: ResolvedDraftSalesRepresentative | null;
};

export const commercialColumnsFromDraftHeader = (
  header: QuotationDraftSaveHeader,
  identity: ResolvedDraftCommercialIdentity = {
    issuerProfile: EMPTY_QUOTATION_ISSUER_PROFILE,
    sellerWorkspaceMemberId: null,
    visitorName: null,
  },
): Record<string, unknown> => ({
  expiresAt: header.expiresAt ?? null,
  paymentDueDate: header.paymentDueDate ?? null,
  deliveryTerms: header.deliveryTerms ?? null,
  documentNotes: header.documentNotes ?? null,
  issuerLegalName: identity.issuerProfile.legalName,
  issuerNationalId: identity.issuerProfile.nationalId,
  issuerEconomicCode: identity.issuerProfile.economicCode,
  issuerAddress: identity.issuerProfile.address,
  issuerPhone: identity.issuerProfile.phone,
  sellerWorkspaceMemberId: identity.sellerWorkspaceMemberId,
  visitorName: identity.visitorName,
  salesRepresentativeId: identity.salesRepresentative?.id ?? null,
  salesRepresentativeCode: identity.salesRepresentative?.code ?? null,
  salesRepresentativeConnectionId:
    identity.salesRepresentative?.connectionId ?? null,
  selectedPriceListId: header.selectedPriceListId ?? null,
  selectedPriceListName: header.selectedPriceListName ?? null,
});
