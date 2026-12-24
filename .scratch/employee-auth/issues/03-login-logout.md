# 03: Log in and log out

**What to build:** an Employee logs in with their email and password through `POST /login`, on as many devices as they like, and `POST /logout` ends the Session on the current device only. Details are in the [spec](../spec.md).

**Blocked by:** 02: Require a Session by default

**Status:** ready-for-agent

- [ ] Valid login returns 200 with only the Employee's `id` and `email`, and sets a session cookie with the same attributes as registration. The new Session works with `GET /me`.
- [ ] `POST /login` works without a Session.
- [ ] The email is accepted in any letter case and with surrounding spaces.
- [ ] An unknown email and a wrong password return identical 401 `INVALID_CREDENTIALS` responses. Login does the same hashing work in both cases, and hashes are compared in constant time.
- [ ] A password that breaks the length rules returns 401 `INVALID_CREDENTIALS`. Missing fields, fields that are not strings, and malformed JSON return 400 `VALIDATION_ERROR`.
- [ ] An Employee can have several valid Sessions at once.
- [ ] A successful login or registration deletes the Session presented by the same browser and creates a new one.
- [ ] A failed login or registration leaves the browser's current Session valid.
- [ ] `POST /logout` returns 204, deletes the current Session and clears the cookie with the attributes it was set with. The old token then returns 401.
- [ ] After logout, the same Employee's Sessions on other devices still work.
- [ ] `POST /logout` without a valid Session returns 401 `UNAUTHENTICATED`.
- [ ] `npm run check` passes.
- [ ] The report for the user's review includes steps for checking the cookie once by hand in a real browser: register, reload, log out and log in.
