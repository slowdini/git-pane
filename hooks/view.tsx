import type { EngineInterface, RenderChildren, RenderInput, ThemeKey } from 'claude-code'

import type {
  GitPaneBranch,
  GitPaneConfirm,
  GitPaneFile,
  GitPaneNotice,
  GitPanePr,
  GitPanePrInfo,
  GitPaneRepo,
} from '../types'
import {
  ask,
  cancel,
  commit,
  commitDraft,
  confirm,
  createBranch,
  createPr,
  fetch,
  pull,
  push,
  stage,
  stageAll,
  switchBranch,
  unstage,
  unstageAll,
} from './ops'
import {
  getBusy,
  getCollapsed,
  getConfirms,
  getDrafts,
  getNotices,
  getPrereqs,
  getPrs,
  getRepos,
  setDraft,
  toggleCollapsed,
} from './state'

type PaneInput = RenderInput<'Pane'>

/** What a section draws from besides the repo itself. */
type SectionState = {
  isCollapsed: boolean
  busy: string | undefined
  notice: GitPaneNotice | undefined
  drafts: Record<string, string>
  pr: GitPanePrInfo | undefined
  confirm: GitPaneConfirm | undefined
}

/** Status letters to theme keys, so the pane follows the person's theme. */
const CODE_COLORS: Record<string, ThemeKey> = {
  M: 'warning',
  T: 'warning',
  A: 'success',
  '?': 'success',
  D: 'error',
  U: 'error',
  R: 'suggestion',
  C: 'suggestion',
}

export async function renderPane($: EngineInterface, e: PaneInput) {
  const { Box, Text } = $.ui.resolve(e)
  const tools = await getPrereqs($)

  if (tools.git === 'missing') {
    return (
      <Box flexDirection="column">
        <Text color="error">git was not found on this machine.</Text>
        <Text dimColor>Install git, then run /git-pane again.</Text>
      </Box>
    )
  }

  const list = await getRepos($)

  if (list.length === 0) {
    return <Text dimColor>No git repositories found in this session.</Text>
  }

  if (e.props.placement === 'widget') {
    return (
      <Box flexDirection="column">
        {list.map(repo => (
          <Text>{glance(repo)}</Text>
        ))}
      </Box>
    )
  }

  const [hidden, busy, notices, drafts, prs, confirms] = await Promise.all([
    getCollapsed($),
    getBusy($),
    getNotices($),
    getDrafts($),
    getPrs($),
    getConfirms($),
  ])
  const ghHint =
    tools.gh === 'missing'
      ? 'Install the GitHub CLI (gh) to see pull requests here.'
      : tools.gh === 'signed-out'
        ? 'Run gh auth login to see pull requests here.'
        : null

  return (
    <Box flexDirection="column">
      {list.map(repo =>
        repoSection($, e, repo, {
          isCollapsed: hidden.includes(repo.root),
          busy: busy[repo.root],
          notice: notices[repo.root],
          drafts,
          pr: prs[repo.root],
          confirm: confirms[repo.root],
        }),
      )}
      {ghHint && <Text dimColor>{ghHint}</Text>}
    </Box>
  )
}

function repoSection($: EngineInterface, e: PaneInput, repo: GitPaneRepo, state: SectionState) {
  const { Box, Button, Text } = $.ui.resolve(e)
  const status = repo.status

  return (
    <Box flexDirection="column" marginBottom={1}>
      <Button key={`repo:${repo.root}`} plain onPress={() => toggleCollapsed($, repo.root)}>
        {state.isCollapsed ? '▸ ' : '▾ '}
        <Text bold>{repo.name}</Text>
      </Button>
      {status && <Text dimColor>{branchLine(status.branch)}</Text>}
      {state.pr && prRow($, e, repo, state.pr)}
      {repo.error && <Text color="error">{repo.error}</Text>}
      {state.busy && <Text color="suggestion">{state.busy}</Text>}
      {state.notice && (
        <Text color={state.notice.kind === 'error' ? 'error' : 'success'}>{state.notice.text}</Text>
      )}
      {state.confirm && confirmRow($, e, repo, state.confirm)}
      {!state.isCollapsed && status && (
        <Box flexDirection="column">
          {branchRow($, e, repo, state.drafts)}
          {syncRow($, e, repo)}
          {fileGroups($, e, repo)}
          {commitRow($, e, repo, state.drafts)}
        </Box>
      )}
    </Box>
  )
}

function confirmRow($: EngineInterface, e: PaneInput, repo: GitPaneRepo, pending: GitPaneConfirm) {
  const { Box, Button, Text } = $.ui.resolve(e)
  const [question, verb] =
    pending.action === 'stash'
      ? [`Stash all changes in ${repo.name}, untracked files included?`, 'Stash']
      : pending.action === 'pop'
        ? [`Apply the latest stash in ${repo.name} and drop it from the stash list?`, 'Apply']
        : pending.isUntracked
          ? [`Delete the untracked ${pending.path}? This can't be undone.`, 'Delete']
          : [`Discard your changes to ${pending.path}? This can't be undone.`, 'Discard']

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="warning" paddingX={1}>
      <Text color="warning">{question}</Text>
      <Box gap={1}>
        <Button key={`confirm:${repo.root}`} variant="primary" label={verb} onPress={() => confirm($, repo.root)} />
        <Button key={`cancel:${repo.root}`} label="Cancel" onPress={() => cancel($, repo.root)} />
      </Box>
    </Box>
  )
}

function prRow($: EngineInterface, e: PaneInput, repo: GitPaneRepo, info: GitPanePrInfo) {
  const { Box, Button, Link, Text } = $.ui.resolve(e)

  if (info.kind === 'none') {
    return info.canCreate ? (
      <Button key={`create-pr:${repo.root}`} plain dimColor label="＋ Create PR" onPress={() => createPr($, repo.root)} />
    ) : null
  }

  const pr = info.pr

  return (
    <Box gap={1} flexWrap="wrap">
      <Link href={pr.url} label={`#${pr.number} ${pr.title}`} />
      <Text dimColor>{prSummary(pr)}</Text>
    </Box>
  )
}

/** `Open · ✓ 2 passed ✗ 1 failed ⋯ 1 pending · Approved` */
export function prSummary(pr: GitPanePr): string {
  const state = pr.isDraft ? 'Draft' : pr.state.charAt(0) + pr.state.slice(1).toLowerCase()
  const { passed, failed, pending } = pr.checks
  const checks = [
    passed > 0 && `✓ ${passed} passed`,
    failed > 0 && `✗ ${failed} failed`,
    pending > 0 && `⋯ ${pending} pending`,
  ].filter(Boolean)
  const review =
    pr.review === 'APPROVED'
      ? 'Approved'
      : pr.review === 'CHANGES_REQUESTED'
        ? 'Changes requested'
        : pr.review === 'REVIEW_REQUIRED'
          ? 'Review required'
          : null

  return [state, checks.join(' '), review].filter(Boolean).join(' · ')
}

function branchRow($: EngineInterface, e: PaneInput, repo: GitPaneRepo, drafts: Record<string, string>) {
  const { Box, Input, Select } = $.ui.resolve(e)
  const head = repo.status?.branch.head ?? undefined
  const field = `new-branch:${repo.root}`

  return (
    <Box flexDirection="column">
      {repo.branches.length > 0 && (
        // Select refuses an empty list: a repository has no branches before its first commit.
        <Select
          key={`branch:${repo.root}`}
          label="Branch"
          options={repo.branches.map(name => ({ value: name }))}
          value={head}
          onSelect={name => {
            if (name !== head) void switchBranch($, repo.root, name)
          }}
        />
      )}
      <Input
        key={field}
        label="New branch"
        placeholder="name, then Enter"
        submitLabel="create"
        value={drafts[field] ?? ''}
        onInput={text => void setDraft($, field, text)}
        onSubmit={name => void createBranch($, repo.root, name)}
      />
    </Box>
  )
}

function syncRow($: EngineInterface, e: PaneInput, repo: GitPaneRepo) {
  const { Box, Button } = $.ui.resolve(e)
  const branch = repo.status?.branch
  const pushLabel = !branch?.upstream
    ? 'Publish'
    : branch.ahead > 0
      ? `Push ↑${branch.ahead}`
      : 'Push'
  const pullLabel = branch && branch.behind > 0 ? `Pull ↓${branch.behind}` : 'Pull'

  return (
    <Box gap={1}>
      <Button key={`fetch:${repo.root}`} label="Fetch" onPress={() => fetch($, repo.root)} />
      <Button key={`pull:${repo.root}`} label={pullLabel} onPress={() => pull($, repo.root)} />
      <Button key={`push:${repo.root}`} label={pushLabel} onPress={() => push($, repo)} />
      {hasChanges(repo) && (
        <Button key={`stash:${repo.root}`} label="Stash" onPress={() => ask($, repo.root, { action: 'stash' })} />
      )}
      {repo.stashes > 0 && (
        <Button
          key={`stash-pop:${repo.root}`}
          label={`Pop stash (${repo.stashes})`}
          onPress={() => ask($, repo.root, { action: 'pop' })}
        />
      )}
    </Box>
  )
}

function fileGroups($: EngineInterface, e: PaneInput, repo: GitPaneRepo) {
  const { Box, Button, Text } = $.ui.resolve(e)
  const status = repo.status

  if (!status) return null

  const changes = [...status.unstaged, ...status.untracked]

  if (status.conflicted.length + status.staged.length + changes.length === 0) {
    return <Text dimColor>No changes</Text>
  }

  const group = (
    title: string,
    files: GitPaneFile[],
    action: { key: string; label: string; run: () => unknown },
    row: (file: GitPaneFile) => RenderChildren,
  ) =>
    files.length > 0 && (
      <Box flexDirection="column" marginTop={1}>
        <Box gap={1}>
          <Text bold>
            {title} ({files.length})
          </Text>
          <Button key={action.key} plain dimColor label={action.label} onPress={action.run} />
        </Box>
        {files.map(row)}
      </Box>
    )
  const fileRow = (file: GitPaneFile, kind: 'stage' | 'unstage', canDiscard = false) => (
    <Box gap={1}>
      <Button
        key={`${kind}:${repo.root}:${file.path}`}
        plain
        onPress={() => (kind === 'stage' ? stage($, repo.root, file.path) : unstage($, repo, file))}
      >
        <Text dimColor>{kind === 'stage' ? '☐ ' : '☑ '}</Text>
        <Text color={CODE_COLORS[file.code] ?? 'text'}>{file.code}</Text>
        <Text>
          {' '}
          {file.path}
          {file.origPath ? ` ← ${file.origPath}` : ''}
        </Text>
      </Button>
      {canDiscard && (
        <Button
          key={`discard:${repo.root}:${file.path}`}
          plain
          dimColor
          label="✕"
          onPress={() =>
            ask($, repo.root, { action: 'discard', path: file.path, isUntracked: file.code === '?' })
          }
        />
      )}
    </Box>
  )

  return (
    <Box flexDirection="column">
      {group(
        'Conflicts',
        status.conflicted,
        { key: `resolve-all:${repo.root}`, label: 'Mark all resolved', run: () => stageAll($, repo.root) },
        file => fileRow(file, 'stage'),
      )}
      {group(
        'Staged',
        status.staged,
        { key: `unstage-all:${repo.root}`, label: 'Unstage all', run: () => unstageAll($, repo) },
        file => fileRow(file, 'unstage'),
      )}
      {group(
        'Changes',
        changes,
        { key: `stage-all:${repo.root}`, label: 'Stage all', run: () => stageAll($, repo.root) },
        file => fileRow(file, 'stage', true),
      )}
    </Box>
  )
}

function commitRow($: EngineInterface, e: PaneInput, repo: GitPaneRepo, drafts: Record<string, string>) {
  const { Box, Button, Input } = $.ui.resolve(e)
  const field = `message:${repo.root}`
  const staged = repo.status?.staged.length ?? 0

  return (
    <Box flexDirection="column" marginTop={1}>
      <Input
        key={field}
        placeholder="Commit message"
        submitLabel="commit"
        rows={2}
        value={drafts[field] ?? ''}
        onInput={text => void setDraft($, field, text)}
        onSubmit={async message => {
          await setDraft($, field, message)
          await commit($, repo.root, message)
        }}
      />
      {staged > 0 && (
        <Button
          key={`commit:${repo.root}`}
          variant="primary"
          label={`Commit ${staged} file${staged === 1 ? '' : 's'}`}
          onPress={() => commitDraft($, repo.root)}
        />
      )}
    </Box>
  )
}

function hasChanges(repo: GitPaneRepo): boolean {
  const status = repo.status

  return !!status && status.staged.length + status.unstaged.length + status.untracked.length > 0
}

/** Drawn in place of the pane when drawing it failed, so it never shows blank. */
export function renderFailure($: EngineInterface, e: PaneInput) {
  const { Box, Text } = $.ui.resolve(e)

  return (
    <Box flexDirection="column">
      <Text color="error">The git pane hit an error while drawing.</Text>
      <Text dimColor>Run /git-pane again; if it keeps happening, check claude --debug for git-pane lines.</Text>
    </Box>
  )
}

export function branchLine(branch: GitPaneBranch): string {
  const head = branch.head ?? `detached at ${branch.oid?.slice(0, 7) ?? '?'}`

  if (!branch.upstream) return `⎇ ${head}  (not published)`
  if (branch.ahead === 0 && branch.behind === 0) return `⎇ ${head}  ✓ up to date`

  return `⎇ ${head}  ↑${branch.ahead} ↓${branch.behind}`
}

/** One line for the minimized widget: `app  main ↑2 ↓1 · 3 changes`. */
export function glance(repo: GitPaneRepo): string {
  const status = repo.status

  if (!status) return `${repo.name}  ${repo.error ?? '…'}`

  const branch = status.branch
  const head = branch.head ?? branch.oid?.slice(0, 7) ?? '?'
  const sync = branch.upstream ? ` ↑${branch.ahead} ↓${branch.behind}` : ''
  const count =
    status.staged.length + status.unstaged.length + status.untracked.length + status.conflicted.length
  const changes = count === 0 ? 'clean' : `${count} change${count === 1 ? '' : 's'}`

  return `${repo.name}  ${head}${sync} · ${changes}`
}
