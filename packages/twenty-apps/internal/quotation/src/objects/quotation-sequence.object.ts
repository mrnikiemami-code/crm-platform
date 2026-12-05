import { defineObject, FieldType } from 'twenty-sdk/define';

import {
  QUOTATION_SEQUENCE_FIELDS,
  QUOTATION_SEQUENCE_OBJECT_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

// The allocator state for quotation numbers, one record per (document type, fiscal
// year) inside a workspace.
//
// WHY A RECORD AND NOT A COUNTER ON THE QUOTATION: allocation needs a single row whose
// uniqueness is enforced by the database, so two concurrent issuers cannot both win.
// `scopeKey` is that row's unique key; the allocator reads `lastIssued`, then writes
// the next value only if the row still holds the value it read.
//
// Never creatable or editable from the UI: a person editing a counter is a way to
// produce a duplicate number.
export default defineObject({
  universalIdentifier: QUOTATION_SEQUENCE_OBJECT_UNIVERSAL_IDENTIFIER,
  nameSingular: 'quotationSequence',
  namePlural: 'quotationSequences',
  labelSingular: 'شماره‌گذاری پیش‌فاکتور',
  labelPlural: 'شماره‌گذاری پیش‌فاکتورها',
  description:
    'وضعیت تخصیص‌دهندهٔ شماره پیش‌فاکتور. یک رکورد برای هر نوع سند و سال مالی.',
  icon: 'IconListNumbers',
  isUICreatable: false,
  isUIEditable: false,
  labelIdentifierFieldMetadataUniversalIdentifier: QUOTATION_SEQUENCE_FIELDS.scopeKey,
  fields: [
    {
      universalIdentifier: QUOTATION_SEQUENCE_FIELDS.name,
      type: FieldType.TEXT,
      name: 'name',
      label: 'نام',
      description: 'برچسب خوانا، مثلاً QUOTATION 1403.',
      icon: 'IconAbc',
      isNullable: false,
      defaultValue: "''",
    },
    {
      universalIdentifier: QUOTATION_SEQUENCE_FIELDS.scopeKey,
      type: FieldType.TEXT,
      name: 'scopeKey',
      label: 'کلید محدوده',
      description:
        'نوع سند و سال مالی، مثلاً QUOTATION:1403. یکتا: ردیفی که تخصیص‌دهنده روی آن رقابت می‌کند.',
      icon: 'IconKey',
      isNullable: false,
      // Allocator explicitly supplies the scope on every insert.
      defaultValue: null,
      isUnique: true,
    },
    {
      universalIdentifier: QUOTATION_SEQUENCE_FIELDS.lastIssued,
      type: FieldType.NUMBER,
      name: 'lastIssued',
      label: 'آخرین شماره صادرشده',
      description:
        'بالاترین شمارهٔ داده‌شده. تخصیص بعدی یک واحد بیشتر است و فقط اگر این مقدار عوض نشده باشد نوشته می‌شود.',
      icon: 'IconHash',
      isNullable: false,
      defaultValue: 0,
    },
    {
      universalIdentifier: QUOTATION_SEQUENCE_FIELDS.width,
      type: FieldType.NUMBER,
      name: 'width',
      label: 'عرض عدد',
      description:
        'تعداد ارقام با صفر پیشوند، مثلاً ۶ برای QT-1403-000123. سرریز عرض پذیرفته نمی‌شود.',
      icon: 'IconRuler',
      isNullable: false,
      defaultValue: 6,
    },
  ],
});
