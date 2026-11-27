# git-pane

A git panel for Claude Code, modeled on the git panel in editors like Zed. It shows every repository in the session in a pane beside the chat, and lets you stage, commit, switch branches, push, pull and follow pull requests without leaving Claude or typing git commands.

It works in the Claude desktop app's Code tab and in the terminal (docked beside the transcript in fullscreen mode, above the prompt otherwise).

## What the pane shows

For each repository:

- The branch, its upstream, and how far it is ahead or behind
- Conflicts, staged files and changed files, each with its status letter
- The branch's pull request with its review state and a summary of CI checks, or a **Create PR** button

And from the pane you can:

- Stage or unstage a file by pressing its row, or use **Stage all** / **Unstage all**
- Write a message and commit
- Switch to another branch, or create one
- **Fetch**, **Pull**, and **Push**, or **Publish** a branch that has no upstream yet
- Discard a file's changes, **Stash** everything, and **Pop** the latest stash. Each of these asks for confirmation in the pane first.

When the desktop app minimizes the pane to a widget, it shows one line per repository: branch, ahead/behind, and the number of changes.

## Requirements

- **git 2.11 or later**, required.
- **GitHub CLI (`gh`)**, optional, signed in with `gh auth login`. It's only used for the pull request row. Without it the pane says so and everything else works.

## Install

At the prompt of a Claude Code session in a terminal:

```
/plugin install git-pane --marketplace slowdini/git-pane
```

From a shell:

```bash
claude plugin install git-pane --marketplace slowdini/git-pane
```

In the desktop app, click **+** next to the prompt box, then **Plugins** > **Add marketplace**, enter `slowdini/git-pane`, then **Add plugin**.

## Use

Run `/git-pane` to open the pane. If you leave it open, it opens again in your next session. Close it with its close button to stop that.

The pane refreshes every few seconds while it's open, after Claude edits files or runs commands, and after each action you take in it. Pull request details refresh once a minute and after each push.

## Repositories it finds

The pane lists, once each:

1. The repository the session runs in.
2. Folders listed in `permissions.additionalDirectories` in your Claude Code settings.
3. Folders added with `/add-dir` during the session.
4. Repositories directly inside the session's folder, including symlinked ones. Turn this off with the `scanChildRepos` option.

A workspace folder holding several repositories, or a project that names its sibling repositories in `additionalDirectories`, shows all of them.

## Options

Set these in the plugin's settings (the config menu in a terminal session).

| Option | Default | What it does |
| --- | --- | --- |
| `pollSeconds` | `5` | How often the pane re-reads git status while it's open. |
| `autoFetchMinutes` | `0` | Runs `git fetch --prune` on every listed repository this often while the pane is open. `0` turns it off. |
| `scanChildRepos` | `true` | Also list repositories found directly inside the session's folder. |

## How actions run

- Commit, push, pull and switching branches run through Claude Code's Bash tool, so your repository's git hooks (pre-commit, commit-msg, pre-push, post-checkout) run as they do in a terminal.
- Reading status, staging, fetch, discard and stash run git directly.
- Push never forces. Network commands run with `GIT_TERMINAL_PROMPT=0`, so a missing credential fails with an error instead of waiting for input.
- Colors come from your Claude Code theme, so the pane follows light mode, dark mode and custom themes.

## Development

The mod is a Claude Code plugin with a hooks module in `hooks/`. To work on it:

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

To run it from a checkout, start Claude Code with `claude --plugin-dir /path/to/git-pane`, or add the folder as a local marketplace with `claude plugin marketplace add /path/to/git-pane` and install from it.

## License

MIT
