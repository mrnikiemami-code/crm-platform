import { danger } from 'danger';

// Use only the current repository. Never submit contributor identities to
// an external stats or image service.
const runCongratulate = async () => {
  const { owner, repo, pull_number } = danger.github.thisPR;
  const userName = danger.github.pr.user.login;
  const { data } = await danger.github.api.rest.search.issuesAndPullRequests({
    q: `is:pr author:${userName} is:merged repo:${owner}/${repo}`,
    per_page: 1,
  });
  if (data.total_count < 2) return;
  await danger.github.api.rest.issues.createComment({
    owner,
    repo,
    issue_number: pull_number,
    body: `Thanks @${userName} for your contribution! You have ${data.total_count} merged pull requests here.`,
  });
};

if (danger.github && danger.github.pr.merged) {
  runCongratulate();
}
