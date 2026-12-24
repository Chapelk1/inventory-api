# 04: View the history of Movements

**What to build:** An Employee reads the history of Movements of one Product, newest first and page by page, and sees who recorded each of them. New Movements do not shift the pages that the Employee is reading. See the API contract in the [spec](../spec.md).

**Blocked by:** 02 (Record Receipts)

**Status:** ready-for-agent

- [ ] `GET /products/:id/movements` returns `movements`, sorted by descending id, and `nextBefore`.
- [ ] Each Movement has the same fields as in the response to recording it, and Movements of different Employees show their own authors.
- [ ] Only Movements of the requested Product are returned.
- [ ] `limit` defaults to 50 and accepts an integer from 1 to 100. `before` accepts a positive integer. Any other value returns `400 VALIDATION_ERROR`.
- [ ] `nextBefore` leads to the next page and is null on the last page, also when the last page is full.
- [ ] A Movement recorded while the pages are read causes neither a repeated nor a missing Movement on the later pages.
- [ ] A Product without Movements returns an empty list, and an unknown Product returns `404 PRODUCT_NOT_FOUND`.
- [ ] The route returns `401 UNAUTHENTICATED` without a valid Session.
