import { readFile, writeFile } from 'node:fs/promises';

const login = process.env.GITHUB_REPOSITORY_OWNER ?? 'Abdullah-SE-bit';
const portfolioRepo = 'Abdullah-SE-bit/Abdullah-SE-bit.github.io';
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error('GITHUB_TOKEN is required to refresh GitHub activity.');

const query = `
  query ProfileActivity($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { contributionCount contributionLevel date weekday }
          }
        }
      }
    }
  }
`;

const search = new URLSearchParams({
  q: `author:${login} is:public`,
  sort: 'committer-date',
  order: 'desc',
  per_page: '5',
});

async function github(path, options = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const detail = error.message ?? response.statusText;
    throw new Error(`GitHub ${path} returned HTTP ${response.status}: ${detail}`);
  }
  return response.json();
}

const [graph, commits, portfolioCommits] = await Promise.all([
  github('/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login } }),
  }),
  // The search qualifier and the visibility check below keep the commit list public.
  github(`/search/commits?${search}`),
  github(`/repos/${portfolioRepo}/commits?per_page=1`),
]);

const calendar = graph.data?.user?.contributionsCollection?.contributionCalendar;
if (graph.errors || !calendar?.weeks.length || !Number.isInteger(calendar.totalContributions)) {
  throw new Error('GitHub did not return a complete contribution calendar.');
}
if (commits.incomplete_results || !Number.isInteger(commits.total_count) || !Array.isArray(commits.items)) {
  throw new Error('GitHub did not return a complete public commit search.');
}
if (!Array.isArray(portfolioCommits) || !portfolioCommits.length) {
  throw new Error('GitHub did not return the latest portfolio commit.');
}

const colors = {
  NONE: '#303030',
  FIRST_QUARTILE: '#705F56',
  SECOND_QUARTILE: '#A0897D',
  THIRD_QUARTILE: '#CEB6A8',
  FOURTH_QUARTILE: '#FFEBE0',
};
const formatDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const formatCommitDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'Asia/Karachi' });
const formatMonth = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const formatNumber = new Intl.NumberFormat('en');

function renderCalendar({ weeks, totalContributions }, publicCommits) {
  const days = weeks.flatMap(week => week.contributionDays);
  const activeDays = days.filter(day => day.contributionCount > 0).length;
  const dateRange = formatDate.formatRange(new Date(days[0].date), new Date(days.at(-1).date));
  const metrics = [
    [totalContributions, 'Contributions · last year'],
    [activeDays, 'Active days · last year'],
    [publicCommits, 'Public commits · indexed'],
  ].map(([value, label], index) => {
    const x = 28 + index * 264;
    return `    <rect x="${x}" y="24" width="256" height="77" rx="8" fill="#242424"/>
    <text x="${x + 14}" y="60" font-size="29" font-weight="650">${formatNumber.format(value)}</text>
    <text x="${x + 14}" y="84" font-size="15">${label}</text>`;
  });

  const step = 14;
  const left = 49;
  const top = 149;
  const months = [];
  let previousMonth;
  let lastLabel = -3;
  const squares = weeks.flatMap(({ contributionDays }, week) => {
    const x = left + week * step;
    return contributionDays.map(({ contributionCount, contributionLevel, date, weekday }) => {
      const month = date.slice(0, 7);
      if (month !== previousMonth && week - lastLabel >= 3 && week < weeks.length - 1) {
        months.push(`    <text x="${x}" y="137">${formatMonth.format(new Date(date))}</text>`);
        lastLabel = week;
        previousMonth = month;
      }
      const y = top + weekday * step;
      const countLabel = contributionCount === 1 ? 'contribution' : 'contributions';
      return `      <rect x="${x}" y="${y}" width="11" height="11" rx="2" fill="${colors[contributionLevel]}"><title>${date} · ${contributionCount} ${countLabel}</title></rect>`;
    });
  });

  const legend = Object.values(colors).map((color, i) =>
    `    <rect x="${688 + i * step}" y="267" width="11" height="11" rx="2" fill="${color}"/>`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" id="still" width="840" height="298" viewBox="0 0 840 298" role="img" aria-labelledby="title description">
  <title id="title">GitHub activity for ${login}</title>
  <desc id="description">${formatNumber.format(totalContributions)} contributions on ${activeDays} active days from ${dateRange}. ${formatNumber.format(publicCommits)} all-time public commits indexed by GitHub.</desc>
  <defs>
    <clipPath id="calendar-window"><rect id="calendar-reveal" width="840" height="298"/></clipPath>
    <g id="calendar-cells">
${squares.join('\n')}
    </g>
  </defs>
  <style>
    :root:target #calendar-reveal { animation: none; }
    @media (prefers-reduced-motion: no-preference) {
      #calendar-reveal { animation: reveal-grid 4.8s cubic-bezier(.21,.67,.28,1) infinite; }
      @keyframes reveal-grid {
        0%, 100% { transform: scaleX(0); }
        30%, 90% { transform: scaleX(1); }
      }
    }
  </style>
  <rect x="0.5" y="0.5" width="839" height="297" rx="18" fill="#121212" stroke="#383838"/>
  <g fill="#E0E0E0" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="13">
${metrics.join('\n')}
${months.join('\n')}
    <text x="39" y="174" text-anchor="end">M</text>
    <text x="39" y="202" text-anchor="end">W</text>
    <text x="39" y="230" text-anchor="end">F</text>
    <use href="#calendar-cells" opacity=".55" aria-hidden="true"/>
    <use href="#calendar-cells" clip-path="url(#calendar-window)"/>
    <text x="49" y="278">${dateRange}</text>
    <text x="677" y="278" text-anchor="end">Less</text>
${legend.join('\n')}
    <text x="764" y="278">More</text>
  </g>
</svg>
`;
}

function markdownText(value) {
  return value.replace(/[&<>\[\]()*_`~\\!|:]/gu, character => `&#${character.charCodeAt(0)};`);
}

function commitEntry({ commit, sha }, repo) {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(repo) || !/^[a-f0-9]{40}$/u.test(sha)) {
    throw new Error('GitHub returned an invalid public commit.');
  }
  const firstLine = commit.message.split(/\r?\n/u, 1)[0].trim();
  const subject = Array.from(firstLine);
  const title = subject.length > 100 ? `${subject.slice(0, 99).join('')}…` : firstLine;
  const date = formatCommitDate.format(new Date(commit.committer.date));
  const shortSha = sha.slice(0, 7);
  // Keep references in the original subject from autolinking to this README's repository.
  return `[![View commit ${shortSha}](profile/buttons/commit.svg)](https://github.com/${repo}/commit/${sha}) \`${shortSha}\` <code>${markdownText(title || 'View commit')}</code> · ${date}`;
}

const recentCommits = commits.items.map(item => {
  if (item.repository.private !== false) throw new Error('The search returned a non-public commit.');
  return `- ${commitEntry(item, item.repository.full_name)} · ${markdownText(item.repository.full_name)}`;
});

const start = '<!-- recent-commits:start -->';
const end = '<!-- recent-commits:end -->';
const readmePath = new URL('../../README.md', import.meta.url);
const activityPath = new URL('../../profile/activity.svg', import.meta.url);
const readme = await readFile(readmePath, 'utf8');
const startAt = readme.indexOf(start);
const endAt = readme.indexOf(end);
if (startAt < 0 || endAt < startAt || readme.lastIndexOf(start) !== startAt || readme.lastIndexOf(end) !== endAt) {
  throw new Error('Expected exactly one recent-commits block in README.md.');
}

const newline = readme.includes('\r\n') ? '\r\n' : '\n';
const activity = renderCalendar(calendar, commits.total_count);
const commitBlock = [
  `**Latest portfolio update** · ${commitEntry(portfolioCommits[0], portfolioRepo)}`,
  '',
  ...recentCommits,
].join(newline);
const updatedReadme = readme.slice(0, startAt + start.length) + newline + commitBlock + newline + readme.slice(endAt);

await writeFile(activityPath, activity);
if (updatedReadme !== readme) await writeFile(readmePath, updatedReadme);
