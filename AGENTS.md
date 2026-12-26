# AGENTS.md

An index of the **prohibitions and minimum checks** shared by the AI coding agents that work in this repository (Claude Code, OpenAI Codex, and others). It covers only what an AI must not get wrong when **writing, fixing, or shipping code**.

- **Claude Code**: the root `CLAUDE.md` imports it with `@AGENTS.md`
- **OpenAI Codex**: reads the root `AGENTS.md` directly

## Overview

See `README.md` (tech stack, directory layout).

If `docs/PRODUCT.md` exists, read it before changing behavior or a screen. It says who the product is for, what it puts first, and what it does not do.

## Commands

| Purpose | Command | Notes |
| --- | --- | --- |
| Test | `node tests/cat.test.js` | Behavior of the cat. Runs on any OS |
| Build (includes type check) | `bash build.sh` | macOS 14 or later with the Xcode Command Line Tools |
| Launch check | `bash tests/smoke.sh` | macOS only. Run after the build. It moves and clicks the mouse by itself |
| Install and run | `bash build.sh --install` | Replaces the app in `/Applications` and opens it |

Where macOS is not available, run the test only, and check the build and launch with the `build` workflow in GitHub Actions.

## Verify before finishing

Before replying "done", run the tests, lint, and build from the table above, and write the results in the reply. After changing a screen, open it and check. If `docs/verify.md` exists, check the features your change touches with it, once, when the whole change is finished. If a check could not be run, say so.

Before opening a PR, review the diff in a fresh context (in Claude Code, `/code-review`; for changes that touch auth or input handling, also `/security-review`). If the same finding keeps recurring, add it here as a rule.

## Specs live in tests

**Do not write code comments.** Write specs, assumptions, and trade-offs (what was chosen and what was dropped) in tests as contracts, precisely and in detail.

- Write the contract before choosing an implementation; choose the trade-off that fits the contract
- Work test-first. When adding or changing behavior, write the contract test first, confirm it fails, then implement until it passes
- Name each test with a sentence stating the condition it satisfies, in English (example: `returns 401 for an expired token`)
- Put boundaries, failure behavior, and what is deliberately not done into the contract, not only the happy path
- For existing comments, only in places you touch: move the content into a contract test, then delete the comment. Leave comments in untouched places
- Exceptions that may be written: text that tools read (shebang, markers that silence lint or type checks, license notices, docstrings that generate API reference)

## Git

`permissions` in `.claude/settings.json` decide what git commands run; where this text and the settings disagree, the settings win. Do not work around a rule with another spelling such as `git -C`.

- Allowed, no prompt: `status`, `diff`, `log`, `branch`, `add`, `commit`, `checkout`, `switch`, `clone`, `stash`. Commit in small units, one kind of change per commit
- Asked in Manual and auto mode alike, a human approves each time: `branch` with `-D`, `-d`, `--delete`, `-f`, `--force`, `-m`, or `-M` right after it, `stash drop`, and `stash clear`. An unattended run stops here, so leave these to a human
- Left to the permission mode (Manual asks a human, auto lets the classifier review it): `push` to a working branch, `fetch`, `pull`, `reset`, `rebase`, `merge`, `clean`, `submodule`, and `gh`
- Denied: force push, deleting remote branches, pushing to `main` or `master`, `checkout --`, `checkout <rev> -- <path>`, and `checkout .` (they discard changes)

Do not push or create a PR unless a human asks; a request to finish the work up to a PR is that request. Do not merge a PR unless a human asks for that PR.

## Permissions

`permissions` and `sandbox` in `.claude/settings.json` decide what is denied, asked, allowed, and confined. A command no rule names is left to the permission mode: Manual asks a human, auto lets the classifier review it. A human changes the settings.

The sandbox confines every Bash command and its child processes at the OS level.

- Writes stay in the repository and the temp directory, and `.claude` settings cannot be written
- No `.env` or `.env.*` file can be read except `.env.example` (`.envrc` stays readable), and the `Read` denies also block shell reads, so `head`, `less`, or a script cannot open those files either
- Network goes only to the hosts in `sandbox.network.allowedDomains`; any other host is asked in Manual mode and reviewed by the classifier in auto mode
- It does not cover the Write and Edit tools, which follow the rules

The rules name each risky program once, in its usual spelling (`python3 -c`, `cat *.env`). Other spellings (`/usr/bin/python3 -c`, `bash -lc`) are left to the sandbox rather than listed one by one.

Neither stops the following.

- In `bypassPermissions` mode, `ask` is skipped. Do not use it
- Other spellings such as `git -C . push` do not match a rule, so the permission mode decides them and the `main` and force denies do not apply
- `git push` or `git push origin HEAD` while on `main` does not name the branch, so no deny matches. Work on a branch, and protect `main` on GitHub
- The contents of project code that tests or checks run, within the repository
- Secret files under other names than `.env` and `.env.*` (`.env.local` is covered; `secrets.json` is listed for the tools). Keep real secrets out of the repository
- Where the sandbox cannot start (native Windows), commands run unsandboxed and only the rules apply, so other spellings, `curl`, and `wget` go unchecked. Use WSL2 there
- The commands in `sandbox.excludedCommands` (git, `gh`, `ssh` and the like, plus `bash build.sh` and `bash tests/smoke.sh`, which write to `/Applications` or operate the screen) run outside the sandbox only when run alone. Chained with other commands (`&&`), they stay inside, and git can leave files half switched with exit 0. Run them alone
- In an untrusted workspace, `allow` is ignored. Open the repository once and trust it

## Documentation

**When documentation and existing code disagree, the code that runs is right.**

- When you change code, fix the documentation that describes it in the same change
- For other disagreements, if the correct content can be confirmed from the code and fits in one section, fix it on the spot and say so in the reply
- If the code may be the wrong one, if the fix changes policy or spec, or if it spans more than one section, do not fix it; list it in the final reply
- Do not add too much information. Do not write what the code already shows; link to other documents instead. Before adding, check whether an old passage can be deleted
- Keep each Markdown file, AGENTS.md included, within 10,000 characters (count with `wc -m` in a UTF-8 locale). If a change would newly exceed it, cut or split the file and link. A file already over the limit must not grow when touched

## Conventions

- **Commit messages**: write them in Japanese. Start the first line with a type prefix such as `feat:` (`feat`, `fix`, `refactor`, `perf`, `chore`, `docs`, `test`, `ci`)
- **Issues**: give the title a type prefix. Pick a template from `.github/ISSUE_TEMPLATE/` (`機能追加.md` or `バグ修正.md`) and fill in every item under its heading structure. Use `機能追加.md` for research tasks
- **PRs**: fill in every item under the heading structure of `.github/pull_request_template.md`
- **Code comments**: do not write them (see "Specs live in tests"). Write test names in English. Write the comments and docstrings that are allowed as exceptions in Japanese
