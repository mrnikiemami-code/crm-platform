// Builds the exact draft-save request the draft form would send, from the app's own
// domain planner. A transaction test must replay the real payload, not a hand-made
// approximation the parser rejects before any write is attempted.
//
// The tax rate comes from the workspace's live policy: the planner derives the
// totals from it, and the server refuses a declared rate that disagrees.
import { buildDraftQuotationPlan, type DraftQuotationInput } from 'src/domain/quotation/draft-quotation';
import { buildDraftQuotationSaveRequest } from 'src/services/quotation-save.service';
import { writeFileSync } from 'node:fs';

const [
  ,
  ,
  itemId,
  itemName,
  itemKind,
  unitRecordId,
  itemUnit,
  priceText,
  personId,
  taxPolicy,
  rateBasisPoints,
  dutyRateBasisPoints,
  outputPath,
] = process.argv;

if (!outputPath) {
  console.error(
    'usage: generate-a03-payload.ts <itemId> <name> <kind> <unitRecordId> <unitLabel> <priceToman> <personId> <taxPolicy> <rateBp> <dutyBp> <out.json>',
  );
  process.exit(2);
}

const input: DraftQuotationInput = {
  quotationId: null,
  status: 'DRAFT',
  customerType: 'PERSON',
  personId,
  companyId: null,
  name: `CRM129-A03-${Date.now()}`,
  paymentTerms: 'نقد',
  taxPolicy,
  taxPolicyDefinition: {
    id: taxPolicy,
    label: taxPolicy,
    rateBasisPoints: BigInt(rateBasisPoints),
    dutyRateBasisPoints: BigInt(dutyRateBasisPoints),
    isExempt: Number(rateBasisPoints) === 0 && Number(dutyRateBasisPoints) === 0,
  },
  currencyCode: 'IRR',
  displayMoneyUnit: 'RIAL',
  documentDiscount: { kind: 'NONE' },
  lines: [
    {
      clientLineId: 'a03-line-1',
      catalogItemId: itemId,
      kind: itemKind as never,
      name: itemName,
      description: null,
      unit: itemUnit,
      unitRecordId,
      quantityText: '2',
      unitPriceText: priceText,
      moneyUnit: 'TOMAN',
      discount: { kind: 'NONE' },
      taxPolicy,
      taxPolicyDefinition: {
        id: taxPolicy,
        label: taxPolicy,
        rateBasisPoints: BigInt(rateBasisPoints),
        dutyRateBasisPoints: BigInt(dutyRateBasisPoints),
        isExempt: Number(rateBasisPoints) === 0 && Number(dutyRateBasisPoints) === 0,
      },
    },
  ],
};

const plan = buildDraftQuotationPlan(input);

if (!plan.ok) {
  console.error('PLAN_REFUSED', JSON.stringify(plan.refusal));
  process.exit(1);
}

const request = buildDraftQuotationSaveRequest(plan.value, null);

writeFileSync(outputPath, JSON.stringify(request, null, 2));
console.log('WROTE', outputPath);
