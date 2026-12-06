// Builds Nest save-draft atomic plans for T03 financial scenarios from the
// single Money Domain planner — no hand-made totals.
import { writeFileSync } from 'node:fs';

import {
  buildDraftQuotationPlan,
  type DraftLineInput,
  type DraftQuotationInput,
} from 'src/domain/quotation/draft-quotation';
import { buildDraftQuotationSaveRequest } from 'src/services/quotation-save.service';

type Scenario =
  | 'REF_53273'
  | 'NO_DISCOUNT'
  | 'LINE_PERCENT_FIXED'
  | 'DOC_PERCENT_FIXED'
  | 'DOC_FIXED_ONLY'
  | 'COMBINED'
  | 'TAX_DUTY'
  | 'EXEMPT'
  | 'ZERO_TAX'
  | 'BAD_CURRENCY'
  | 'INCONSISTENT_TOTALS';

const [
  ,
  ,
  scenario,
  personId,
  taxPolicy,
  rateBasisPoints,
  dutyRateBasisPoints,
  itemId,
  itemName,
  itemKind,
  unitRecordId,
  unitLabel,
  outputPath,
] = process.argv;

if (!outputPath || !scenario) {
  console.error(
    'usage: generate-t03-payload.ts <scenario> <personId> <taxPolicy> <rateBp> <dutyBp> <itemId> <name> <kind> <unitRecordId> <unitLabel> <out.json>',
  );
  process.exit(2);
}

const policyDefinition = {
  id: taxPolicy,
  label: taxPolicy,
  rateBasisPoints: BigInt(rateBasisPoints),
  dutyRateBasisPoints: BigInt(dutyRateBasisPoints),
  isExempt:
    Number(rateBasisPoints) === 0 && Number(dutyRateBasisPoints) === 0,
};

const baseLine = (
  overrides: Partial<DraftLineInput> = {},
): DraftLineInput => ({
  clientLineId: `t03-${Math.random().toString(16).slice(2)}`,
  catalogItemId: itemId,
  kind: itemKind as never,
  name: itemName,
  description: null,
  unit: unitLabel,
  unitRecordId,
  quantityText: '1',
  unitPriceText: '10000',
  moneyUnit: 'IRR',
  discount: { kind: 'NONE' },
  taxPolicy,
  taxPolicyDefinition: policyDefinition,
  ...overrides,
});

const buildInput = (kind: Scenario): DraftQuotationInput => {
  const common = {
    quotationId: null as string | null,
    status: 'DRAFT' as const,
    customerType: 'PERSON' as const,
    personId,
    companyId: null as string | null,
    name: `T03-${kind}-${Date.now()}`,
    paymentTerms: 'نقد',
    taxPolicy,
    taxPolicyDefinition: policyDefinition,
    currencyCode: 'IRR',
    displayMoneyUnit: 'IRR' as const,
  };

  switch (kind) {
    case 'REF_53273':
      return {
        ...common,
        documentDiscount: { kind: 'AMOUNT', text: '1000' },
        lines: [
          baseLine({
            quantityText: '3',
            unitPriceText: '17500',
            discount: { kind: 'RATE', percentText: '5' },
            taxPolicyDefinition: {
              id: taxPolicy,
              label: taxPolicy,
              rateBasisPoints: 600n,
              dutyRateBasisPoints: 300n,
              isExempt: false,
            },
          }),
        ],
      };
    case 'NO_DISCOUNT':
      return {
        ...common,
        documentDiscount: { kind: 'NONE' },
        lines: [baseLine({ quantityText: '2', unitPriceText: '5000' })],
      };
    case 'LINE_PERCENT_FIXED':
      return {
        ...common,
        documentDiscount: { kind: 'NONE' },
        lines: [
          baseLine({
            quantityText: '1',
            unitPriceText: '100000',
            discount: { kind: 'RATE', percentText: '10' },
          }),
          baseLine({
            clientLineId: 't03-line-fixed',
            quantityText: '1',
            unitPriceText: '50000',
            discount: { kind: 'AMOUNT', text: '5000' },
          }),
        ],
      };
    case 'DOC_PERCENT_FIXED':
      return {
        ...common,
        documentDiscount: { kind: 'RATE', percentText: '10' },
        lines: [baseLine({ quantityText: '1', unitPriceText: '200000' })],
      };
    case 'DOC_FIXED_ONLY':
      return {
        ...common,
        documentDiscount: { kind: 'AMOUNT', text: '1000' },
        lines: [
          baseLine({ clientLineId: 'fixed-a', unitPriceText: '10000' }),
          baseLine({ clientLineId: 'fixed-b', unitPriceText: '30000' }),
        ],
      };
    case 'COMBINED':
      return {
        ...common,
        documentDiscount: { kind: 'AMOUNT', text: '1000' },
        lines: [
          baseLine({
            quantityText: '3',
            unitPriceText: '17500',
            discount: { kind: 'RATE', percentText: '5' },
          }),
        ],
      };
    case 'TAX_DUTY':
      return {
        ...common,
        documentDiscount: { kind: 'NONE' },
        lines: [
          baseLine({
            quantityText: '1',
            unitPriceText: '1000000',
            taxPolicyDefinition: {
              id: taxPolicy,
              label: taxPolicy,
              rateBasisPoints: 600n,
              dutyRateBasisPoints: 300n,
              isExempt: false,
            },
          }),
        ],
      };
    case 'EXEMPT':
    case 'ZERO_TAX':
      return {
        ...common,
        taxPolicyDefinition: {
          id: taxPolicy,
          label: taxPolicy,
          rateBasisPoints: 0n,
          dutyRateBasisPoints: 0n,
          isExempt: true,
        },
        documentDiscount: { kind: 'NONE' },
        lines: [
          baseLine({
            quantityText: '1',
            unitPriceText: '25000',
            taxPolicyDefinition: {
              id: taxPolicy,
              label: taxPolicy,
              rateBasisPoints: 0n,
              dutyRateBasisPoints: 0n,
              isExempt: true,
            },
          }),
        ],
      };
    case 'BAD_CURRENCY':
      return {
        ...common,
        currencyCode: 'USD',
        documentDiscount: { kind: 'NONE' },
        lines: [baseLine()],
      };
    case 'INCONSISTENT_TOTALS':
      return {
        ...common,
        documentDiscount: { kind: 'NONE' },
        lines: [baseLine({ quantityText: '1', unitPriceText: '1000' })],
      };
    default:
      throw new Error(`unknown scenario ${kind}`);
  }
};

const input = buildInput(scenario as Scenario);
const plan = buildDraftQuotationPlan(input);

if (!plan.ok) {
  writeFileSync(
    outputPath,
    JSON.stringify({ refused: true, refusal: plan.refusal }, null, 2),
  );
  console.log('REFUSED', plan.refusal.code);
  process.exit(0);
}

const request = buildDraftQuotationSaveRequest(plan.value, null);

if (scenario === 'INCONSISTENT_TOTALS') {
  request.header.totalExact = '1.000000';
  request.header.roundingExact = '0.000000';
}

if (scenario === 'BAD_CURRENCY') {
  request.header.currencyCode = 'USD';
  for (const line of request.lines) {
    line.currencyCode = 'USD';
  }
}

writeFileSync(outputPath, JSON.stringify(request, null, 2));
console.log('WROTE', outputPath, 'total', request.header.totalExact);
