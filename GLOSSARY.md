# Inventory API

The inventory system of one small shop. Its warehouse staff use it to keep track of stock.

## Language

**Employee**:
A person who has registered with an email and a password and can log in. Registration is open, so the system does not verify that the person works at the warehouse.
_Avoid_: User, account, worker

**Session**:
A period of access that an Employee gets by registering or logging in. It ends at logout or seven days after it starts, and activity does not extend it.
_Avoid_: Login, token

**Product**:
A kind of goods that the warehouse keeps, identified by its SKU and counted in whole numbers of its Unit.
_Avoid_: Item, article, goods

**Unit**:
What one of a Product is when it is counted: a piece, a pack, a box or a pair. Units are not converted into each other, and a Product keeps its Unit after its first Movement.
_Avoid_: Measure, unit of measure, packaging

**SKU**:
The code that an Employee gives to a Product. It is unique among all Products, regardless of letter case.
_Avoid_: Article number, product code, barcode

**Movement**:
A permanent record that a quantity of one Product entered or left the warehouse, and of the Employee who recorded it. It is either a Receipt or a Withdrawal, and a mistake is corrected by recording an opposite Movement.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A Movement that brings a Product into the warehouse.
_Avoid_: Delivery, arrival, purchase

**Withdrawal**:
A Movement that takes a Product out of the warehouse for any reason, such as sale, damage or loss.
_Avoid_: Write-off, issue, sale

**Stock**:
The quantity of a Product that is in the warehouse now. It is never negative.
_Avoid_: Balance, inventory, remainder
