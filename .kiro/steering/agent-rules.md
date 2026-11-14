---
inclusion: always
---

# Agent Working Rules

How the agent works in this repo. These apply to every task.

## Editing files
- Edit files only with the built-in file tools (read, write, replace, append, move, delete).
- Never edit files through PowerShell scripts, one-liners, or redirection.

## Terminal use
- Run one simple command at a time. Do not chain commands with `;`, `&&`, pipes, or loops.
- Use the terminal only for `npm`, `npx`, `node`, `git`, and read-only checks (for example listing or reading status).
- Never leave a terminal open inside an app folder. Run app commands from the repo root with `--workspace` (for example `npm run test --workspace apps/hollowmere`), or pass `cwd` for a single call.

## Deleting
- Before deleting anything, say what will be deleted and why.
- Only delete after that statement. Prefer the built-in delete tool for single files.
