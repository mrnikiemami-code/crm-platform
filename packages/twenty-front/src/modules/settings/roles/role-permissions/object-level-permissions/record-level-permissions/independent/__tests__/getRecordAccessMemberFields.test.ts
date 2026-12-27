import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';

import { getRecordAccessMemberFields } from '../getRecordAccessMemberFields';

it('shows only active readable member fields and preserves their order', () => {
  const field = (id: string, isActive: boolean) =>
    ({ id, isActive }) as FieldMetadataItem;
  const hidden = field('private', true);
  const inactive = field('inactive', false);
  const owner = field('owner', true);
  const name = field('name', true);
  const member = {
    fields: [hidden, owner, inactive, name],
    readableFields: [owner, inactive, name],
  };

  expect(getRecordAccessMemberFields(member)).toEqual([owner, name]);
  expect(member.readableFields).toEqual([owner, inactive, name]);
  expect(getRecordAccessMemberFields({ readableFields: [] })).toEqual([]);
});
