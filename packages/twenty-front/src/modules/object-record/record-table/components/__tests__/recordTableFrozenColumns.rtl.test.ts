import { readFileSync } from 'fs';
import { join } from 'path';

const SRC_DIR = join(__dirname, '../../../../..');

// The frozen columns are pinned to the inline-start edge, so every offset that
// parks them has to follow the document direction. Physical left/right offsets
// here pin them to the wrong edge under dir="rtl" and push the record name out
// of the viewport on mobile.
const FROZEN_COLUMN_SOURCES = [
  'modules/object-record/record-table/components/RecordTableStyleWrapper.tsx',
  'modules/object-record/record-table/record-table-row/components/RecordTableRowDragOverlayContent.tsx',
  'modules/object-record/record-table/record-table-row/components/RecordTableActionRow.tsx',
  'modules/object-record/record-table/record-table-cell/components/RecordTableDragAndDropPlaceholderCell.tsx',
  'modules/object-record/record-table/record-table-footer/components/RecordTableAggregateFooter.tsx',
  'modules/object-record/record-table/record-table-footer/components/RecordTableAggregateFooterCell.tsx',
  'modules/object-record/record-table/record-table-section/components/RecordTableRecordGroupSection.tsx',
];

const PHYSICAL_HORIZONTAL_OFFSET = /^\s*(left|right):/m;

describe('record table frozen columns', () => {
  it.each(FROZEN_COLUMN_SOURCES)(
    '%s pins the frozen columns with logical offsets',
    (relativePath) => {
      const source = readFileSync(join(SRC_DIR, relativePath), 'utf8');

      expect(source).not.toMatch(PHYSICAL_HORIZONTAL_OFFSET);
      expect(source).toMatch(/inset-inline-start:/);
    },
  );
});
