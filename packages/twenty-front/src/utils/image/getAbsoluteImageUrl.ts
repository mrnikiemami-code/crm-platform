import { DEFAULT_WORKSPACE_LOGO } from '@/ui/navigation/navigation-drawer/constants/DefaultWorkspaceLogo';
import { isNonEmptyString } from '@sniptt/guards';
import { getImageAbsoluteURI } from 'twenty-shared/utils';

import { REACT_APP_SERVER_BASE_URL } from '~/config';

export const getAbsoluteImageUrl = (
  imageUrl?: string | null,
): string | undefined =>
  isNonEmptyString(imageUrl)
    ? getImageAbsoluteURI({ imageUrl, baseUrl: REACT_APP_SERVER_BASE_URL })
    : undefined;

// The default artwork is a bundled frontend asset, not a user-uploaded file.
// Keep uploaded/signed logo resolution intact and use the public asset only
// when the workspace has no logo.
export const getWorkspaceLogoUrl = (imageUrl?: string | null): string =>
  getAbsoluteImageUrl(imageUrl) ??
  new URL(DEFAULT_WORKSPACE_LOGO, window.location.origin).href;
