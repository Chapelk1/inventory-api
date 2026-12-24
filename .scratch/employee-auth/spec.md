# Employee authentication

**Status:** ready-for-agent

## Problem Statement

The API has no notion of who is calling it. Anyone who can reach it can use every endpoint, and each new endpoint would be open as well. The shop needs the API to serve only Employees who have logged in, and needs a way to end someone's access immediately.

## Solution

An Employee registers or logs in with an email and a password and receives a Session, carried by a cookie. The Session lasts seven days from the moment it starts and is not extended by activity. It can end earlier through logout or by deleting it from the database.

Only `GET /health`, `POST /register` and `POST /login` work without a Session. Everything else requires one by default, including endpoints added later.

## User Stories

### Registration

1. As a new Employee, I want to register with my email and a password, so that I can use the API.
2. As a new Employee, I want to be logged in right after registering, so that I do not have to enter my credentials twice.
3. As a new Employee, I want to be told when my email is already registered, so that I know to log in instead.
4. As a new Employee, I want a clear error when my email or password is not acceptable, so that I can correct it.
5. As a new Employee, I want to use any characters in my password, so that I can choose a long passphrase.
6. As a new Employee, I want spaces in my password to be preserved, so that the password I typed is the one that works.

### Login

7. As an Employee, I want to log in with my email and password, so that I can use protected endpoints.
8. As an Employee, I want my email to be accepted in any letter case and with surrounding spaces, so that typing differences do not lock me out.
9. As an Employee, I want to stay logged in for seven days, so that I do not log in on every visit.
10. As an Employee, I want to be logged in on several devices at once, so that logging in on one does not log me out of another.
11. As an Employee, I want a new login in the same browser to replace its previous Session, so that unused Sessions do not remain valid.
12. As an Employee, I want a failed login to leave my current Session intact, so that a typo does not log me out.
13. As an Employee, I want a failed login not to reveal whether the email or the password was wrong, so that strangers cannot use login to find registered emails.

### Using a Session

14. As an Employee, I want my browser to send the Session automatically, so that every request is authenticated without extra work.
15. As an Employee, I want to see which Employee I am logged in as, so that the client can show it.
16. As an Employee, I want a distinct error when my Session is missing, expired or deleted, so that the client can send me to login.
17. As an Employee with a valid Session, I want an unknown path to return a not-found error, so that I can tell a wrong address from missing access.

### Logout

18. As an Employee, I want to log out, so that nobody else can use my Session on a shared device.
19. As an Employee, I want logout to end only the current Session, so that my other devices stay logged in.

### Operating the API

20. As the shop owner, I want every endpoint to require a Session unless it is explicitly public, so that a forgotten check never exposes data.
21. As the shop owner, I want unauthenticated requests to unknown paths to look the same as requests to protected ones, so that strangers cannot map the API.
22. As the shop owner, I want to delete a Session from the database and have it stop working at once, so that I can revoke access.
23. As the shop owner, I want deleting an Employee to end all of that Employee's Sessions, so that no access is left behind.
24. As the shop owner, I want a leaked database file not to contain usable session tokens or passwords, so that a leak does not give direct access.
25. As the shop owner, I want expired Sessions to be removed without manual work, so that the database does not grow without limit.
26. As the shop owner, I want the database schema to be brought up to date at server startup, so that I do not run a separate step.
27. As the shop owner, I want to allow the cookie over plain HTTP on a local network, so that I can use the API without HTTPS there.
28. As the shop owner, I want the cookie to be HTTPS-only unless I choose otherwise, so that a future public deployment is safe by default.
29. As a monitoring tool, I want to call the health endpoint without a Session, so that I can check that the server is running.

### Developing against the API

30. As a client developer, I want all errors in the existing JSON error format with stable codes, so that I can handle them uniformly.
31. As a client developer, I want malformed JSON to return a client error rather than a server error, so that I can see the mistake is in my request.
32. As an API developer, I want protected handlers to know the current Employee, so that later features can use that information.

## Implementation Decisions

### API contract

All errors use the existing format: `{ "error": { "code", "message" } }`. An Employee is always returned as `{ "id", "email" }` and nothing else.

| Endpoint         | Access    | Success                                    | Specific errors                               |
| ---------------- | --------- | ------------------------------------------ | --------------------------------------------- |
| `GET /health`    | public    | unchanged                                  | none                                          |
| `POST /register` | public    | 201, the Employee, session cookie set      | 400 `VALIDATION_ERROR`, 409 `EMAIL_TAKEN`     |
| `POST /login`    | public    | 200, the Employee, session cookie set      | 400 `VALIDATION_ERROR`, 401 `INVALID_CREDENTIALS` |
| `POST /logout`   | protected | 204, session deleted, cookie cleared       | 401 `UNAUTHENTICATED`                         |
| `GET /me`        | protected | 200, the current Employee                  | 401 `UNAUTHENTICATED`                         |

- Registration and login take a JSON body with `email` and `password`.
- An unknown path returns 401 `UNAUTHENTICATED` without a valid Session and 404 `NOT_FOUND` with one.
- A body that cannot be parsed returns 400 `VALIDATION_ERROR`. The current error handler answers 500 to every error, so it must change. Unexpected errors still return 500 and are only logged on the server.

### Protection by default

- Public routes are registered first. One authentication check follows them and covers everything registered after it, including the not-found handler. A new route is protected unless it is deliberately placed among the public ones.
- On protected paths, authentication runs before the body is parsed.
- The check makes the current Employee available to later handlers.

### Credentials

- Emails are trimmed and lower-cased before validation, storage and lookup. Only the basic format is checked. Ownership of the address is not verified.
- A new password must have 12 to 128 characters. There are no composition rules, and the password is never trimmed.
- Login requires both fields to be present as strings. It does not apply the length rules: a password that breaks them is simply an invalid credential.
- Passwords are hashed with the asynchronous `scrypt` from Node's crypto module, with a random salt per password. The parameters and salt are stored with the hash, so that they can be strengthened later. Comparison is constant-time.
- Login does the same hashing work for an unknown email, so that response time does not reveal whether the email exists.
- The unique constraint on email decides conflicts. Two simultaneous registrations with one email must produce one 201 and one 409, not a 500.

### Sessions

- The token is 256 random bits. The cookie carries the token, and the database stores only its SHA-256 hash.
- A Session expires seven days after creation. Expiry is stored in the database and checked on the server; the cookie lifetime matches it. Requests never extend it.
- An Employee can have any number of Sessions.
- A successful registration or login deletes the Session presented by the same browser, if any, and creates a new one.
- Creating a Session also deletes all expired Sessions. There is no timer.
- The cookie is named `session` and has `HttpOnly`, `SameSite=Lax`, `Path=/` and, depending on configuration, `Secure`. Clearing it uses the same attributes.
- CSRF protection relies on `SameSite=Lax` and a client on the same site. For that reason, `GET` endpoints must never change data.

### Schema

- `employees`: integer id, unique email, password hash, creation time.
- `sessions`: token hash as the primary key, Employee id, expiry time.
- Employee ids are never reused. Otherwise a leftover Session could attach to a new Employee.
- Deleting an Employee cascades to the Employee's Sessions. Foreign keys may be off in an external SQLite tool, so a Session whose Employee no longer exists must also be treated as invalid.
- Migrations are generated from the Drizzle schema with `drizzle-kit`, a new development dependency, and are committed. Opening the database applies pending migrations, so the server is up to date at startup and tests get a ready schema.

### Configuration

- A new variable, `COOKIE_SECURE`, accepts `true` or `false` and defaults to `true`. An empty value counts as unset, and any other value stops the server at startup, as `PORT` does today.
- The example environment file documents that plain HTTP on a local network requires `false`.

### Modules

- The app factory receives the open database and the cookie setting instead of taking no arguments. The server entry point passes them in.
- Request validation is written by hand. `drizzle-kit` is the only new dependency.

## Testing Decisions

- A good test sends an HTTP request and checks the status, body and cookies. It does not call internal functions or assert how the code is organized.
- **Main seam:** the app factory, driven through `supertest` with a real in-memory database. This extends the existing seam used by the app tests. All authentication behavior is tested here.
- **Existing secondary seams:** the configuration loader, for `COOKIE_SECURE` only, and opening the database, for migrations on an existing file only.
- No new seams are added. Hashing, tokens and validation have no separate unit tests.
- Tests use the database directly only when the database is part of the requirement: deleting a Session or an Employee, checking that neither the raw token nor the password is stored, and checking that expired Sessions are removed.
- One test covers a server restart, which an in-memory database cannot show: it opens a temporary database file, writes data, closes it and opens it again. The data must remain, and applying the migrations again must not fail.
- Expiry is tested by faking the system date, not by waiting or adding a clock parameter.
- Cover at least:
  - each endpoint's success and error responses;
  - protection of unknown paths without a Session;
  - expiry just before and just after seven days, with activity in between;
  - several Sessions for one Employee, and logout from only one;
  - replacement of the browser's previous Session, and its survival after a failed login;
  - identical responses for an unknown email and a wrong password;
  - email normalization at registration and login;
  - password length limits;
  - cookie attributes with `Secure` on and off;
  - simultaneous registration with one email;
  - malformed JSON.
- Equal login timing is not covered by an automated test, because such a test would be unreliable.
- Cookie behavior in a real browser is not covered by automated tests and is checked once by hand.
- The existing test that expects 404 for an unknown path changes: it now needs a Session. The existing configuration tests gain the new default.

## Out of Scope

- Roles and permissions: every Employee can do everything.
- Limiting login attempts.
- Email confirmation and sending any email.
- Changing or resetting a password.
- Blocking an Employee, and endpoints for managing Employees.
- Listing Sessions or logging out on all devices.
- A display name or profile. When a profile is added, the email is its default name.
- CORS and clients on another site.

## Further Notes

- Open registration means that anyone who can reach the API can get full access. This is accepted only because the API runs locally. Before it is exposed to the internet, registration must be restricted and login attempts limited.
- Deleting a Session does not keep someone out, because they can log in again. While registration is open, even a deleted Employee can register again.
- An Employee who forgets the password has no self-service recovery. The owner deletes the Employee from the database, and the person registers again.
- `EMAIL_TAKEN` reveals that an email is registered. This is accepted, because avoiding it would require sending email.
- Sessions in the database were chosen over self-contained tokens such as JWT, so that access can be revoked at once. The cost is a database read on every authenticated request.
