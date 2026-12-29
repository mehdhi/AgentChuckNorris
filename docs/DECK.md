# Octogent and ChuckNorris

ChuckNorris reads and writes [Octogent](https://github.com/hesamsheikh/octogent)'s project files directly. No separate database, global install or BMAD project is needed for native task workers. Use any existing tentacle or create one. All commands default to the working directory and accept `--target <repo>`.

```bash
chucknorris deck create api "Authorization and API contracts"
chucknorris deck add api "Test revoked access"
chucknorris deck add api "Update the HTTP reference"
chucknorris deck list
chucknorris deck show api
chucknorris deck send api "No changes to the public response schema"
chucknorris deck swarm api --dry-run
```

Choose one execution path after reviewing the tasks:

- `chucknorris deck terminal api --provider codex` opens an interactive session in your current terminal with the deck context. Open another terminal with a different provider to collaborate. Context is passed as a process argument; keep secrets out of notes. Use `deck send` to leave a handoff. Interactive sessions use the CLI's normal controls in the shared repo.

- `chucknorris deck solve api 0 --provider claude` runs the zero-based checkbox in the current workspace. Add `--worktree` to isolate edits.
- `chucknorris deck swarm api --provider codex` dispatches eligible open checkboxes concurrently (maximum eight). Each gets its own branch and Git worktree at the same committed HEAD, excluding local uncommitted edits. Inspect the paths printed by the coordinator or use `git worktree list`. Review, commit and integrate changes yourself before removing any worktree. Workers do not go through the BMAD goal check or automatic PR flow.
- `chucknorris run --tentacle api --provider cursor` attaches the scope to the normal BMAD workflow. The wizard still sets the project goal. New sessions reload context and handoffs, including on resume. At completion the run posts story statuses and PR links. Open todos are context, not automatic BMAD stories.

## Shared files

Under `.octogent/tentacles/api/`, edit `CONTEXT.md`, extra Markdown notes, and `todo.md`. Each `- [ ] text` or `- [x] text` consumes one index. The coordinator appends starts, reports and blockers to `MESSAGES.md`. Read it before checking off completed tasks yourself in Markdown or the upstream UI. These are asynchronous notes; in-flight workers do not get live interrupts. Do not reorder or launch the same tasks twice during execution. The context window includes up to 24k characters of notes and the last 8k of messages.

Use only trusted tasks and notes: their contents go to your chosen provider and can influence executable commands. Worktree isolation is not a security sandbox. Check [credentials, permissions and billing](USAGE.md#prerequisites) first. Ignore `.octogent/` and `.chucknorris/` in the target repo. ChuckNorris excludes them from automatic staging; other agents and manual commits may not.

Swarm skips running tasks and those pending review, keyed by checkbox position and text in `.workers.jsonl`. Use explicit `solve` to retry after inspecting the previous workspace. Avoid overlapping coordinators. A `deck send` arriving during a worker's first session triggers up to one follow-up session per active worker, with the previous report and new guidance. Later messages wait for the next dispatch. This can consume additional usage.

## Dashboards

`chucknorris dashboard` prints a private loopback URL. Keep that process open. The read-only page refreshes every three seconds and displays pipeline, story status, tasks, and worker reports. Do not share the URL. Ctrl-C stops it.

For interactive terminals, PTY lifecycle, native channel messaging and upstream orchestration, build and install the [original Octogent CLI](https://github.com/hesamsheikh/octogent#quick-start) separately and use `chucknorris dashboard --octogent`. That starts the actual upstream application in the target, with its own setup, permissions and provider support. It shares the Markdown deck, not running ChuckNorris processes. ChuckNorris worker reports aren't upstream terminal chat events.
