## Ticket workflow

After you implement a ticket, stop and wait for the user's review. Leave its status unchanged.

Only when the user says the review has passed:

1. Commit all uncommitted changes that belong to the ticket.
2. Set `**Status:** done` in the ticket's markdown file and commit that change separately.
3. Push the commits.

Write commit messages in English, in Conventional Commits format, with the ticket's number and name as the scope: `feat(01-register): add user registration`.

## Agent skills

### Issue tracker

Issues and specs are tracked as local markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles, recorded on the `Status:` line of each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
