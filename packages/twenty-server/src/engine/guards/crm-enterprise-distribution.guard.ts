import { type CanActivate, Injectable } from '@nestjs/common';

import { CRM_ENTERPRISE_ENABLED } from 'src/engine/core-modules/twenty-config/constants/crm-enterprise-distribution.constant';

@Injectable()
export class CrmEnterpriseDistributionGuard implements CanActivate {
  canActivate(): boolean {
    return CRM_ENTERPRISE_ENABLED;
  }
}
