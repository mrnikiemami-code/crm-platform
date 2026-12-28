import 'server-only';

import { isDefined } from 'twenty-shared/utils';

import { getWebsiteShellConfig } from '@/platform/website-shell-config';

import { communityStatsStore } from './community-stats-store';
import { readFiniteNumber } from './read-finite-number';

export type CommunityStats = {
  discordMembers: number | null;
  githubStars: number | null;
};

const REVALIDATE_SECONDS = 900;

async function fetchGithubStars(repository: string): Promise<number | null> {
  const token = process.env.CRM_GITHUB_STATS_TOKEN;
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}`, {
      redirect: 'error',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CRM-Website',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!response.ok) {
      console.error(
        `community stats: GitHub -> ${response.status}`,
      );
      return null;
    }
    const body = (await response.json()) as { stargazers_count?: unknown };
    return readFiniteNumber(body.stargazers_count);
  } catch {
    return null;
  }
}

async function fetchDiscordMembers(invite: string): Promise<number | null> {
  try {
    const response = await fetch(`https://discord.com/api/v9/invites/${invite}?with_counts=true`, {
      redirect: 'error',
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (!response.ok) {
      console.error(
        `community stats: Discord -> ${response.status}`,
      );
      return null;
    }
    const body = (await response.json()) as {
      approximate_member_count?: unknown;
    };
    return readFiniteNumber(body.approximate_member_count);
  } catch {
    return null;
  }
}

export async function getCommunityStats(): Promise<CommunityStats> {
  const config = getWebsiteShellConfig();
  const repository = config.github ? new URL(config.github).pathname.slice(1) : undefined;
  const invite = config.discord ? new URL(config.discord).pathname.slice(1) : undefined;

  if (!repository && !invite) return { githubStars: null, discordMembers: null };

  // Cache only the exact configured target combination, never the old shared
  // vendor cache. GitHub paths are case insensitive; Discord invites are not.
  const key = `community-stats/v2/${encodeURIComponent(repository?.toLowerCase() ?? '')}/${encodeURIComponent(invite ?? '')}.json`;
  const [githubStars, discordMembers] = await Promise.all([
    repository ? fetchGithubStars(repository) : null,
    invite ? fetchDiscordMembers(invite) : null,
  ]);

  const hasMissingLiveValue =
    (repository !== undefined && !isDefined(githubStars)) ||
    (invite !== undefined && !isDefined(discordMembers));
  const cached = hasMissingLiveValue ? await communityStatsStore.read(key) : null;

  const resolved: CommunityStats = {
    githubStars: repository ? githubStars ?? cached?.githubStars ?? null : null,
    discordMembers: invite ? discordMembers ?? cached?.discordMembers ?? null : null,
  };

  if (isDefined(githubStars) || isDefined(discordMembers)) {
    await communityStatsStore.write(key, resolved);
  }

  return resolved;
}
