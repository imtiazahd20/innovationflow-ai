# Changelog

The in-app Roadmap tab shows the same entries (from `src/lib/roadmap.ts`).

## 2026-12-14 — Full AI Challenge Generator (Phase 4)

- Migration `20261214000000_challenge_kit.sql` (rollback in `supabase/rollback/`): optional
  `eligibility`, `team_structure`, `submission_requirements` (shown publicly via
  `get_public_challenge()`), `success_metrics`, `announcement_launch`, `announcement_reminder`,
  `announcement_results` (organiser only). Test `supabase/tests/kit_check.sql` (7 checks).
- New Kit tab (`/dashboard/challenges/[id]/kit`, `src/lib/kit/schema.ts`): AI drafts the whole kit
  and three title ideas, or regenerates one section; "Use this title" renames the challenge;
  announcements have a Copy button that fills in the public link. AI output is trimmed and
  length-checked in code and saved only when the organiser presses Save.
- Plan editor: "Regenerate with AI" for the brief, criteria and timeline separately; criteria are
  written as a rubric; the event format is sent to the AI.
- Earlier the same week: sign-in page redesign; browser tab icon (`src/app/icon.svg`,
  `favicon.ico`, `apple-icon.png`).

## 2026-12-05 — Event formats (Phase 4)

- Migration `20261205000000_event_formats.sql` (rollback in `supabase/rollback/`): optional
  `challenges.audience` (internal, external, university, developer), `delivery` (in_person,
  virtual, hybrid), `venue` (≤200 characters) and `online_link` (https only, ≤500). Two choices
  instead of one list of six, by the owner's decision. `get_public_challenge()` returns them.
- Challenge form: a Format section. Picking an audience fills an empty "Target participants"
  with a suggestion and shows a tip; venue and link appear only for the locations that use them
  (`src/lib/challenges/format.ts`). Format shown on the challenge page and public page; older
  challenges show "Set the format".
- Test `supabase/tests/formats_check.sql` (8 checks). No existing data changed.

## 2026-12-02 — Innovation programmes (Phase 4)

- Migration `20261202000000_innovation_programs.sql` (rollback in `supabase/rollback/`): table
  `innovation_programs` (name, description, start and end dates) managed by a workspace's admins
  and organisers; optional `challenges.program_id` (deleting a programme keeps its challenges; a
  challenge can only join a programme of its own workspace and leaves it if moved).
- `get_public_program()` answers only while the programme has a public challenge and lists only
  those; `get_public_challenge()` now includes the programme. Activity log: programme created,
  edited, deleted, challenge added or removed.
- App: `/dashboard/programs` (list and create), `/dashboard/programs/[id]` (challenges, public
  link, details, delete), public `/p/[id]`; "Programmes" in the menu; programme shown on the
  dashboard cards, the challenge page and the public challenge page.
- Test `supabase/tests/programs_check.sql` (17 checks). No existing data changed.

## 2026-12-01 — Challenge statuses (Phase 4)

- Migration `20261201000000_challenge_statuses.sql` (rollback in `supabase/rollback/`): statuses
  `draft`, `published`, `active`, `completed`, `archived`, with helpers `challenge_is_public()` and
  `challenge_accepts_ideas()`. Published = public page, ideas not open yet (`submit_idea` answers
  `not_open`); Active = ideas open until the deadline; Completed = public page, ideas closed,
  discussion and judging continue; Archived = hidden like a draft.
- Every previously published challenge became `active`, so it behaves exactly as before (owner's
  decision). That relabelling is not written to the activity log.
- `get_public_challenge` now returns the status; the activity log words each move ("Opened … for
  ideas", "Marked … as completed", "Archived …").
- App: Status panel on the challenge page (`publish-panel.tsx`, `setStatus` action), status badges,
  public page states, an Archived section and "Live / open for ideas" numbers on the dashboard.
- Test `supabase/tests/statuses_check.sql` (16 checks); `progress_check.sql` now opens its
  challenge with `active`.

## 2026-11-30 — Judging progress and database change tracking (Phase 3 complete)

- Migration `20261130000000_judging_progress.sql`: read-only function `judging_progress()` for
  admins and organisers. A review = one invited judge scoring one idea on every criterion;
  expected = ideas × invited judges. Test `supabase/tests/progress_check.sql` (7 checks).
- Dashboard: "Judging" in the overview (percent, reviews finished of expected) and progress on
  each challenge card.
- Database changes are recorded in the Supabase CLI's history table
  (`supabase_migrations.schema_migrations`); all 10 migrations recorded on the live project.
  New: `supabase/config.toml`, `npm run db:history`, `docs/DATABASE_CHANGES.md`, and a test that
  checks migration names and rollback scripts.
- Google sign-in moved from Phase 3 to Phase 9 at the owner's request.

## 2026-11-28 — Activity log and notifications (Phase 3)

- Migration `20261128000000_activity_notifications.sql` (rollback in `supabase/rollback/`): tables
  `activity_logs` and `notifications`, written only by database triggers on challenges, ideas,
  members and invitations. Admins and organisers read the activity; each person reads and marks
  their own notifications.
- Header bell with unread count; `/dashboard/notifications` (open marks read, mark all read, clear
  read); "Recent activity" on the workspace page. Stored links are only followed inside the app.
- Test `supabase/tests/activity_check.sql` (23 checks).
- Decision: attachments stay public-by-link (owner's choice); removed from the roadmap.

## 2026-11-28 — App navigation and dashboard overview (Phase 3)

- New layout `src/app/dashboard/layout.tsx` adds the module menu (`src/components/app-nav.tsx`,
  items in `src/lib/nav.ts`) to every dashboard page. "Soon" items link to their roadmap phase; a test
  checks every live item points to a real page.
- `/dashboard/workspace` opens your workspace's members and roles.
- Dashboard overview: challenges, published vs drafts, ideas received, next deadline
  (`src/lib/dashboard/overview.ts`, tested). Each challenge card shows its idea count.

## 2026-11-27 — Workspaces and roles (Phase 3, first part)

- New database tables: `organizations`, `organization_members`, `organization_invites`
  (migration `20261127000000_organizations.sql`, rollback in `supabase/rollback/`).
- Every existing challenge owner got their own workspace as admin; all 6 live challenges moved in
  with no data changes (counts checked before and after).
- Security rules now grant challenge access to a workspace's admins and organisers.
- New page `/dashboard/organizations/[id]`: rename, members and roles, invite by email, cancel
  invitations, remove roles (the last admin can't be removed).
- New challenge form lets you pick the workspace when you manage more than one.
- Tests: `supabase/tests/org_check.sql` (35 checks) and the original `rls_check.sql` both pass on
  the live database; a local Postgres run also covers the backfill and the rollback.

## 2026-11-27 — Roadmap, AI drafting and a security update

- Added the **Roadmap** tab (`/roadmap`) and the prototype audit (`docs/`).
- **Draft with AI** writes a challenge's brief, judging criteria and timeline using Google Gemini's
  free tier. The answer is validated in code (weights total 100, dates within range) and a person
  reviews it before saving.
- Upgraded Next.js 16.4.3 → 16.4.6 to fix known security advisories.

## 2026-11-02 — Judging and discussion

- Judges score ideas on six weighted categories; totals and ranks are visible to everyone involved.
- Discussion threads with attachments for submitters, judges and the owner, refreshing every few seconds.
- Tab bar across a challenge's pages; ideas shown as cards with a pop-up.

## 2026-10-30 — Innovation Sprint Planner

- Sign in, create challenges, plan the brief, criteria and timeline, and publish a shareable link.
- Anyone with the link can submit an idea, no account needed.
