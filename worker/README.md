# Map of Reality admin Worker

The Worker is the authenticated write boundary for the Map of Reality ledger. It can create claims and append dated updates; it cannot edit or delete published history. Direct GitHub access remains the separate recovery path.

## Blog

The same Worker, session and secrets also publish the blog.

- Editor: `https://map-admin.mihirss.com/blog` (source: `blog/admin.html`).
- Storage: `data/blog.json` (index) and `data/blog/<slug>.json` (one file per post). Public pages: `blog.html` and `blog/post.html?p=<slug>`.
- Routes (all require the admin session): `GET/POST /api/blog/posts`, `GET/POST /api/blog/posts/<slug>`, `POST /api/blog/posts/<slug>/delete`.
- Each publish, edit or delete is a single commit through the Git Data API; the branch update refuses anything but a fast-forward, so a concurrent change returns a conflict instead of being overwritten.
- Post HTML is reduced to an allowlist of elements and attributes in the Worker (HTMLRewriter) and again in the public reader. Drafts autosave only in the editor's browser storage; nothing unpublished reaches the public repository.
- Images: the editor shrinks uploads in the browser (max 1600px, WebP; GIFs untouched) and sends them with the post. The Worker checks file signatures (PNG, JPEG, GIF, WebP; 5 MB each, 15 MB per publish) and commits them to `assets/blog/<slug>/` in the same commit. Deleting a post removes the images it uploaded.
- Image links: `POST /api/blog/image-from-link` fetches a public http(s) link (no IP literals or local hosts, 10 s, 5 MB). If the link is a page, it follows its `og:image`/`twitter:image`. The bytes go back to the editor and are published like an upload.
- Unlike the ledger, posts can be edited and deleted from the editor; git history keeps every earlier version.

### Shortform

Shortform is a tab of the blog: short entries, each readable in full on one page, with a permanent link per entry.

- Editor: `https://map-admin.mihirss.com/blog/shortform` (the blog editor in shortform mode, same login).
- Storage: `data/shortform.json`, `data/shortform/<slug>.json`, images in `assets/shortform/<slug>/`. Public page: `blog/shortform.html`, entries at `blog/shortform.html#<slug>`. A slug never changes when its entry is edited.
- Routes: the blog's, under `/api/shortform` instead of `/api/blog`.

## Deployment

- Worker: `map-of-reality-admin`
- Custom domain: `https://map-admin.mihirss.com`
- Admin sign-in: `https://map-admin.mihirss.com/admin`
- Fixed repository: `mihirs-0/mihirs-0.github.io`
- Fixed file: `data/map-of-reality.json`
- **Production ledger branch: `main`.** The Map deployment was tested on `map-of-reality` before the approved merge. Future tests must use an isolated branch and an explicitly configured staging Worker.

The Worker serves the same admin HTML checked into `instruments/map-of-reality-admin.html`. Its API origin is `https://map-admin.mihirss.com`. The sign-in form is public; publishing and updating require authentication. The admin page is unlisted and excluded from indexing, which is not an access control.

GitHub Pages serves `main`, and the public Map page is live at `https://mihirss.com/instruments/map-of-reality.html`. The production Worker writes the same branch. Use branch previews for future changes before merge; do not publish temporary tests through the production Worker.

```sh
cd worker
npm ci
npm test
npm run check
npm run deploy
```

Wrangler and the Cloudflare runtime test tool are pinned in the lockfile. Secrets must be stored separately in Cloudflare; deployment preserves existing secrets. The custom domain requires `mihirss.com` to be an active zone in the selected Cloudflare account. The `workers.dev` hostname and version preview URLs are disabled.

## Secrets

Use Production **Secret** bindings in Cloudflare, never plain variables or source files:

- `ADMIN_USERNAME`: chosen admin login.
- `ADMIN_PASSWORD`: a unique password of at least 16 characters.
- `SESSION_SECRET`: at least 32 characters of cryptographically random material.
- `GITHUB_TOKEN`: a fine-grained personal access token owned by `mihirs-0`, selecting only `mihirs-0.github.io`, with **Contents: read and write**. Metadata read is automatic; no other repository or account permission is needed. Choose an expiration and replace it before expiry.

GitHub Contents permission applies to repository contents, not a single file or branch. The token therefore remains a higher-trust credential; the Worker narrows its use to the hard-coded repository/file. No generic GitHub proxy is exposed. Keep token values out of chat, screenshots, request logs, commits, and frontend JavaScript. Use direct secret entry in Cloudflare or the interactive `wrangler secret put NAME` command.

All four secrets, a valid branch binding, and the login rate limiter are required. Incomplete configuration fails closed. No real secret is used in the test suite.

## Security and history

- Signed, host-only `__Host-` session cookie: HttpOnly, Secure, SameSite=Strict, eight-hour expiry.
- Cryptographic signature verification and strict expiry parsing. Rotating a credential or the signing secret invalidates all sessions.
- Logout clears the browser cookie. Previously copied cookies remain valid until expiry or credential/signing-key rotation; sessions are stateless.
- Exact allowed origins: `https://mihirss.com` and `https://map-admin.mihirss.com`. Writes require an allowed Origin and JSON; CORS alone is not treated as authorization.
- Cloudflare login limiter: five attempts per IP per minute. Counters are approximate and local to a Cloudflare location; this is not a global distributed-attack lockout.
- Bounded request sizes, validated fields and confidence, no silent text truncation, safe UTF-8 encoding, sanitized upstream errors.
- GitHub writes include the previous file SHA. Conflicting publications return a conflict rather than overwrite a newer ledger. If a response is uncertain, check GitHub before retrying; publication is not automatically retried.
- Existing claims and update arrays remain intact. A malformed ledger fails closed and needs GitHub repair.
- No edit/delete routes. GET `/api/entries` returns `405` with `Allow: POST`; DELETE/PUT/PATCH rejection is exercised in the isolated runtime test suite.
- Worker logs/traces are disabled. Code does not log credentials, request bodies, or upstream response bodies.

## Validation for future changes

1. Use a separate staging Worker with `LEDGER_BRANCH=map-of-reality`; production remains on `main`.
2. Sign in privately in `/admin`; check invalid login returns 401.
3. Publish one clearly labeled temporary test claim; check the returned ID and GitHub ledger commit on `map-of-reality`.
4. Render that committed ledger with the exact branch public page at desktop and mobile widths; exercise filters and navigation.
5. Append an update; verify the original claim is unchanged and the dated update renders.
6. Confirm no delete or overwrite controls/API routes exist.
7. Remove only the temporary test claim through direct GitHub access, preserving any other entries. Confirm the ledger starts clean.
8. Review the final diff against `main`, show the result, and obtain merge approval. Do not merge automatically.

Local tests use Cloudflare's actual runtime with a simulated GitHub contents service. They cover valid/invalid login, cookies, malformed sessions, credential rotation, missing setup, origin checks, request validation/size limits, Unicode, append-only publication, history preservation, fixed branch/path, conflict responses, sanitized failures, throttling, and rejected destructive methods. Live GitHub publication and visual checks are separate evidence.

## Private research notebook

`https://map-admin.mihirss.com/notebook` is a private notebook behind the same login. Its page lives in `src/notebook.html`; its routes in `src/notebook.js`.

- **Storage:** everything is written to the private repository `mihirs-0/research-notebook` (branch `main`): `index.json` lists projects, and each project is one file, `projects/<slug>.json`, holding its whiteboard, pins and experiments. Nothing is written to the public site repository.
- **Token:** `NOTEBOOK_GITHUB_TOKEN`, a separate fine-grained token selecting only `research-notebook`, with **Contents: read and write**. The site token cannot reach the notebook and the notebook token cannot reach the site. Without it, notebook routes answer 503 and touch nothing.
- **Routes** (session required; only the `map-admin.mihirss.com` origin, not the public site): `GET/POST /api/notebook/projects`, `GET/POST /api/notebook/projects/<slug>`, `POST /api/notebook/projects/<slug>/delete`.
- **Saving:** the page autosaves the whole project with its revision number. A save made from an older revision is refused (409, `stale`), so two open tabs cannot overwrite each other.
- **Preregistration:** when an experiment moves out of draft, the Worker stamps `registered_at` and a SHA-256 `registered_hash` of the title and plan. After that the title and plan cannot change, the experiment cannot be deleted, and its status only moves forward (preregistered → running → concluded). Results, deviations and the verdict stay writable. Projects holding preregistered experiments can be archived, not deleted. The git history of the private repository is the independent timestamp.

### Personal blog

`https://map-admin.mihirss.com/notebook/blog` is a private blog behind the same login, linked from the notebook home. It is the public blog editor (`blog/admin.html`) opened in personal mode, with a reading view.

- **Storage:** the private repository `research-notebook`: `journal/index.json`, `journal/posts/<slug>.json`, images in `journal/images/<slug>/`. Same `NOTEBOOK_GITHUB_TOKEN`; nothing reaches the public site repository.
- **Routes** (session required; only the `map-admin.mihirss.com` origin): `GET/POST /api/notebook/blog/posts`, `GET/POST /api/notebook/blog/posts/<slug>`, `POST /api/notebook/blog/posts/<slug>/delete`, `POST /api/notebook/blog/image-from-link`.
- **Images** are served by `GET /api/notebook/blog/images/<slug>/<file>` to a signed-in session only (`cache-control: private`).
