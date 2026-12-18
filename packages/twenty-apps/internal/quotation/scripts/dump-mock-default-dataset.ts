// Prints the built-in Mock catalog a connection without a durable row serves, so browser
// fixtures can seed a durable row equal to it plus synthetic items and delete it afterwards.
import {
  MOCK_CATALOG_ITEMS,
  MOCK_PARTIES,
  MOCK_PARTY_UAT_100,
} from 'src/domain/accounting/adapters/mock/mock-dataset';

const profile = process.argv[2] ?? 'SIMPLE';

process.stdout.write(
  JSON.stringify({
    items: MOCK_CATALOG_ITEMS,
    parties: profile === 'PARTY_UAT' ? MOCK_PARTY_UAT_100 : MOCK_PARTIES,
    nextDocumentNumber: 500,
  }),
);
