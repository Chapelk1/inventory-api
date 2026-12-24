# 02: Record Receipts

**What to build:** An Employee records a Receipt of a Product and its Stock grows by the received quantity. The Movement keeps its author, time and optional note. A Receipt that the client sends again with the same idempotency key is recorded once. See the schema, idempotency rules and errors in the [spec](../spec.md), and ADR 0003 for the stored Stock.

**Blocked by:** 01 (Create and view Products)

**Status:** ready-for-agent

- [ ] `POST /products/:id/receipts` returns 201 with the Movement: `id`, `productId`, `type`, `quantity`, `note`, `recordedAt` and `recordedBy` with the `id` and `email` of the Employee.
- [ ] The Stock in `GET /products` and `GET /products/:id` grows by the quantity.
- [ ] The Movement and the new Stock are written in one transaction, and the stored Stock equals the sum of the Movements.
- [ ] The server sets the author and the time. Values sent by the client are ignored.
- [ ] A quantity that is not a JSON integer from 1 to 1,000,000 returns `400 VALIDATION_ERROR`.
- [ ] A note has at most 500 characters after trimming. A missing, null or blank note is returned as null.
- [ ] A missing, blank or too long `Idempotency-Key` header returns `400 VALIDATION_ERROR`.
- [ ] The same key with the same data returns the original Movement with status 201 and writes nothing.
- [ ] The same key with a different Product, quantity or note returns `409 IDEMPOTENCY_KEY_REUSED`.
- [ ] Two Employees can use the same key independently, and a rejected request does not use up its key.
- [ ] Two identical Receipts with different keys are both recorded.
- [ ] An unknown Product returns `404 PRODUCT_NOT_FOUND`.
- [ ] The database does not allow deleting a Product or an Employee that has Movements.
- [ ] The route returns `401 UNAUTHENTICATED` without a valid Session.
