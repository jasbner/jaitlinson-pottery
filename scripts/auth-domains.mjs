// Firebase Auth only lets Google sign-in run on "authorized domains". This keeps that list in
// the repo: it adds every domain below that's missing (it never removes any).
//
//   npm run auth:domains                    # add the domains below
//   npm run auth:domains -- my-branch       # also allow that branch's Cloudflare preview
//
// Uses your gcloud login (~/google-cloud-sdk/bin/gcloud or gcloud on PATH).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PROJECT = 'jaitlinson-pottery';
const DOMAINS = [
  'localhost',
  `${PROJECT}.firebaseapp.com`,
  `${PROJECT}.web.app`,
  'jaitlinson.com',
  'www.jaitlinson.com',
  `${PROJECT}.pages.dev`,
  'vote.jaitlinson.com', // Bucket vote (vote/): Google sign-in for the organiser
  'jaitlinson-vote.pages.dev',
];

const branches = process.argv.slice(2);
for (const b of branches) {
  if (!/^[a-z0-9-]+$/.test(b)) throw new Error(`Not a preview subdomain: ${b} (use the branch name with / turned into -)`);
}
const wanted = [...DOMAINS, ...branches.map((b) => `${b}.${PROJECT}.pages.dev`)];

const gcloud = [join(homedir(), 'google-cloud-sdk/bin/gcloud')].find(existsSync) || 'gcloud';
const token = execFileSync(gcloud, ['auth', 'print-access-token'], { encoding: 'utf8' }).trim();
const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`;
const headers = { Authorization: `Bearer ${token}`, 'x-goog-user-project': PROJECT, 'Content-Type': 'application/json' };

const res = await fetch(url, { headers });
if (!res.ok) throw new Error(`Reading Auth config failed (${res.status}): ${await res.text()}\nIs Firebase Auth set up? Run: npx firebase deploy --only auth`);
const current = (await res.json()).authorizedDomains || [];
const missing = wanted.filter((d) => !current.includes(d));
if (!missing.length) {
  console.log('Authorized domains already include:', wanted.join(', '));
} else {
  const patch = await fetch(`${url}?updateMask=authorizedDomains`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ authorizedDomains: [...current, ...missing] }),
  });
  if (!patch.ok) throw new Error(`Updating failed (${patch.status}): ${await patch.text()}`);
  console.log('Added:', missing.join(', '));
  console.log('Now:', (await patch.json()).authorizedDomains.join(', '));
}
