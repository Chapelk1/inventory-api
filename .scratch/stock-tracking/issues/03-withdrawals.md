# 03: Record Withdrawals

**What to build:** An Employee records a Withdrawal of a Product and its Stock falls by the quantity taken. A Withdrawal larger than the Stock is rejected as a whole, so the Stock is never negative. The fields, the author, the time and the idempotency rules are the same as for a Receipt. See the [spec](../spec.md).

**Blocked by:** 02 (Record Receipts)

**Status:** ready-for-agent

- [ ] `POST /products/:id/withdrawals` returns 201 with the Movement, and the Stock falls by the quantity.
- [ ] A Withdrawal of the whole Stock succeeds and leaves zero.
- [ ] A Withdrawal larger than the Stock returns `409 INSUFFICIENT_STOCK` with the available quantity in the message, and changes neither the Stock nor the Movements.
- [ ] Of simultaneous Withdrawals that together exceed the Stock, only those that fit succeed.
- [ ] A repeated Withdrawal with the same key returns the original Movement, even if the first one emptied the Stock.
- [ ] A key used for a Receipt returns `409 IDEMPOTENCY_KEY_REUSED` when it is sent with a Withdrawal of the same quantity.
- [ ] A Withdrawal rejected for insufficient Stock succeeds with the same key after a Receipt makes the Stock large enough.
- [ ] The stored Stock equals the Receipts minus the Withdrawals.
- [ ] Validation errors, an unknown Product and a missing Session are reported as for a Receipt.
