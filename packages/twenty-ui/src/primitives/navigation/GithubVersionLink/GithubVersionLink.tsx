interface GithubVersionLinkProps {
  version: string;
}

// Keep the public component contract without an external navigation target.
export const GithubVersionLink = ({ version }: GithubVersionLinkProps) => (
  <span>{version}</span>
);
