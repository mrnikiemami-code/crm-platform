export const QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER =
  'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';

export const QUOTATION_ISSUER_VARIABLE_DEFINITIONS = {
  QUOTATION_ISSUER_LEGAL_NAME: {
    universalIdentifier: '19ae41db-63fd-56f2-8826-4d651665a244',
    description:
      'Default legal name printed as quotation issuer when the draft omits it.',
  },
  QUOTATION_ISSUER_NATIONAL_ID: {
    universalIdentifier: 'f8b91f85-ba98-5641-835f-4d262b9b051b',
    description: 'Default national id for the quotation issuer snapshot.',
  },
  QUOTATION_ISSUER_ECONOMIC_CODE: {
    universalIdentifier: '440790f9-7a5a-5b91-af12-7736b7b244d4',
    description: 'Default economic code for the quotation issuer snapshot.',
  },
  QUOTATION_ISSUER_ADDRESS: {
    universalIdentifier: '7b1a7a62-3715-5945-b296-8c3e016fb26d',
    description: 'Default issuer address printed on quotations.',
  },
  QUOTATION_ISSUER_PHONE: {
    universalIdentifier: '343df0ff-c2c0-56ac-bafb-690000f04543',
    description: 'Default issuer phone printed on quotations.',
  },
} as const;

export const QUOTATION_ISSUER_VARIABLE_KEYS = [
  'QUOTATION_ISSUER_LEGAL_NAME',
  'QUOTATION_ISSUER_NATIONAL_ID',
  'QUOTATION_ISSUER_ECONOMIC_CODE',
  'QUOTATION_ISSUER_ADDRESS',
  'QUOTATION_ISSUER_PHONE',
] as const;

export type QuotationIssuerVariableKey =
  (typeof QUOTATION_ISSUER_VARIABLE_KEYS)[number];

export type QuotationIssuerProfile = {
  legalName: string | null;
  nationalId: string | null;
  economicCode: string | null;
  address: string | null;
  phone: string | null;
};

export const EMPTY_QUOTATION_ISSUER_PROFILE: QuotationIssuerProfile = {
  legalName: null,
  nationalId: null,
  economicCode: null,
  address: null,
  phone: null,
};

export type IssuerProfileParseOutcome =
  | { ok: true; value: QuotationIssuerProfile }
  | { ok: false; code: string; message: string };

const CONTROL_CHAR_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export const normalizeDigitsToAscii = (value: string): string =>
  value
    .replace(/[\u06F0-\u06F9]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x06f0),
    )
    .replace(/[\u0660-\u0669]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x0660),
    );

const trimToNull = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
};

// Projects strictly the 5 allowlisted issuer keys from a workspace public variable map.
export const extractAllowlistedIssuerProfile = (
  envVariables: Readonly<Record<string, string | undefined>>,
): QuotationIssuerProfile => ({
  legalName: trimToNull(envVariables.QUOTATION_ISSUER_LEGAL_NAME),
  nationalId: trimToNull(envVariables.QUOTATION_ISSUER_NATIONAL_ID),
  economicCode: trimToNull(envVariables.QUOTATION_ISSUER_ECONOMIC_CODE),
  address: trimToNull(envVariables.QUOTATION_ISSUER_ADDRESS),
  phone: trimToNull(envVariables.QUOTATION_ISSUER_PHONE),
});

export const issuerProfileToVariableValues = (
  profile: QuotationIssuerProfile,
): Record<QuotationIssuerVariableKey, string> => ({
  QUOTATION_ISSUER_LEGAL_NAME: profile.legalName ?? '',
  QUOTATION_ISSUER_NATIONAL_ID: profile.nationalId ?? '',
  QUOTATION_ISSUER_ECONOMIC_CODE: profile.economicCode ?? '',
  QUOTATION_ISSUER_ADDRESS: profile.address ?? '',
  QUOTATION_ISSUER_PHONE: profile.phone ?? '',
});

export const draftStoredIssuerProfile = (row: {
  issuerLegalName?: string | null;
  issuerNationalId?: string | null;
  issuerEconomicCode?: string | null;
  issuerAddress?: string | null;
  issuerPhone?: string | null;
}): QuotationIssuerProfile => ({
  legalName: trimToNull(row.issuerLegalName),
  nationalId: trimToNull(row.issuerNationalId),
  economicCode: trimToNull(row.issuerEconomicCode),
  address: trimToNull(row.issuerAddress),
  phone: trimToNull(row.issuerPhone),
});

export const issuerProfilesMatch = (
  left: QuotationIssuerProfile,
  right: QuotationIssuerProfile,
): boolean =>
  left.legalName === right.legalName &&
  left.nationalId === right.nationalId &&
  left.economicCode === right.economicCode &&
  left.address === right.address &&
  left.phone === right.phone;

export const isIssuerProfileEmpty = (
  profile: QuotationIssuerProfile,
): boolean =>
  profile.legalName === null &&
  profile.nationalId === null &&
  profile.economicCode === null &&
  profile.address === null &&
  profile.phone === null;

export const parseQuotationIssuerProfileInput = (
  raw: unknown,
): IssuerProfileParseOutcome => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      code: 'ISSUER_PROFILE_INVALID',
      message: 'اطلاعات مشخصات حقوقی صادرکننده معتبر نیست.',
    };
  }

  const record = raw as Record<string, unknown>;
  const rawFields: Array<[string, unknown]> = [
    ['legalName', record.legalName],
    ['nationalId', record.nationalId],
    ['economicCode', record.economicCode],
    ['address', record.address],
    ['phone', record.phone],
  ];

  for (const [, fieldValue] of rawFields) {
    if (
      fieldValue !== undefined &&
      fieldValue !== null &&
      typeof fieldValue !== 'string'
    ) {
      return {
        ok: false,
        code: 'ISSUER_PROFILE_INVALID',
        message: 'فرمت فیلدهای مشخصات صادرکننده معتبر نیست.',
      };
    }

    if (
      typeof fieldValue === 'string' &&
      CONTROL_CHAR_PATTERN.test(fieldValue)
    ) {
      return {
        ok: false,
        code: 'ISSUER_PROFILE_INVALID',
        message: 'متن مشخصات صادرکننده شامل نویسه غیرمجاز است.',
      };
    }
  }

  const legalName = trimToNull(record.legalName);
  const nationalIdRaw = trimToNull(record.nationalId);
  const economicCodeRaw = trimToNull(record.economicCode);
  const address = trimToNull(record.address);
  const phoneRaw = trimToNull(record.phone);

  if (legalName !== null && legalName.length > 200) {
    return {
      ok: false,
      code: 'ISSUER_LEGAL_NAME_INVALID',
      message: 'نام قانونی صادرکننده نباید بیش از ۲۰۰ نویسه باشد.',
    };
  }

  const nationalId =
    nationalIdRaw === null ? null : normalizeDigitsToAscii(nationalIdRaw);

  if (nationalId !== null && !/^\d{10,14}$/.test(nationalId)) {
    return {
      ok: false,
      code: 'ISSUER_NATIONAL_ID_INVALID',
      message: 'شناسه ملی صادرکننده باید ۱۰ تا ۱۴ رقم معتبر باشد.',
    };
  }

  const economicCode =
    economicCodeRaw === null ? null : normalizeDigitsToAscii(economicCodeRaw);

  if (economicCode !== null && !/^\d{8,16}$/.test(economicCode)) {
    return {
      ok: false,
      code: 'ISSUER_ECONOMIC_CODE_INVALID',
      message: 'کد اقتصادی صادرکننده باید ۸ تا ۱۶ رقم معتبر باشد.',
    };
  }

  const phone = phoneRaw === null ? null : normalizeDigitsToAscii(phoneRaw);

  if (
    phone !== null &&
    (!/^[0-9+\-() ]{3,32}$/.test(phone) || phone.replace(/\D/g, '').length < 3)
  ) {
    return {
      ok: false,
      code: 'ISSUER_PHONE_INVALID',
      message: 'شماره تلفن صادرکننده معتبر نیست.',
    };
  }

  if (address !== null && address.length > 500) {
    return {
      ok: false,
      code: 'ISSUER_ADDRESS_INVALID',
      message: 'نشانی صادرکننده نباید بیش از ۵۰۰ نویسه باشد.',
    };
  }

  if (
    legalName === null &&
    (nationalId !== null ||
      economicCode !== null ||
      address !== null ||
      phone !== null)
  ) {
    return {
      ok: false,
      code: 'ISSUER_LEGAL_NAME_REQUIRED',
      message:
        'برای ثبت شناسه ملی، کد اقتصادی، تلفن یا نشانی، نام قانونی صادرکننده الزامی است.',
    };
  }

  return {
    ok: true,
    value: {
      legalName,
      nationalId,
      economicCode,
      address,
      phone,
    },
  };
};
