# 01: Register an Employee

**What to build:** a person sends an email and a password to `POST /register`, becomes an Employee and is logged in at once: the response carries the Employee and a session cookie. The data survives a server restart. Details are in the [spec](../spec.md).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Protecting routes, removing expired Sessions and replacing the browser's previous Session are left to later tickets.

- [ ] Valid registration returns 201 with only the Employee's `id` and `email`, and sets the session cookie.
- [ ] The email is trimmed and lower-cased. An email without a valid basic format returns 400 `VALIDATION_ERROR`.
- [ ] A password of 12 to 128 characters is accepted as typed, spaces included. A shorter or longer one returns 400 `VALIDATION_ERROR`.
- [ ] Missing fields, fields that are not strings, and malformed JSON return 400 `VALIDATION_ERROR`. Unexpected errors still return 500 and are only logged on the server.
- [ ] An email that is already registered returns 409 `EMAIL_TAKEN`, whatever its letter case or surrounding spaces. Two simultaneous registrations with one email give one 201 and one 409.
- [ ] The cookie is named `session`, lasts seven days and has `HttpOnly`, `SameSite=Lax` and `Path=/`. It has `Secure` only when the configuration says so.
- [ ] `COOKIE_SECURE` accepts `true` or `false`. It defaults to `true` when unset or empty, and any other value stops the server at startup. The example environment file documents it.
- [ ] The database stores a Session that expires seven days after creation. It contains neither the raw token nor the raw password.
- [ ] The password is hashed with asynchronous `scrypt` and a random salt, and the parameters and salt are stored with the hash.
- [ ] Employee ids are never reused, and deleting an Employee cascades to the Employee's Sessions.
- [ ] Migrations are generated with `drizzle-kit`, committed with the ticket and applied when the database is opened.
- [ ] A test opens a temporary database file, writes data, closes it and opens it again: the data remains, and applying the migrations again does not fail.
- [ ] `GET /health` works as before, and `npm run check` passes.
