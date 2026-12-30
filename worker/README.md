# WordUp progress-sync Worker

This is a small [Cloudflare Worker](https://workers.cloudflare.com/) that lets
the WordUp web app save a user's progress to this same GitHub repo
(`sergeybaklanov/word-game`), on a dedicated, data-only branch called
`user-data`, without ever touching `main` (the branch GitHub Pages publishes
from) or `master` (the dev branch). That way frequent progress saves never
trigger a Pages rebuild and never clutter the project's real commit history.

This folder is self-contained. Nothing in the rest of the repo calls this
Worker yet - wiring the front-end up to it is a separate, later step.

You do **not** need to know JavaScript or use the command line to set this
up, though a CLI option is mentioned too. Everything below can be done by
clicking around on two websites: GitHub and Cloudflare.

---

## 1. One-time step: create the `user-data` branch

This Worker will refuse to run until an empty branch called `user-data`
exists in the repo (this is a safety feature - it will never write to `main`
or `master`, even by accident).

If you have `git` installed on your computer, run these commands from inside
your local clone of the repo (`d:\Study\Word game`):

```bash
git checkout --orphan user-data
git rm -rf .
git commit --allow-empty -m "init: empty user-data branch for progress sync"
git push origin user-data
```

Then switch back to whatever branch you were using before (e.g.
`git checkout master`).

You only need to do this once, ever. After this, the Worker will create and
update files like `data/users/<hash>.json` on the `user-data` branch by
itself, via the GitHub API - you won't need to touch git for that again.

(If you don't have `git`/a local clone, you can also create the branch from
the GitHub website: open the repo, use the branch dropdown, type `user-data`,
and create it from an existing branch - then delete every file from it in the
GitHub web UI so it starts empty. The orphan-branch approach above is cleaner
because it keeps the data branch's history completely separate from the
project's real history, but either works.)

---

## 2. Create a GitHub fine-grained Personal Access Token (PAT)

This token is what lets the Worker write to your repo on your behalf. Create
one scoped as narrowly as possible:

1. Go to GitHub -> click your profile picture (top right) -> **Settings**.
2. In the left sidebar, scroll down to **Developer settings**.
3. Click **Personal access tokens** -> **Fine-grained tokens**.
4. Click **Generate new token**.
5. Give it a name, e.g. `wordup-sync-worker`.
6. Under **Repository access**, choose **Only select repositories**, and pick
   `sergeybaklanov/word-game`.
7. Under **Permissions** -> **Repository permissions**, find **Contents** and
   set it to **Read and write**. Leave every other permission as "No access".
8. Click **Generate token**, and copy the token value immediately - GitHub
   only shows it once. Keep it secret; treat it like a password.

---

## 3. Create the Cloudflare Worker

### If you don't have a Cloudflare account yet

Go to [https://dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up)
and create a free account (no credit card required for Workers' free tier).

### Option A: Using the Cloudflare dashboard (no command line needed)

1. Log in to the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. In the left sidebar, go to **Workers & Pages**.
3. Click **Create** (or **Create application** -> **Create Worker**).
4. Give it a name, e.g. `wordup-sync`. Click **Deploy** to create it with the
   default "Hello World" code (you'll replace it next).
5. Click **Edit code** (or open the Worker and click the **Quick edit** /
   code editor button).
6. Delete all the placeholder code in the editor, and paste in the entire
   contents of this folder's `index.js` file.
7. Click **Save and deploy** (or **Deploy**).

### Option B: Using the `wrangler` CLI (if you have Node.js installed)

```bash
npm install -g wrangler
cd "worker"
wrangler login
wrangler deploy index.js --name wordup-sync
```

(This repo intentionally does not include a `wrangler.toml` or any npm
config, to keep the project dependency-free; `wrangler deploy index.js
--name <your-worker-name>` works directly against a single file without one.)

---

## 4. Set the environment variables / secrets

In the Cloudflare dashboard, open your Worker -> **Settings** -> **Variables
and Secrets** (older dashboards call this **Settings** -> **Variables**).
Add the following. Mark `GITHUB_TOKEN` as **Encrypt** (so it's a secret, not
a plain text variable) - the others can be plain text variables.

| Name                 | Example value                          | Secret? |
|----------------------|-----------------------------------------|---------|
| `GITHUB_TOKEN`        | `github_pat_xxxxxxxxxxxxxxxxxxxxxxxx`   | Yes     |
| `GITHUB_OWNER`        | `sergeybaklanov`                         | No      |
| `GITHUB_REPO`         | `word-game`                              | No      |
| `GITHUB_DATA_BRANCH`  | `user-data`                              | No      |
| `ALLOWED_ORIGIN`      | `https://sergeybaklanov.github.io`       | No      |

Important: `GITHUB_DATA_BRANCH` must be set to `user-data` (or whatever name
you used for the empty data branch you created in step 1) - **never** `main`
or `master`. The Worker deliberately refuses to run (returns an error
response) if this variable is missing, or if it's set to `main` or `master`,
so that a misconfiguration can never cause it to commit to the live branches.

`ALLOWED_ORIGIN` should be the exact origin (scheme + host, no trailing
slash) that the WordUp site is served from - e.g. your GitHub Pages URL. The
Worker uses this for CORS and rejects browser requests from any other
origin.

After adding these, save/deploy again if the dashboard asks you to.

---

## 5. Note your Worker's URL

Your Worker will be reachable at a URL like:

```
https://wordup-sync.<your-cloudflare-subdomain>.workers.dev
```

You'll find the exact URL on the Worker's overview page in the dashboard.
The endpoint this Worker exposes is `POST <that URL>/save`. Wiring the
WordUp front-end to call this URL is a separate follow-up task - nothing in
the rest of the repo calls it yet.

---

## What this Worker does and does not do

- It only ever reads/writes `data/users/<userId>.json` on the branch named
  by `GITHUB_DATA_BRANCH`. It never touches `main` or `master`.
- `userId` must be a 64-character lowercase hex SHA-256 digest (e.g. a hash
  of the user's email, computed by the client) - any other value is rejected
  with a 400 error before any GitHub API call is made.
- It validates `displayName` (1-60 characters, no slashes or control
  characters) and `data` (must be a plain JSON object, capped at 200KB of
  JSON) before writing anything.
- It never logs or echoes back the GitHub token, and never includes raw
  GitHub API error details in its HTTP responses (only generic error
  messages) - upstream error details are only written to Cloudflare's own
  Worker logs, viewable in the dashboard, for your own debugging.
- It does not implement rate limiting (no KV/Durable Objects); this is a
  known limitation that's acceptable for this small personal project, left
  for a future iteration if ever needed.
- It does not do email verification or any authentication beyond the CORS
  origin check and the `userId` format check - this is "soft" identification
  by design, not a bug.
