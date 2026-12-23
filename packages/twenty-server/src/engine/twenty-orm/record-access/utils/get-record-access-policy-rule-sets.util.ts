import {
  type RecordAccessPolicy,
  type RecordAccessRuleSet,
} from 'twenty-shared/types';
import { isObject } from '@sniptt/guards';

export const getRecordAccessPolicyRuleSets = (
  policy: RecordAccessPolicy,
): RecordAccessRuleSet[] =>
  [
    policy.read,
    policy.create,
    policy.update?.before,
    policy.update?.after,
    policy.delete,
    policy.restore,
    policy.destroy,
  ].filter((scope): scope is RecordAccessRuleSet => isObject(scope));
