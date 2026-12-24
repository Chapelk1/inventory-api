# 02: Require a Session by default

**What to build:** a registered Employee sees who they are logged in as through `GET /me`. Without a valid Session, everything except the public routes answers 401, including endpoints added later. A Session stops working after seven days, or at once when it or its Employee is deleted from the database. Details are in the [spec](../spec.md).

**Blocked by:** 01: Register an Employee

**Status:** ready-for-agent

- [ ] `GET /me` with a valid Session returns 200 with only the current Employee's `id` and `email`.
- [ ] A missing, unknown, expired or deleted Session returns 401 `UNAUTHENTICATED`.
- [ ] `GET /health` and `POST /register` work without a Session, and also with an invalid session cookie.
- [ ] One check protects every route registered after the public ones, without any per-route step, and makes the current Employee available to their handlers.
- [ ] An unknown path returns 401 `UNAUTHENTICATED` without a valid Session and 404 `NOT_FOUND` with one. The existing test for unknown paths is updated.
- [ ] On protected paths, authentication runs before the body is parsed: malformed JSON without a Session returns 401, not 400.
- [ ] A Session works just before seven days have passed and fails just after, even with activity in between. Tests fake the system date.
- [ ] Deleting a Session from the database ends access on the next request.
- [ ] Deleting an Employee ends access for all of that Employee's Sessions, even if the deletion did not cascade.
- [ ] Creating a Session deletes all expired Sessions and keeps the valid ones.
- [ ] `npm run check` passes.
