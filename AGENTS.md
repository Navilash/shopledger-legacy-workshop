# Repository Guidelines

## Project Structure

ShopLedger is a Node.js and Express app for retail and wholesale billing, inventory, and Khata (customer credit). `server.js` serves `public/`, mounts the four routers in `routes/` under `/api`, and serves printable invoices. Keep HTTP handling in the routers and business logic in `lib/`. The browser UI uses plain HTML, CSS, and JavaScript in `public/`. Shop settings, GST rates, and coupons live in `config.js`. The app reads and rewrites `data/db.json` for orders, stock, customer accounts, settlements, and audit entries. See `docs/architecture.png` for the module layout.

## Local Development

- `npm install` installs Express and body-parser. The repository has no lockfile.
- `npm start` runs `node server.js`. Open `http://localhost:3000` or use the configured `PORT`.
- `npm test` is a placeholder that exits with an error. There is no build step.

## Coding Style

Match the surrounding JavaScript. Use two-space indentation, single-quoted strings, semicolons, and camelCase names such as `computeTotals`. Server modules use CommonJS (`require` and `exports`). Use lowercase filenames that describe their domain, such as `routes/customers.js`. Keep browser changes compatible with the existing vanilla JavaScript UI. No formatter or linter is configured.

## Testing

There is no configured test framework or coverage target. For write-path checks, run a disposable copy of the app so orders, cancellations, and settlements do not modify your working database. Verify the relevant API response and persisted state. For pricing changes, compare the cart preview, saved order, and printed invoice, including coupon discounts and GST. For inventory or Khata changes, check both placement and cancellation.

## Commits and Pull Requests

Recent commits use short, lowercase subjects, for example `customer khata credit ledger and order cancellation`. Keep commits focused. In the pull request, explain the behavior change and how you verified it. Link the issue when available and include screenshots for visible UI changes. Flag changes to stored data, stock, ledger balances, or invoice totals.
