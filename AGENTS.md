# DEKLW Queue — mandatory project rules

## Product

- School music queue, Thai-first, host plays a visible YouTube MV; guests search or submit links through the QR join page.
- The host is a viewport-fitted display: 60% player, 40% sidebar split equally between large QR and queue. No request form or page scrolling on the host; long lists scroll within the queue. Keep host moderation and the mobile join form accessible.
- Keep all core flows free on the existing Linux server. No paid AI, subscriptions, card requirements, automatic billing or paid fallbacks.
- Never claim content filtering guarantees safe lyrics or imagery. Use Data API for search, popular music and metadata when configured; retain keyless oEmbed + IFrame link submission when no key is set. oEmbed does not provide ratings or duration; enforce duration at the authenticated player and disclose delayed checks. An optional Data API key enables stronger prechecks.
- Recovery uses one private 6-digit code, never the public room ID. Only authenticated hosts may reveal it; keep encrypted storage and keyed lookup out of public snapshots/SSE. Preserve previous 12-digit codes and legacy recovery tokens and SESSION_SECRET across deployments.
- Anyone may create a room without a school code. Preserve per-room host secrets and recovery codes; public URLs never grant host rights.
- Host control pages automatically claim a free playback lease; join pages never claim. Release only the matching device on page exit, and never force takeover automatically.
- A room maxMinutes value of 0 means unlimited VOD duration; keep live/word/blacklist moderation. Search relevant YouTube duration bands and rank eligible results before blocked ones using the current room rules.
- Queue transitions must load and start the next video in the existing IFrame. Ignore stale media events, and bind player pause notifications to the current queue key.
- One playback device per room. Server controls FIFO order, permissions, counters, cooldowns and idempotency. Never trust guest-supplied video metadata. In keyless mode only the authenticated playback device holding the lease may report observed duration.
- Blacklist remaining allowance counts actual first playback, once per entry. Immediate ban stops playback. Ordinary songs may repeat after the room cooldown.
- Expire rooms after seven days of host inactivity. Guest actions never renew expiry. Delete all room data and cache via cascading cleanup. Never log room contents or secrets or put ephemeral tables into long-term backups.

## Stack and dependencies

- Next.js App Router, TypeScript, PostgreSQL, Tailwind CSS v4, shadcn/ui Base UI, free Magic UI.
- ALWAYS use the latest compatible stable versions when installing and before delivery. Do not pin numeric versions in package.json; dependency values must be `latest`.
- Commit package-lock.json for the verified dependency set. Production deploys use npm ci. Upgrades must run all checks before release. No runtime auto-updates.
- Tailwind must stay on latest v4. If latest moves to v5, stop the upgrade and resolve the explicit v4 requirement rather than silently changing the stack.
- UI controls MUST be shadcn/ui based on Base UI. Do not add Radix controls or build replacement buttons, inputs, dialogs, selects, alerts, badges, skeletons, etc.
- Consult current shadcn CLI docs before adding components. Install only used components. Inspect imported registry source and fix project-rule violations.
- Use existing shadcn variants and semantic tokens. Magic UI is decoration only, never a replacement for controls.
- Extract application components only when used repeatedly or required as an integration boundary (YouTube, QR, providers). Do not create speculative wrappers.

## Corporate identity / visual CI

- Black / white / mint. Approximate visible area allocation: 60% main surfaces, 30% supporting surfaces, 10% accent.
- All colors use semantic tokens; QR contrast and media are allowed fixed-color integration exceptions.
- Support Light / Dark / System, Thai typography, desktop, phone, touch, keyboard and reduced motion.
- FORBIDDEN: all `tracking-*`, arbitrary tracking classes and unusual CSS `letter-spacing`, including in imported component files.
- Use self-hosted Sarabun. Body >=16px; routine labels >=14px. Keep MV visible and unobscured. Never add fake audio-only/background playback or ad removal.

## Local validation / release

- Do not add automatic CI workflows unless the user requests them; Komodo builds directly from this repository.
- Run npm run check:rules, npm run typecheck, npm run lint, npm test and npm run build before delivery.
- Cover queue concurrency, idempotency, permissions, blacklist, recovery, expiry and unavailable external services at meaningful integration boundaries.
- Run optional PostgreSQL integration checks when TEST_DATABASE_URL is provided. Never run destructive checks on production data.
- Verify desktop/mobile browser flows when a browser is available. Report unverified browsers and YouTube/network limitations honestly.
- Komodo deployments use compose.yaml with db/web/tunnel and build from source directly; no CI or image registry is required. Keep env files out of images/Git, bootstrap a non-superuser app role, migrate before serving, and run expiry cleanup automatically. Do not publish web/DB ports when trusting Cloudflare headers.
- Do not push or deploy without user authorization. Keep tested local commits reviewable. Do not commit secrets, .env, node_modules, databases or generated build artifacts.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
