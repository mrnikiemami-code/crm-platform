import { msg } from '@lingui/core/macro';
import { RECORD_OWNERSHIP_ROLE_FIELD_NAME } from 'twenty-shared/utils';

import { DEFAULT_NAME_FIELD_LABEL } from 'src/engine/metadata-modules/object-metadata/constants/default-name-field-label.constant';
import { PARTIAL_SYSTEM_FLAT_FIELD_METADATAS } from 'src/engine/metadata-modules/object-metadata/constants/partial-system-flat-field-metadatas.constant';
import { STANDARD_RELATION_FIELD_PROPERTIES_BY_RELATION_OBJECT } from 'src/engine/metadata-modules/object-metadata/constants/standard-relation-field-properties.constant';
import { i18nLabel } from 'src/engine/workspace-manager/twenty-standard-application/utils/i18n-label.util';

export const RESPONSIBLE_ROLE_FIELD_LABEL = i18nLabel(
  msg({ message: `Responsible role`, context: 'fieldMetadata.label' }),
);

export const RESPONSIBLE_MEMBER_FIELD_LABEL = i18nLabel(
  msg({ message: `Responsible member`, context: 'fieldMetadata.label' }),
);

type CustomObjectDefaultFieldProperties = {
  label: string;
  description?: string;
};

// Labels and descriptions every custom object is created with, stored in the
// source locale and keyed by field name.
export const CUSTOM_OBJECT_DEFAULT_FIELD_PROPERTIES: ReadonlyMap<
  string,
  CustomObjectDefaultFieldProperties
> = new Map<string, CustomObjectDefaultFieldProperties>([
  [
    'name',
    { label: DEFAULT_NAME_FIELD_LABEL, description: DEFAULT_NAME_FIELD_LABEL },
  ],
  [
    'timelineActivities',
    {
      label: i18nLabel(
        STANDARD_RELATION_FIELD_PROPERTIES_BY_RELATION_OBJECT.timelineActivity
          .label,
      ),
    },
  ],
  [
    'attachments',
    {
      label: i18nLabel(
        STANDARD_RELATION_FIELD_PROPERTIES_BY_RELATION_OBJECT.attachment.label,
      ),
    },
  ],
  [
    'noteTargets',
    {
      label: i18nLabel(
        STANDARD_RELATION_FIELD_PROPERTIES_BY_RELATION_OBJECT.noteTarget.label,
      ),
    },
  ],
  [
    'taskTargets',
    {
      label: i18nLabel(
        STANDARD_RELATION_FIELD_PROPERTIES_BY_RELATION_OBJECT.taskTarget.label,
      ),
    },
  ],
  [RECORD_OWNERSHIP_ROLE_FIELD_NAME, { label: RESPONSIBLE_ROLE_FIELD_LABEL }],
  ['responsibleMember', { label: RESPONSIBLE_MEMBER_FIELD_LABEL }],
  ...Object.values(PARTIAL_SYSTEM_FLAT_FIELD_METADATAS).map(
    ({ name, label, description }) =>
      [name, { label, description }] as [
        string,
        CustomObjectDefaultFieldProperties,
      ],
  ),
]);
