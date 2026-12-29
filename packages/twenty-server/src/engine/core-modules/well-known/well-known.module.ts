import { Module } from '@nestjs/common';

import { WellKnownController } from 'src/engine/core-modules/well-known/controllers/well-known.controller';
import { TwentyConfigModule } from 'src/engine/core-modules/twenty-config/twenty-config.module';

import { WorkspaceDomainsModule } from 'src/engine/core-modules/domain/workspace-domains/workspace-domains.module';
import { DiscoveryOriginService } from 'src/engine/core-modules/well-known/discovery-origin.service';

@Module({
  providers: [DiscoveryOriginService],
  exports: [DiscoveryOriginService],
  imports: [TwentyConfigModule, WorkspaceDomainsModule],
  controllers: [WellKnownController],
})
export class WellKnownModule {}
