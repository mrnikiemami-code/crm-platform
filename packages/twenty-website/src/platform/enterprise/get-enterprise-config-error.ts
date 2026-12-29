import { NextResponse } from 'next/server';

import { CRM_ENTERPRISE_ENABLED } from './crm-enterprise-distribution';

type EnterpriseConfigCheck = {
  route: string;
  feature: string;
  requiredEnvVars: string[];
};

export function getEnterpriseConfigError({
  route,
  feature,
  requiredEnvVars,
}: EnterpriseConfigCheck): NextResponse | null {
  if (!CRM_ENTERPRISE_ENABLED) {
    return NextResponse.json(
      { error: 'Enterprise is disabled in this distribution.' },
      { status: 503 },
    );
  }

  const missingEnvVars = requiredEnvVars.filter(
    (envVarName) => !process.env[envVarName],
  );

  if (missingEnvVars.length === 0) {
    return null;
  }

  console.error(
    `[${route}] 503 — ${missingEnvVars.join(', ')} ${
      missingEnvVars.length === 1 ? 'is' : 'are'
    } not configured`,
  );

  return NextResponse.json(
    { error: `${feature} is not configured.` },
    { status: 503 },
  );
}
