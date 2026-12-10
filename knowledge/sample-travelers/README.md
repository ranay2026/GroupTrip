# Sample travelers (for trip panel sessions in Claude Code)

> **The repo is public.** These files hold **invented or non-identifying** details only. Real budgets and personal details belong in the app (Supabase, behind row-level security), never here.

## What these files are
In the app, each traveler's profile is their saved answers in Supabase, and their budget ceiling sits in an owner-only private table. When you talk to the **trip panel** (the `trip-*` agents) in a Claude Code session, there's no database, so a traveler is a file in this folder instead:

| File | Traveler | Handle | Advocate |
|---|---|---|---|
| `traveler-a.md` | Traveler A | T1 | "Remy, Traveler A's advocate" |
| `traveler-b.md` | Traveler B | T2 | "Remy, Traveler B's advocate" |

Add more travelers by copying a file (`traveler-c.md`, ...), up to 10. Keep the warning at the top.

## How the panel uses them
- You name the files in your prompt, for example *"Run a charter round for traveler-a and traveler-b."*
- **Maya** (`trip-facilitator`) gives each traveler a handle and calls one **Remy** (`trip-advocate`) per file.
- Each file has two sections:
  - **Group-visible profile:** any panel agent may read it (name, home airport, band, dealbreakers, must-dos, energy, food, lodging, charter answers).
  - **Private (Remy only):** the budget ceiling. Only that traveler's own Remy reads it. He turns it into fits / doesn't-fit facts for anything the group sees, and uses the exact number only in a private chat with that traveler.
- Every other agent (Maya, Nell, Penny, Otto, Skye, Quinn) skips the Private section.

## Limits of this setup
- In Claude Code the privacy split is **by instruction only**: a file is readable by any agent with the Read tool. In the app it's enforced by row-level security and server code (N8). Treat these files as practice with invented numbers.
- A "private chat" in Claude Code means you ask Remy directly (for example `@agent-trip-advocate`) as that traveler. Whoever runs the session sees the reply.

## Before you commit
Run the secret scan (`scripts/secret-scan.sh`) and reread the files: invented details only.
