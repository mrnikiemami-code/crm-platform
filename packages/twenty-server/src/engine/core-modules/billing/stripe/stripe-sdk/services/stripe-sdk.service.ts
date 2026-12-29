/* @license Enterprise */

import { Injectable } from '@nestjs/common';

import Stripe from 'stripe';

import { CRM_ENTERPRISE_ENABLED } from 'src/engine/core-modules/twenty-config/constants/crm-enterprise-distribution.constant';

@Injectable()
export class StripeSDKService {
  getStripe(stripeApiKey: string) {
    if (!CRM_ENTERPRISE_ENABLED) {
      throw new Error(
        'Platform subscription billing is disabled in this distribution.',
      );
    }

    return new Stripe(stripeApiKey, {});
  }
}
