# Agent Instructions (Codex, Antigravity, Cursor, Gemini, …)

Read these before doing any work in this repo:

1. **Coding rules:** [.instructions.md](.instructions.md) (and [AI_DEVELOPMENT_GUIDE.md](AI_DEVELOPMENT_GUIDE.md) for patterns).
2. **Project memory:** if `.ai-memory/` exists, read `.ai-memory/MEMORY.md` first. It is an index — one line per note. Open every note whose line touches your task before you start. These notes hold what the code does not: backend API mapping, test accounts, decisions the user already made, how to run and verify the app, and work in progress.

`.ai-memory/` is a local link to the shared memory that every assistant on this machine uses. It is git-ignored and holds login details: never commit it, copy it into the repo, or paste it into an outside service.

## Hard rules (also in the memory notes)

- **Reply to the user in Bangla (Bengali script).** Code, commit messages and file contents stay in English.
- **Account `pa2` is a real live patient.** Read-only: never book, cancel, pay for or edit anything with it.
- **Test on the dev server first.** Use live only when dev can't reproduce or the user says so, and switch `.env` back to dev afterwards.
- **Backend messages first.** Every error/success shows the server's message; use our own text only when the server sent none.
- **Don't change working inherited code** (API / encryption layer) without a concrete failing case.
- **Commit or push only when the user asks.**
- Before saying a change works: `yarn tsc -p _tsconfig.json --noEmit`, and check the screen on the emulator (dark and light phone theme for any colour/theme change).

## Keeping the memory up to date

When you learn something a later session would need (a decision, a backend quirk, where unfinished work stopped), write it to `.ai-memory/`:

- One fact per file, kebab-case name, with this frontmatter:
  ```markdown
  ---
  name: <same-as-file-name-without-.md>
  description: <one line, used to judge relevance>
  metadata:
    type: user | feedback | project | reference
  ---
  ```
- Add one line for it to `.ai-memory/MEMORY.md`: `- [Title](file.md) — short hook`.
- Update an existing note instead of making a duplicate. Don't delete another assistant's note unless it is proven wrong.
- Use absolute dates (2026-11-24), not "today" or "tomorrow".
- **Unfinished work:** if you stop mid-task, keep `.ai-memory/work-in-progress.md` current: what the task is, what is done, what is left, uncommitted files, and the next step. Clear it when the task is finished.
