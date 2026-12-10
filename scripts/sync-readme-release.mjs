#!/usr/bin/env node
/**
 * Keeps the README's release block in step with what actually ships.
 *
 * The badge, the "What's New" heading and its copy used to be edited by hand,
 * so the README still announced v1.19.0 while the public changelog claimed 1.24. This script
 * writes that block from two sources that cannot go stale:
 *
 *   - the version in the root `package.json` (what `scripts/version-bump.mjs`
 *     bumps and `release-android.yml` tags), for the badge and heading;
 *   - the newest entries in `apps/webClient/src/presentation/data/changelog.ts`
 *     (the public changelog the landing and the in-app tour read), for the
 *     copy and the "From vX" line.
 *
 * The block lives between the two `<!-- whats-new:start/end -->` markers in
 * `README.md`; everything outside them is untouched.
 *
 * `release-android.yml` runs it right after the version bump, in the same
 * commit that writes `package.json` and `docs/changelog.md`, so a release
 * cannot ship with a README that announces a different version.
 *
 * Usage:
 *   node scripts/sync-readme-release.mjs           # rewrite README.md
 *   node scripts/sync-readme-release.mjs --check   # exit 1 when out of date
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readmePath = join(root, 'README.md');
const packagePath = join(root, 'package.json');
const changelogPath = join(
  root,
  'apps/webClient/src/presentation/data/changelog.ts',
);

const START = '<!-- whats-new:start -->';
const END = '<!-- whats-new:end -->';

const check = process.argv.includes('--check');

/** `1.20.3` from the root package.json: the version the release tag uses. */
function readPackageVersion() {
  const match = /"version"\s*:\s*"([^"]+)"/.exec(readFileSync(packagePath, 'utf8'));
  if (!match) throw new Error('sync-readme: package.json has no version field');
  return match[1];
}

const unescape = (value) =>
  value.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');

/**
 * Newest-first entries of the public changelog: `version`, English `title` and
 * English `description`. Both appear in the same order in every entry, so the
 * first two `en:` strings of a block are the title and the description.
 */
function readChangelogEntries() {
  // Checkouts on Windows carry CRLF; the block split below assumes LF.
  const source = readFileSync(changelogPath, 'utf8').replace(/\r\n/g, '\n');
  const body = source.slice(source.indexOf('export const changelog'));
  const blocks = body.split(/\n {2}\{\n/).slice(1);

  const entries = [];
  for (const block of blocks) {
    const version = /version:\s*"([^"]+)"/.exec(block);
    if (!version) continue;

    const english = [...block.matchAll(/\ben:\s*"((?:[^"\\]|\\.)*)"/g)].map(
      (match) => unescape(match[1]),
    );
    if (english.length < 2) continue;

    entries.push({
      version: version[1],
      title: english[0],
      description: english[1],
    });
  }

  if (!entries.length) {
    throw new Error(`sync-readme: no entries found in ${changelogPath}`);
  }
  return entries;
}

function buildBlock(version, entries) {
  const [headline, ...previous] = entries;
  const fromLine = previous
    .slice(0, 3)
    .map((entry) => `From v${entry.version}: ${entry.title}.`)
    .join(' ');

  return [
    `## ✨ What's New in v${version}`,
    '',
    `**${headline.title}** — ${headline.description}`,
    '',
    fromLine,
    '',
  ].join('\n');
}

const version = readPackageVersion();
const entries = readChangelogEntries();

// The badge follows the release; the copy follows the public changelog. When
// the two disagree, a release is shipping without its user-facing entry, so
// this stops instead of writing a heading that describes nothing.
const releasedMinor = version.split('.').slice(0, 2).join('.');
if (entries[0].version !== releasedMinor) {
  throw new Error(
    `sync-readme: package.json is ${version} but the newest changelog entry is ${entries[0].version}. ` +
      'Add the public changelog entry for this release first (apps/webClient/src/presentation/data/changelog.ts).',
  );
}

const block = buildBlock(version, entries);

const readmeRaw = readFileSync(readmePath, 'utf8');
// Work in LF and put the file's own line endings back when writing, so a
// CRLF checkout does not turn into a whole-file diff.
const crlf = readmeRaw.includes('\r\n');
const readme = crlf ? readmeRaw.replace(/\r\n/g, '\n') : readmeRaw;
const start = readme.indexOf(START);
const end = readme.indexOf(END);

if (start === -1 || end === -1 || end < start) {
  throw new Error(
    `sync-readme: README.md needs "${START}" and "${END}" around the release block`,
  );
}

const withBlock = `${readme.slice(0, start + START.length)}\n${block}${
  readme.slice(end)
}`;
// The shields badge sits outside the markers, next to the status and license
// badges, so it is rewritten in place.
const next = withBlock.replace(/version-v[0-9][0-9.]*-blue/, `version-v${version}-blue`);

if (next === readme) {
  console.log(`sync-readme: README is at v${version} — nothing to do.`);
  process.exit(0);
}

if (check) {
  console.error(
    `sync-readme: README's release block does not match v${version} / changelog.ts.\n` +
      'Run `node scripts/sync-readme-release.mjs` to rewrite it.',
  );
  process.exit(1);
}

writeFileSync(readmePath, crlf ? next.replace(/\n/g, '\r\n') : next);
console.log(`sync-readme: README's release block now announces v${version}.`);
