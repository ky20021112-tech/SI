# Shah Investments – Client Master & Document Management

One web page that runs in Chrome or Edge. Screens: Client Master, Document Management,
Risk Profile & Review, Clients Management (CRM + leads), Research & Advisory, Change of Broker,
Backup & Settings.

## Two modes
| Mode | When | Where data is saved |
|---|---|---|
| **Online** | `src/config.js` has the Supabase URL and key | Supabase database (Mumbai) + private file storage. Login required. |
| **Demo** | `src/config.js` is empty | Inside the browser on one computer (IndexedDB). Sample data loads on first open. |

## Files
- `src/index.html` – the screens (based on the original demo).
- `src/store.js` – loading, saving, login, documents, backup/restore.
- `src/config.js` – Supabase URL and key (the key is a public "anon/publishable" key; security comes from the database rules).
- `supabase/setup.sql` – creates tables, security rules, staff list, change history and the private `documents` bucket. Safe to run again.
- `vendor/` – Excel library (SheetJS 0.18.5) and Supabase library, so nothing loads from the internet at runtime.
- `build.py` – joins everything into **one file**: `dist/Shah_Investments_Client_Master.html`.

## Build
```
python3 build.py
```

## Security
- Only emails in the `staff` table can read or change anything (row level security on every table and on file storage).
- Every insert, change and delete is recorded in `audit_log` with the user's email.
- Turn **off** "Allow new users to sign up" in Supabase; add staff from Authentication > Users.

## Setup
See `SETUP_GUIDE.md`.
