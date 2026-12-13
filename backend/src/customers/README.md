# Customer Management scope

This module owns customer profile CRUD, normalized mobile uniqueness, customer search/filtering, status changes, and the read-only customer-history endpoint.

`outstanding_balance` is database-owned and is never accepted from create/update payloads. Credit-payment posting and balance changes from sales, invoices, returns, and payments are intentionally deferred until those Member 2 modules define their transaction boundaries. The history endpoint currently returns an empty result with an integration note rather than inventing sales data.

The module uses the authenticated JWT permission claims `customers.view` and `customers.manage`. The migration in `src/database/migrations/1710000001000-CreateCustomers.ts` is prepared only and must be executed through the approved TypeORM migration process separately.
