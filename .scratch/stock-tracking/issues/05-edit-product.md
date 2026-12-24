# 05: Edit a Product

**What to build:** An Employee corrects the name, the SKU or the Unit of a Product. The Unit can change only until the first Movement, so that recorded quantities keep their meaning. See the fields and errors in the [spec](../spec.md).

**Blocked by:** 02 (Record Receipts)

**Status:** ready-for-agent

- [ ] `PATCH /products/:id` accepts any combination of `name`, `sku` and `unit`, and returns 200 with the updated Product.
- [ ] Fields that are not sent keep their values, and the Stock never changes.
- [ ] The given fields follow the same rules as on creation. An invalid field, or a body with none of the three, returns `400 VALIDATION_ERROR`.
- [ ] A SKU of another Product, in any letter case, returns `409 SKU_TAKEN`. Sending the Product's own SKU in another letter case is not an error.
- [ ] A different Unit after the first Movement returns `409 UNIT_LOCKED`. Sending the current Unit is not an error.
- [ ] A rejected request changes none of the fields.
- [ ] An unknown Product returns `404 PRODUCT_NOT_FOUND`.
- [ ] The route returns `401 UNAUTHENTICATED` without a valid Session.
