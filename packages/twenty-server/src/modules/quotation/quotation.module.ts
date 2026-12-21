import { Module } from '@nestjs/common';
import { QuotationCatalogPickerService } from 'src/modules/quotation/services/quotation-catalog-picker.service';
import { PriceListMembershipService } from 'src/modules/quotation/services/price-list-membership.service';
import { PriceListVersionService } from 'src/modules/quotation/services/price-list-version.service';
import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { AccountingItemApplyService } from 'src/modules/quotation/services/accounting-item-apply.service';
import { AccountingCustomerFinanceService } from 'src/modules/quotation/services/accounting-customer-finance.service';
import { AccountingPartyOutboundService } from 'src/modules/quotation/services/accounting-party-outbound.service';
import { AccountingPartyApplyService } from 'src/modules/quotation/services/accounting-party-apply.service';

import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationVariableEntity } from 'src/engine/core-modules/application/application-variable/application-variable.entity';
import { ApplicationVariableEntityModule } from 'src/engine/core-modules/application/application-variable/application-variable.module';
import { SecretEncryptionModule } from 'src/engine/core-modules/secret-encryption/secret-encryption.module';
import { UserWorkspaceEntity } from 'src/engine/core-modules/user-workspace/user-workspace.entity';
import { LogicFunctionExecutorModule } from 'src/engine/core-modules/logic-function/logic-function-executor/logic-function-executor.module';
import { AccountingOperationDispatchService } from 'src/modules/quotation/services/accounting-operation-dispatch.service';
import { AuthModule } from 'src/engine/core-modules/auth/auth.module';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';
import { provideWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/provide-workspace-scoped-repository';
import { QuotationUiController } from 'src/modules/quotation/controllers/quotation-ui.controller';
import { QuotationQueryHookModule } from 'src/modules/quotation/query-hooks/quotation-query-hook.module';
import { QuotationCommunicationOutboundService } from 'src/modules/quotation/services/quotation-communication-outbound.service';
import { QuotationCustomerLinkService } from 'src/modules/quotation/services/quotation-customer-link.service';
import { QuotationDraftPersistenceService } from 'src/modules/quotation/services/quotation-draft-persistence.service';
import { QuotationPdfService } from 'src/modules/quotation/services/quotation-pdf.service';
import { QuotationShareService } from 'src/modules/quotation/services/quotation-share.service';
import { QuotationUiService } from 'src/modules/quotation/services/quotation-ui.service';
import { QuotationIssuerAuthorityService } from 'src/modules/quotation/services/quotation-issuer-authority.service';
import { QuotationSellerAuthorityService } from 'src/modules/quotation/services/quotation-seller-authority.service';
import { TaxPolicyAuthorityService } from 'src/modules/quotation/services/tax-policy-authority.service';
import { RoundingRuleAuthorityService } from 'src/modules/quotation/services/rounding-rule-authority.service';
import { QuotationCurrencyAuthorityService } from 'src/modules/quotation/services/quotation-currency-authority.service';
import { QuotationUnitAuthorityService } from 'src/modules/quotation/services/quotation-unit-authority.service';
import { AccountingConnectionAuthorityService } from 'src/modules/quotation/services/accounting-connection-authority.service';
import { AccountingDestinationProbeService } from 'src/modules/quotation/services/accounting-destination-probe.service';
import { AccountingSyncHistoryService } from 'src/modules/quotation/services/accounting-sync-history.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserWorkspaceEntity, ApplicationVariableEntity]),
    ApplicationVariableEntityModule,
    SecretEncryptionModule,
    AuthModule,
    CoreCommonApiModule,
    LogicFunctionExecutorModule,
    WorkspaceCacheModule,
    WorkspaceCacheStorageModule,
    QuotationQueryHookModule,
  ],
  controllers: [QuotationUiController],
  providers: [
    provideWorkspaceScopedRepository(ApplicationVariableEntity),
    PriceListVersionService,
    PriceListMembershipService,
    QuotationCatalogPickerService,
    QuotationUiService,
    QuotationPdfService,
    QuotationCustomerLinkService,
    QuotationCommunicationOutboundService,
    QuotationShareService,
    QuotationDraftPersistenceService,
    QuotationIssuerAuthorityService,
    QuotationSellerAuthorityService,
    TaxPolicyAuthorityService,
    RoundingRuleAuthorityService,
    QuotationCurrencyAuthorityService,
    QuotationUnitAuthorityService,
    AccountingDestinationProbeService,
    AccountingConnectionAuthorityService,
    AccountingOperationDispatchService,
    AccountingPartyApplyService,
    AccountingPartyOutboundService,
    AccountingCustomerFinanceService,
    AccountingItemApplyService,
    AccountingSyncHistoryService,
  ],
})
export class QuotationModule {}
