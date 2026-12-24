import { FieldMetadataType, RelationType } from 'twenty-shared/types';

import { getFlatFieldMetadataMock } from 'src/engine/metadata-modules/flat-field-metadata/__mocks__/get-flat-field-metadata.mock';
import { getFlatObjectMetadataMock } from 'src/engine/metadata-modules/flat-object-metadata/__mocks__/get-flat-object-metadata.mock';
import { resolveRecordAccessRuntimeStep } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-runtime-step.util';

const buildMaps = <
  TMetadata extends { id: string; universalIdentifier: string },
>(
  entries: TMetadata[],
) => ({
  byUniversalIdentifier: Object.fromEntries(
    entries.map((entry) => [entry.universalIdentifier, entry]),
  ),
  universalIdentifierById: Object.fromEntries(
    entries.map(({ id, universalIdentifier }) => [id, universalIdentifier]),
  ),
  universalIdentifiersByApplicationId: {},
});

const buildFixture = () => {
  const noteTarget = getFlatObjectMetadataMock({
    universalIdentifier: 'note-target',
  });
  const person = getFlatObjectMetadataMock({ universalIdentifier: 'person' });
  const company = getFlatObjectMetadataMock({ universalIdentifier: 'company' });
  const morphPerson = getFlatFieldMetadataMock({
    universalIdentifier: 'morph-person',
    name: 'person',
    type: FieldMetadataType.MORPH_RELATION,
    objectMetadataId: noteTarget.id,
    relationTargetObjectMetadataId: person.id,
    morphId: 'note-target-morph',
    settings: {
      relationType: RelationType.MANY_TO_ONE,
      joinColumnName: 'personId',
    },
  });
  const morphCompany = getFlatFieldMetadataMock({
    universalIdentifier: 'morph-company',
    name: 'company',
    type: FieldMetadataType.MORPH_RELATION,
    objectMetadataId: noteTarget.id,
    relationTargetObjectMetadataId: company.id,
    morphId: morphPerson.morphId,
    settings: {
      relationType: RelationType.MANY_TO_ONE,
      joinColumnName: 'companyId',
    },
  });
  const personCompany = getFlatFieldMetadataMock({
    universalIdentifier: 'person-company',
    name: 'company',
    type: FieldMetadataType.RELATION,
    objectMetadataId: person.id,
    relationTargetObjectMetadataId: company.id,
    settings: {
      relationType: RelationType.MANY_TO_ONE,
      joinColumnName: 'companyId',
    },
  });
  const companyPeople = getFlatFieldMetadataMock({
    universalIdentifier: 'company-people',
    name: 'people',
    type: FieldMetadataType.RELATION,
    objectMetadataId: company.id,
    relationTargetObjectMetadataId: person.id,
    relationTargetFieldMetadataId: personCompany.id,
    settings: { relationType: RelationType.ONE_TO_MANY },
  });
  noteTarget.fieldIds = [morphPerson.id, morphCompany.id];
  person.fieldIds = [personCompany.id];
  company.fieldIds = [companyPeople.id];

  return {
    noteTarget,
    person,
    company,
    morphPerson,
    personCompany,
    companyPeople,
    flatObjectMetadataMaps: buildMaps([noteTarget, person, company]),
    flatFieldMetadataMaps: buildMaps([
      morphPerson,
      morphCompany,
      personCompany,
      companyPeople,
    ]),
  };
};

describe('resolveRecordAccessRuntimeStep', () => {
  it('resolves both branches of a valid MORPH step', () => {
    const fixture = buildFixture();

    expect(
      resolveRecordAccessRuntimeStep({
        ...fixture,
        flatObjectMetadata: fixture.noteTarget,
        fieldUniversalIdentifier: fixture.morphPerson.universalIdentifier,
      }),
    ).toEqual({
      kind: 'resolved',
      branches: [
        {
          kind: 'many-to-one',
          joinColumnName: 'personId',
          targetFlatObjectMetadata: fixture.person,
        },
        {
          kind: 'many-to-one',
          joinColumnName: 'companyId',
          targetFlatObjectMetadata: fixture.company,
        },
      ],
    });
  });

  it('rejects the entire MORPH step when one validated branch cannot map at runtime', () => {
    const fixture = buildFixture();
    const { [fixture.company.universalIdentifier]: company, ...otherObjects } =
      fixture.flatObjectMetadataMaps.byUniversalIdentifier;

    expect(
      resolveRecordAccessRuntimeStep({
        ...fixture,
        flatObjectMetadata: fixture.noteTarget,
        fieldUniversalIdentifier: fixture.morphPerson.universalIdentifier,
        flatObjectMetadataMaps: {
          ...fixture.flatObjectMetadataMaps,
          byUniversalIdentifier: { ...otherObjects, staleCompanyKey: company },
        },
      }),
    ).toEqual({ kind: 'broken', reason: 'runtime-branch-unmapped' });
  });

  it('resolves direct and reverse native relations using the owning join column', () => {
    const fixture = buildFixture();

    expect(
      resolveRecordAccessRuntimeStep({
        ...fixture,
        flatObjectMetadata: fixture.person,
        fieldUniversalIdentifier: fixture.personCompany.universalIdentifier,
      }),
    ).toEqual({
      kind: 'resolved',
      branches: [
        {
          kind: 'many-to-one',
          joinColumnName: 'companyId',
          targetFlatObjectMetadata: fixture.company,
        },
      ],
    });
    expect(
      resolveRecordAccessRuntimeStep({
        ...fixture,
        flatObjectMetadata: fixture.company,
        fieldUniversalIdentifier: fixture.companyPeople.universalIdentifier,
      }),
    ).toEqual({
      kind: 'resolved',
      branches: [
        {
          kind: 'one-to-many',
          childJoinColumnName: 'companyId',
          targetFlatObjectMetadata: fixture.person,
        },
      ],
    });
  });
});
