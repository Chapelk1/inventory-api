# Stock tracking

**Status:** ready-for-agent

## Problem Statement

The warehouse staff of the shop can register and log in, but the system does not yet hold anything about the goods. An Employee cannot see what the warehouse has now, cannot record what enters or leaves it, and cannot find out later who recorded a change.

## Solution

An Employee keeps a list of Products, each with a name, a SKU and a Unit. Goods enter the warehouse through a Receipt and leave it through a Withdrawal. The system shows the current Stock of every Product and the history of Movements of one Product, with the Employee who recorded each of them. It rejects a Withdrawal that is larger than the Stock, and it recognises a Movement that the client sends again after a network failure.

## User Stories

### Products

1. As an Employee, I want to create a Product with a name, a SKU and a Unit, so that I can record its Movements.
2. As an Employee, I want a new Product to start with a Stock of zero, so that all Stock comes from recorded Movements.
3. As an Employee, I want to enter goods that are already in the warehouse as an ordinary Receipt, so that the initial Stock also has an author and a time.
4. As an Employee, I want to type a SKU in any letter case and with surrounding spaces, so that I do not create a second Product by accident.
5. As an Employee, I want the system to always show a SKU in upper case, so that it looks the same everywhere.
6. As an Employee, I want a clear error when a SKU is already taken, so that I can find the existing Product or choose another SKU.
7. As an Employee, I want two Products to be able to have the same name, so that I can keep variants that differ only in SKU.
8. As an Employee, I want to choose the Unit from a fixed list, so that one Unit is not written in several ways.
9. As an Employee, I want to change the name of a Product, so that I can correct a typing mistake.
10. As an Employee, I want to change the SKU of a Product, so that I can correct a wrong code.
11. As an Employee, I want to change the Unit of a Product that has no Movements, so that I can correct a mistake made when creating it.
12. As an Employee, I want the Unit to be locked after the first Movement, so that recorded quantities keep their meaning.
13. As an Employee, I want an edit that is partly invalid to change nothing, so that a Product is never half updated.
14. As an Employee, I want a clear error when a name, SKU or Unit is missing or invalid, so that I know what to correct.

### Movements

15. As an Employee, I want to record a Receipt of a Product, so that its Stock grows by the received quantity.
16. As an Employee, I want to record a Withdrawal of a Product, so that its Stock falls by the quantity taken.
17. As an Employee, I want to use a Withdrawal for any reason, such as sale, damage or loss, so that every departure of goods is recorded in the same way.
18. As an Employee, I want to withdraw the whole Stock, so that a Product can reach zero.
19. As an Employee, I want a Withdrawal larger than the Stock to be rejected as a whole, so that the Stock never becomes negative.
20. As an Employee, I want the rejection to tell me the available quantity, so that I can correct the Withdrawal.
21. As an Employee, I want two simultaneous Withdrawals to never take more than the Stock together, so that the Stock stays correct when several of us work at once.
22. As an Employee, I want to add an optional note to a Movement, so that I can explain damage or a correction.
23. As an Employee, I want to correct a mistake by recording an opposite Movement, so that the history stays complete.
24. As an Employee, I want recorded Movements to be impossible to change or delete, so that I can trust the history.
25. As an Employee, I want the server to set the time and the author of a Movement, so that nobody can record it in the past or in another person's name.
26. As an Employee, I want an invalid quantity to be rejected, so that a typing mistake does not reach the Stock.

### Repeated requests

27. As an Employee, I want a Movement that my client sends again after a network failure to be recorded once, so that the Stock is not changed twice.
28. As an Employee, I want a repeated Withdrawal to succeed even if the first one emptied the Stock, so that I do not see a false error.
29. As a client developer, I want a request without an idempotency key to be rejected, so that the protection cannot be missing without notice.
30. As a client developer, I want a reused key with different data to be rejected, so that a client bug does not hide a Movement.
31. As a client developer, I want a rejected request not to use up its key, so that I can correct the request and send it again.
32. As an Employee, I want to record two identical Movements on purpose, so that two equal deliveries both count.

### Viewing

33. As an Employee, I want to see all Products with their current Stock in one list, so that I know what the warehouse has.
34. As an Employee, I want Products with zero Stock to be in the list, so that I see what has run out.
35. As an Employee, I want the list sorted by name, so that I can find a Product quickly.
36. As an Employee, I want to see one Product with its Stock, so that I can check it without loading the whole list.
37. As an Employee, I want to see the history of Movements of one Product, newest first, so that I can follow what happened to it.
38. As an Employee, I want each Movement to show its type, quantity, note, time and author, so that I know who recorded what.
39. As an Employee, I want to read a long history page by page, so that it loads quickly.
40. As an Employee, I want new Movements not to shift the pages that I am reading, so that I do not see a Movement twice or miss one.
41. As an Employee, I want a clear error for a Product that does not exist, so that I do not confuse it with an empty history.

### Access

42. As an Employee, I want to do all of the above with my Session, so that I need no extra permission.
43. As the shop owner, I want a request without a valid Session to be rejected, so that people who have not logged in cannot see or change the Stock.

## Implementation Decisions

### Modules

- New route handlers for Products and Movements follow the pattern of the existing ones: a factory receives the database and returns the handler, and it reports expected failures with the existing API error type.
- All new routes are registered below the authentication check. The JSON body is parsed after authentication, as on other protected routes.
- No new dependency is needed.

### Schema

- A products table holds an id that is never reused, name, SKU (unique), Unit, Stock and creation time. Check constraints reject a negative Stock and an unknown Unit.
- A movements table holds an id that is never reused, the Product, the Employee, type (`receipt` or `withdrawal`), a positive quantity, an optional note, the idempotency key and the time of recording.
- The pair of Employee and idempotency key is unique. An index supports reading the history of one Product by descending id.
- Foreign keys from a Movement do not cascade: a Product or an Employee with Movements cannot be deleted from the database, because every Movement must keep its author. No route deletes either of them.
- The change is a new migration. Existing tables stay as they are.

### Stock

- As ADR 0003 records, Movements are immutable and the Stock is stored with the Product.
- One synchronous transaction checks the idempotency key and the Stock, inserts the Movement and updates the Stock. Nothing else writes the Stock.

### Fields

- Lengths are counted in code points after trimming, as for passwords.
- `name`: required, 1 to 200 characters. It does not have to be unique.
- `sku`: required, 1 to 64 characters. It is trimmed and converted to upper case in application code, because the upper-case function of SQLite covers only ASCII. The unique constraint decides conflicts.
- `unit`: required, one of `pcs`, `pack`, `box`, `pair`.
- `quantity`: required, a JSON integer from 1 to 1,000,000. A numeric string is invalid.
- `note`: optional, at most 500 characters. A missing, null or blank note is stored and returned as null.
- Unknown body fields are ignored, so a client cannot set the Stock, the author or the time.

### API contract

A Product is returned as `id`, `name`, `sku`, `unit`, `stock`. A Movement is returned as `id`, `productId`, `type`, `quantity`, `note`, `recordedAt` (ISO 8601, UTC) and `recordedBy` with the `id` and `email` of the Employee.

| Route | Success |
| --- | --- |
| `POST /products` | 201 with the Product |
| `GET /products` | 200 with `products`, all of them |
| `GET /products/:id` | 200 with the Product |
| `PATCH /products/:id` | 200 with the Product |
| `POST /products/:id/receipts` | 201 with the Movement |
| `POST /products/:id/withdrawals` | 201 with the Movement |
| `GET /products/:id/movements` | 200 with `movements` and `nextBefore` |

- The Product list is sorted by name in Ukrainian alphabetical order without regard to letter case, then by id. The sorting happens in application code, because SQLite compares Cyrillic text by code point.
- `PATCH` accepts any combination of `name`, `sku` and `unit`, and at least one of them is required. It changes all given fields or none. Sending the current Unit of a Product that has Movements is not an error.
- The history is sorted by descending id. `limit` is an integer from 1 to 100 and defaults to 50. `before` is a positive integer, and only Movements with a smaller id are returned. `nextBefore` is the value for the next page, or null when there are no more Movements.

### Idempotency

- Both Movement routes require the `Idempotency-Key` header, 1 to 255 characters after trimming.
- A key belongs to one Employee and is kept with the Movement without expiry.
- A repeated key with the same Product, type, quantity and note (compared after normalisation) returns the original Movement with the same status and body, and writes nothing. This check comes before the Stock check.
- A repeated key with any of these different is a conflict.
- A rejected request stores nothing, so its key stays free.

### Errors

All errors use the existing error body.

| Status and code | Case |
| --- | --- |
| `400 VALIDATION_ERROR` | invalid body, query parameter or idempotency key |
| `401 UNAUTHENTICATED` | no valid Session |
| `404 PRODUCT_NOT_FOUND` | the Product does not exist, or the id in the path is not a positive integer |
| `409 SKU_TAKEN` | another Product has this SKU |
| `409 UNIT_LOCKED` | the Unit would change after the first Movement |
| `409 INSUFFICIENT_STOCK` | the Withdrawal is larger than the Stock; the message gives the available quantity |
| `409 IDEMPOTENCY_KEY_REUSED` | the key was used for a different Movement |

## Testing Decisions

- A good test checks what a client can observe: the status, the response body and the result of later requests. It does not depend on how handlers are divided or how queries are written.
- There is one seam, and it already exists: HTTP requests to the whole application over an in-memory database. All routes of this feature are tested through it. The existing tests of registration, login and logout are the prior art, including their helpers for registering an Employee and faking the date.
- Tests may read or write the database directly only for what HTTP cannot show, as the existing tests do: that the stored Stock equals the sum of the Movements, and that the database itself rejects a negative Stock.
- The tests must cover at least:
  - each error in the table above, and that a rejected request changes neither the Stock nor the history;
  - the limits of every field, on both sides;
  - a SKU conflict in another letter case, including Cyrillic, on creation and on edit;
  - a Withdrawal of the whole Stock, and one of a single unit more;
  - simultaneous Withdrawals that together exceed the Stock;
  - a repeated Receipt, a repeated Withdrawal that emptied the Stock, a reused key with different data, the same key from two Employees, and a key used again after a rejection;
  - authors of Movements recorded by different Employees;
  - paging through a history while new Movements are recorded;
  - rejection of every new route without a valid Session.

## Out of Scope

- Deleting or archiving Products.
- Changing or deleting Movements.
- Documents with several Products, such as a delivery note.
- Several warehouses, storage locations and transfers.
- Fractional quantities and conversion between Units.
- Movements dated in the past.
- Prices, suppliers, customers and structured reasons for a Withdrawal.
- Search, filters and paging in the Product list.
- Roles, permissions and restricted registration.
- A user interface.

## Further Notes

- Registration is open, so anyone who can reach the API can register and change the Stock. This is acceptable only while the API is not reachable from outside the shop. Otherwise registration should be restricted in a separate feature.
- The idempotency key protects only against a repeated request with the same key. If an Employee fills in the form again, the client creates a new key and a new Movement is recorded.
- Goods that are kept both in boxes and in pieces are two Products with different SKUs.
