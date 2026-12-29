# ChuckNorrisAgent

Run BMAD workflows from planning through independently verified stories with your local Codex, Claude Code or Cursor Agent login. Install and sign in to at least one CLI first. See [account and permission details](docs/USAGE.md#prerequisites).

```bash
pnpm install --frozen-lockfile
pnpm run build
pnpm add --global "$(pwd)"
chucknorris providers
chucknorris run --provider auto --target /path/to/your/repo
```

## Coordinate parallel work

Use an [Octogent-compatible deck](docs/DECK.md) independently or attach one scope to a BMAD run. Run commands from the target repository:

```bash
chucknorris deck create api "API contracts"
chucknorris deck add api "Cover authorization failures"
chucknorris deck solve api 0 --provider codex --worktree
chucknorris dashboard
```

## Docs

- **[Greenfield Walkthrough](docs/GREENFIELD-WALKTHROUGH.md)** — a real, executed end-to-end run: empty repo → working phone book CLI with 57 passing tests, $5.62, phase-by-phase
- **[Usage Guide](docs/USAGE.md)** — install, notification setup, running a project, responding to pauses, command reference, troubleshooting
- **[Development Environment](docs/DEVELOPMENT.md)** — project layout, testing, architecture notes for contributors, how to extend
- **[Git Workflow](docs/GIT-WORKFLOW.md)** — numbered stacked-PR flow off `main`, with `/feature-start` and `/feature-pr` Claude commands
- **[Design & Roadmap](docs/DESIGN.md)** — the idea, why context is cleared between stories, why goal-checking is a separate session, known limitations, future implementation ideas

## At a glance

Each phase gets a fresh CLI session. Documents carry context between phases. Codex and Cursor use their CLI default model unless overridden per role. Claude defaults:

| Role | Used for | Default model |
|---|---|---|
| planning | brainstorm, product brief, PRD, UX, architecture, epics/stories, create-story | `opus` |
| grunt | readiness check, sprint planning, goal extraction, retrospectives | `haiku` |
| coding | dev-story implementation | `sonnet` |
| review | code review + goal verification | `opus` |

Every story is verified against its acceptance criteria by a separate, fail-closed goal-check session before being marked done. State is persisted atomically after every step, so `chucknorris resume` picks up cleanly after a crash or a `Ctrl-C`.

## Development

```bash
pnpm exec tsc --noEmit && pnpm test
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the full layout and contributor notes.
