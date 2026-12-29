import { createAtomState } from '@/ui/utilities/state/jotai/utils/createAtomState';

export const allowExternalCompanyIconsState = createAtomState<boolean>({
  key: 'allowExternalCompanyIcons',
  defaultValue: false,
});
