# 💡 InnovationFlow AI

**An AI-powered platform for running innovation challenges and hackathons, from the first brief to the winning idea.**

### [▶ Try the live demo](https://innovationflow-ai.vercel.app) · [See the roadmap](https://innovationflow-ai.vercel.app/roadmap)

![InnovationFlow AI home page](docs/screenshots/home.jpg)

## What it does

Companies run innovation challenges to collect ideas from employees, customers or hackathon teams.
Planning one, judging the entries and following up usually happens across spreadsheets and emails.
InnovationFlow AI puts the whole flow in one place, with AI doing the heavy drafting.

| | |
|---|---|
| **🤖 AI Challenge Generator** | Google Gemini drafts the brief, judging rubric, timeline, eligibility, team rules, submission requirements, success metrics and ready-to-send announcements. Regenerate any section on its own; nothing is saved until you approve it. |
| **🔄 Challenge lifecycle** | Draft → announced → open for ideas → judging → completed → archived, with public challenge pages and idea submission. |
| **⚖️ Judging & ranking** | Invite judges by email, score ideas against weighted criteria, see a combined ranking and discuss entries. |
| **🗂️ Programmes & formats** | Group challenges into programmes; set the audience (internal, external, university, developer) and format (in person, virtual or hybrid). |
| **🔔 Team features** | Workspaces, members and roles, notifications and an activity log. |

<table>
<tr>
<td><img src="docs/screenshots/ai-kit.jpg" alt="AI challenge kit generator"></td>
<td><img src="docs/screenshots/judging.jpg" alt="Judging and ranking"></td>
</tr>
<tr>
<td align="center"><b>AI writes the challenge kit</b></td>
<td align="center"><b>Judges score, the app ranks</b></td>
</tr>
</table>

## How it was built

Built by [Imtiaz Ahmed](https://github.com/imtiazahd20), a B2B sales and go-to-market professional,
by **pair-programming with Claude (AI)**. I set the product direction, the roadmap and the priorities;
Claude and I wrote, reviewed and tested the code together, one small phase at a time.

What "built properly" means here:

- **Security first:** row-level security on every database table, so people only ever see their own workspace's data
- **Safe database changes:** 14 versioned migrations, rollback scripts and 8 SQL security test suites
- **Tested:** 200+ automated tests, type checks and linting before every release
- **AI with guardrails:** AI answers are checked in code (weights add up to 100, dates stay valid) and fall back to templates if unusable
- **Zero running cost:** Vercel, Supabase and Gemini free tiers only

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS · Supabase (auth + Postgres) · Google Gemini (free tier, server-side only) · Vitest · Vercel

---

## For developers

## Run it on your computer

```bash
npm install        # downloads the libraries listed in package.json (first time only)
npm run dev        # starts the app at http://localhost:3000
```

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app while you work. It refreshes when you save a file. |
| `npm test` | Run the automated tests once. |
| `npm run lint` | Check the code for common mistakes. |
| `npm run typecheck` | Check that data types line up. |
| `npm run build` | Build the production version, the final check before deploying. |

## Secrets

Keys and passwords go in a file called `.env.local`, which Git ignores. Copy `.env.example`
to `.env.local` and fill it in. Never paste keys into chat, code or commits.

## AI drafting (free, Google Gemini)

On a challenge's **Brief, criteria and timeline** page, **Draft with AI** asks Google Gemini to
write the brief, judging criteria and timeline. The draft fills the editor; nothing is saved
until you press **Save plan**.

- Set `GEMINI_API_KEY` in `.env.local` (and in Vercel → Settings → Environment Variables for the
  live site). Get a free key at https://aistudio.google.com/apikey. Without it the button is hidden
  and **Draft from template** still works.
- Free tier: Google limits requests per minute and per day, and may use what is sent to improve its
  products. Only the challenge's title, problem, objectives, participants and deadline are sent.
- The code checks the AI's answer: weights always add up to 100 and dates stay between today and
  the deadline. Anything unusable falls back to the template. See `src/lib/plan/ai-draft.ts`.

## Roadmap and documents

- **In the app:** the **Roadmap** tab (`/roadmap`) shows every phase, what is done, what is next and
  what is waiting on a paid service. Its content lives in `src/lib/roadmap.ts`: update an item's status
  in the same commit that ships it, and add a changelog entry.
- **In `docs/`:**
  - `FEATURE_STATUS.md`: prototype audit, feature inventory, security findings, what to preserve
  - `DEVELOPMENT_ROADMAP.md`: approach, phases, first tasks, decisions needing approval
  - `TECHNICAL_ARCHITECTURE.md`: how the app fits together, and proposed changes
  - `DATABASE_SCHEMA.md`: current tables and proposed additions
  - `CHANGELOG.md`: what changed and when

Rule for now: **free tools and free tiers only.** Anything that costs money stays on the roadmap as
"Deferred" until it is worth paying for.
