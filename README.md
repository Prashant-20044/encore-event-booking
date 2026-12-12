# Encore · Event ticket booking

Encore is an event discovery and ticket booking app built for the Incubyte event-booking assessment. It has a REST API, persistent SQLite storage, signed bearer tokens, attendee booking flows, and an admin event calendar.

## Run locally

Requires Node.js 22 or newer. The project uses Node's built-in HTTP and SQLite modules, so no package download is needed.

```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000). The first start creates a local `data/encore.sqlite` database and adds a few sample events. Set `PORT` or `DB_PATH` to use a different port or database file.

### Create an event host account

Public registration always creates an attendee account. To create an administrator, run these commands in PowerShell, using your own email and a unique password of at least 12 characters:

```powershell
$env:ENCORE_ADMIN_EMAIL = "host@example.com"
$env:ENCORE_ADMIN_PASSWORD = "your-unique-password"
npm run admin:create
Remove-Item Env:ENCORE_ADMIN_EMAIL
Remove-Item Env:ENCORE_ADMIN_PASSWORD
```

Sign in with that account to see the host controls. The credentials are read from the environment and are not stored in the repository. For a deployment, also set a long random `JWT_SECRET`; the server refuses to start in production without it. Use HTTPS and a production secret store when deploying.

## Run the tests

```powershell
npm test
```

The API tests use an isolated in-memory SQLite database. They cover authentication and role checks, event search by text/category/date/price, event-code uniqueness, ticket-count validation, seat limits, owner-only cancellation, restoring inventory, and admin event management.

## What is included

- Responsive event listing with search, category, price, and date filters
- Sign-up and sign-in with salted scrypt password hashes and 24-hour HMAC-SHA256 bearer tokens
- Bookings with a stored ticket-price snapshot, total, booking timestamp, and status
- Transactional inventory updates to prevent overselling and duplicate cancellation
- Attendee booking history and cancellation before the event starts
- Admin controls for creating, editing, removing events, and adding seats
- Clear API errors for invalid input, duplicate codes, sold-out events, and access violations

## API routes

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Create an attendee account |
| POST | `/api/auth/login` | Public | Sign in and receive a bearer token |
| GET | `/api/auth/me` | Signed in | Read the current account |
| GET | `/api/events` | Public | List future events |
| GET | `/api/events/search` | Public | Filter future events by `q`, `category`, `minPrice`, `maxPrice`, `startDate`, and `endDate` |
| POST | `/api/events` | Admin | Create an event |
| PUT | `/api/events/:id` | Admin | Update an event |
| DELETE | `/api/events/:id` | Admin | Remove an event from the public calendar while preserving booking history |
| POST | `/api/events/:id/add-seats` | Admin | Increase available seats |
| POST | `/api/events/:id/book` | Signed in | Book a whole number of tickets |
| GET | `/api/bookings/me` | Signed in | View the current attendee's bookings |
| POST | `/api/bookings/:id/cancel` | Booking owner | Cancel before the event starts and return seats |
| GET | `/api/health` | Public | Check service status |

Send protected requests with `Authorization: Bearer <token>`. Event dates must be in the future. Event codes are unique. Cancellation is allowed only for the booking owner and only once.

## Technology note

The assessment names React and Tailwind as frontend requirements. This workspace could not reach the npm package registry (`ENOTFOUND registry.npmjs.org`), so this runnable version uses browser-native JavaScript and CSS with Node's built-in SQLite instead. The screens and API are implemented locally without third-party runtime downloads. React/Tailwind conversion remains the main assessment requirement to complete once package access is available.

## My AI Usage

- **Tool:** ChatGPT Codex.
- **How I used it:** I provided the assessment brief and asked Codex to help build the application. It helped draft the API, SQLite persistence, authentication, booking rules, frontend, automated tests, and setup documentation. I used the brief's requirements as acceptance criteria while reviewing the implementation: role-protected admin actions, unique event codes, whole-number ticket counts, no booking after an event starts, price snapshots, owner-only cancellation, and returning seats exactly once.
- **How I adapted the result:** Package installation could not reach `registry.npmjs.org` (`ENOTFOUND`). I kept the app runnable by using Node's built-in HTTP and SQLite modules and browser-native JavaScript/CSS. This was a practical environment workaround, but it means the React/Tailwind requirements are still outstanding.
- **How I checked it:** I ran the automated API tests against an isolated in-memory database. The tests exercise authentication and roles, search filters, duplicate event codes, invalid ticket counts, inventory limits, booking totals, cancellation ownership, and inventory restoration. I also started the app locally and used the event discovery and booking screens.
- **My review and learning:** I compared the routes and rules with the supplied brief and checked the end-to-end request flow. I need to be able to explain why booking updates inventory and inserts the booking within one transaction, how the signed bearer token is verified, and why cancellation checks both ownership and the event start time before restoring seats.

### Prompting approach

My initial request was brief: I supplied the assessment and asked to build it. The prompts file records the visible user messages from the build and troubleshooting session; it is not a native export of the full AI conversation. I did not use the reconstructed examples below as historical prompts. They show how I would make the next development requests more precise by including constraints and acceptance checks:

> Inspect the existing event-booking code and the assessment requirements. List any unmet requirements and security or data-integrity risks first. Do not change files yet. For each finding, cite the relevant file and propose a minimal fix with a testable acceptance criterion.

> Implement the booking endpoint using the project's existing database layer. Validate that ticket count is a positive integer, reject past events and insufficient inventory, and atomically save the booking price and total while decrementing seats. Add focused tests for success, invalid counts, sold-out events, and rollback behavior. Run the relevant tests and summarize what passed.

> Review the cancellation flow against the rule that only the booking owner can cancel before the event starts, only once, and seats must be returned exactly once. Identify race or transaction issues, then make the smallest safe change and add tests for each rejected case and the successful inventory restoration.

These are **retrospective examples, not verbatim prompts from the session**. They are included as examples of a more structured follow-up workflow, not as evidence that these exact prompts were used. The assessment asks for an exact tool-exported AI history; a native export was not available here, so the prompt record below must not be treated as that export.

The visible user requests used in this session are recorded in [`prompts/original-user-prompts.md`](prompts/original-user-prompts.md).
