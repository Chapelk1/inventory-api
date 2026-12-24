# Inventory API

The inventory system of one small shop. Its warehouse staff use it to keep track of stock.

## Language

**Employee**:
A person who has registered with an email and a password and can log in. Registration is open, so the system does not verify that the person works at the warehouse.
_Avoid_: User, account, worker

**Session**:
A period of access that an Employee gets by registering or logging in. It ends at logout or seven days after it starts, and activity does not extend it.
_Avoid_: Login, token
