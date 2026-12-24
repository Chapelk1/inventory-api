# Database-backed sessions instead of JWT

An Employee is authenticated by a random token in a cookie, and the matching Session is stored in the database, which holds only the token's hash. We chose this over self-contained tokens such as JWT because deleting the Session revokes access at once, while a JWT stays valid until it expires unless we also keep a revocation list. The cost is a database read on every authenticated request, which is negligible with a local SQLite file.
