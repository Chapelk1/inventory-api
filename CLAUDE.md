## Ticket workflow

After you implement a ticket, stop and wait for the user's review. Leave its status unchanged.

Only when the user says the review has passed:

1. Commit all uncommitted changes that belong to the ticket.
2. Set `**Status:** done` in the ticket's markdown file. If every ticket of the feature is now `done` or `wontfix`, set it in the feature's `spec.md` too. Commit these status changes separately from the code.
3. Push the commits.

Write commit messages in English, in Conventional Commits format, with the ticket's number and name as the scope: `feat(01-register): add user registration`.

## Agent skills

### Issue tracker

Issues and specs are tracked as local markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

Before you read a `spec.md`, search it for its `**Status:**` line only. `done` means that the feature is finished and the spec is no longer kept up to date: do not read the rest unless the user asks for it. Learn how the feature works from the code, tests, `GLOSSARY.md` and `docs/adr/` instead.

### Triage labels

The five default triage roles, recorded on the `Status:` line of each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
