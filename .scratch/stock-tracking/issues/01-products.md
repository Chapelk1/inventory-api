# 01: Create and view Products

**What to build:** A logged-in Employee creates a Product with a name, a SKU and a Unit, and sees it with its Stock, both alone and in the list of all Products. Every new Product has a Stock of zero. See the fields, API contract and errors in the [spec](../spec.md).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Before the feature work, the test helpers that other test files need (application setup, registering an Employee) are shared, and the existing tests still pass.
- [ ] `POST /products` returns 201 with `id`, `name`, `sku`, `unit` and a `stock` of 0. A Stock sent by the client is ignored.
- [ ] The name and SKU are trimmed, and the SKU is stored and returned in upper case, including Cyrillic letters.
- [ ] A missing or invalid name, SKU or Unit returns `400 VALIDATION_ERROR`. Tests cover both limits of each length.
- [ ] A SKU that is already taken, in any letter case, returns `409 SKU_TAKEN`. Two Products may have the same name.
- [ ] `GET /products` returns all Products under `products`, sorted by name in Ukrainian alphabetical order without regard to letter case, then by id.
- [ ] `GET /products/:id` returns one Product. An unknown id, or one that is not a positive integer, returns `404 PRODUCT_NOT_FOUND`.
- [ ] The database itself rejects a negative Stock and an unknown Unit.
- [ ] Every new route returns `401 UNAUTHENTICATED` without a valid Session.
