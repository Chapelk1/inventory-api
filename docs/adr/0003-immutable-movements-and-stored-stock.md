# Immutable Movements with a stored Stock

A Movement is never changed or deleted, and a mistake is corrected by recording an opposite Movement, so the history always shows who recorded what. Each Product also stores its Stock as a number, although the same value is the sum of its Movements. We chose this over calculating the Stock on every read because reads stay simple and do not slow down as the history grows.

## Consequences

- The Stock and the Movements can drift apart, so the Stock changes only in the same transaction that records a Movement. No other code may write it, and editing a Product does not touch it.
- The database itself rejects a negative Stock with a check constraint, in addition to the check in the code.
