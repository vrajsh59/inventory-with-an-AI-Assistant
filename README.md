# PulseStock — Multi-Tenant Real-Time Inventory Platform with AI Assistant

A full-stack MERN application built with **React**, **Node.js / Express**, **MongoDB (Mongoose)**, **Socket.io**, **Recharts**, and **Google Gemini API** (`@google/genai`).

---

## 1. Setup and Run Instructions (< 5 Minutes)

### Prerequisites
- **Node.js** >= 20
- **MongoDB** running locally on `mongodb://127.0.0.1:27017` (or MongoDB Atlas URI)

### Local Quickstart
```bash
# 1. Install root, server, and client dependencies
npm run install:all

# 2. Configure environment variables
cp .env.example .env
# Edit .env if you have a GEMINI_API_KEY or custom MONGO_URI.
# Note: If GEMINI_API_KEY is left blank, the app automatically uses MockAiClient behind the exact same interface.

# 3. Seed demo organizations, users, products, and 6 days of audit history
npm run seed

# 4. Run backend (http://localhost:5000) and frontend (http://localhost:5173) concurrently
npm run dev
```

### Run Automated Tests
```bash
npm test
```
Tests cover:
- Parallel stock-decrement concurrency (25 simultaneous requests against stock=5 → never goes negative, exact linearized audit log)
- Multi-tenant data isolation (Org A cannot read, modify, export, or query Org B data)
- JWT authentication & Admin vs. Staff RBAC
- Whitelisted AI intent validation & prompt-injection rejection
- Socket.io JWT handshake auth & per-organization room isolation

### Optional Docker Setup
```bash
docker compose up --build
```
Then open `http://localhost:8080`. (You can seed the containerized DB with `docker compose exec server npm run seed`.)

---

## 2. Demo Logins

All seeded accounts share the password: `Password123!`

| Organization | Role | Email | Password |
|---|---|---|---|
| **Acme Hardware Co.** | Admin | `admin@acme.demo` | `Password123!` |
| **Acme Hardware Co.** | Staff | `staff@acme.demo` | `Password123!` |
| **Globex Medical Supply** | Admin | `admin@globex.demo` | `Password123!` |
| **Globex Medical Supply** | Staff | `staff@globex.demo` | `Password123!` |

One-click demo login buttons are also available directly on the sign-in screen.

---

## 3. Architecture & Core Guarantees

### How Overselling (Negative Stock) Is Prevented
Stock adjustments (`POST /api/products/:id/adjust`) never perform a read-then-write in JavaScript. Instead, [`adjustProductStock`](server/src/services/stockService.js) executes a **single-document atomic conditional update** in MongoDB:
- For `type: "out"`:
  ```js
  Product.findOneAndUpdate(
    { _id: productId, organizationId, stock: { $gte: quantity } },
    { $inc: { stock: -quantity } },
    { new: true }
  )
  ```
- MongoDB serializes concurrent writes on the same document via WiredTiger document-level locks. Only requests whose decrement still satisfies `stock >= quantity` at the exact moment of write succeed; all others receive `null` and return HTTP `409 Conflict`.
- `beforeStock` and `afterStock` in `AuditLog` are computed directly from the returned post-update `updatedProduct.stock` (`afterStock + quantity` for `out`, `afterStock - quantity` for `in`), guaranteeing linearized, accurate audit records under concurrency.
- Additionally, `PATCH /api/products/:id` excludes `stock` so no caller can bypass the atomic adjustment + audit log path.

### How Tenants Are Isolated
- Every `User`, `Product`, and `AuditLog` document stores a required, indexed `organizationId`.
- `Product` uses a compound unique index `{ organizationId: 1, sku: 1 }`, allowing different organizations to maintain identical SKUs without colliding.
- On every protected HTTP request, [`requireAuth`](server/src/middleware/auth.js) verifies the Bearer JWT, loads the authoritative `User` record from MongoDB, and attaches `req.user.organizationId`. Request bodies, query strings, or URL params are **never** trusted for tenant identity.
- Every Mongoose `find`, `findOneAndUpdate`, `findOneAndDelete`, `aggregate`, and `cursor` query filters explicitly by `organizationId: req.user.organizationId`. Cross-tenant ID lookups return `404` so callers cannot even probe whether a resource ID exists in another tenant.
- Socket.io connections authenticate during the handshake via [`initSocketServer`](server/src/services/socketService.js) and automatically join `org:<organizationId>`. Clients cannot join arbitrary rooms, and broadcasts (`stock:updated`, `alert:low_stock`, `product:*`) only target `io.to("org:" + organizationId)`.

### How the AI Assistant Is Kept Safe
The AI assistant ([`aiService.js`](server/src/services/aiService.js)) follows a strict two-stage **Intent-Routing** pattern:
1. **Structured Intent Extraction**: The user question is sent to `GeminiAiClient` (`@google/genai` using `gemini-4-hydrogen` with JSON-schema `response_format`) — or `MockAiClient` behind the same `AiModelClient` interface when `GEMINI_API_KEY` is absent — which returns only `{ operation, filters }`.
2. **Zod Whitelist Validation**: `StructuredIntentSchema` strictly validates `operation` against an allowlist (`GET_LOW_STOCK_PRODUCTS`, `GET_RECENT_STOCK_CHANGES`, `GET_INVENTORY_SUMMARY`, `SEARCH_PRODUCTS`, `GET_TOP_MOVERS`, `UNSUPPORTED`) and validates/bounds all filter fields (`.strict()`, integers clamped, regex characters escaped).
3. **Prebuilt Org-Scoped Execution**: Only prebuilt Mongoose queries/aggregations run, always scoped by `req.user.organizationId`. The AI model has **zero database access**, and its output is **never** executed as a raw query.
4. **Grounded Synthesis**: Only the verified query results from the caller's organization are passed back to synthesize the final natural-language answer.

> **Gemini API Key Note**: This project includes both `GeminiAiClient` (`@google/genai`) and `MockAiClient` behind the same interface. When `GEMINI_API_KEY` is not set (or `AI_PROVIDER=mock`), `MockAiClient` handles intent extraction and answer formatting deterministically so the app works out-of-the-box without a key.

---

## 4. What I Would Improve With More Time

1. **Multi-Document Replica Set Transactions + Outbox**: Wrap the atomic `Product` update and `AuditLog` creation in a MongoDB session/transaction (requires a replica set rather than standalone `mongod`) so a process crash between the two writes can never leave a stock change without its audit record.
2. **Refresh Token Rotation with `httpOnly` Cookies**: Move from a single 7-day Bearer JWT to short-lived access tokens (15m) + rotating `httpOnly` refresh tokens with revocation tracking.
3. **Event Sequence Numbers for Reconnect Replay**: Attach monotonic per-organization sequence IDs to socket events so reconnecting clients can replay exact missed deltas rather than re-fetching current snapshots.
4. **Background Alert Digests & Low-Stock Threshold Debouncing**: Add a BullMQ/cron worker for scheduled low-stock email summaries and prevent duplicate alert toasts when an already-low product has minor follow-up adjustments.
