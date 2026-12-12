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
- **How I used it:** I supplied the assessment brief, asked for an implementation, and used Codex to draft the API, persistence layer, user interface, tests, setup guide, and project structure. The implementation was adjusted to use built-in Node modules after package installation failed in this environment.
- **Reflection:** AI helped produce a first working end-to-end version quickly. I reviewed the API rules against the brief and ran the automated tests. I should be able to explain the booking transaction, token verification, inventory updates, cancellation checks, and the frontend request flow.

The visible user requests used in this session are recorded in [`prompts/original-user-prompts.md`](prompts/original-user-prompts.md). The assessment asks for exact tool-exported chat history; a native export was not available in this environment, so this file is not represented as a complete tool export.
