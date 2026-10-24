# Implementation Prompt: Retailer-Visit-Based RCPA Client

Copy everything below this line into a new session with whoever (or whichever coding agent) is building the client.

---

Build a client app for the RCPA CRM backend that is structured **exactly around the backend's real Retailer Visit, Attendance, and Order systems** — not the legacy Survey Entry system. Full endpoint/schema reference: `docs/RETAILER_VISIT_ATTENDANCE_ORDERS_GUIDE.md` in this repo (read it before writing any networking code). Auth flow (login/refresh/logout/me) is unchanged from `docs/API_INTEGRATION.md` section 2.

## Non-negotiable rules

1. **Every screen is backed by a real endpoint.** No mock data, no placeholder JSON, no "TODO: wire this up later." If a screen needs data that has no endpoint, stop and report the gap — do not invent a fake response shape and move on.
2. **The Visit Template is the form schema.** Fetch the company's default active Visit Template (`GET /api/visit-templates` filtered to `is_default && is_active`, then `GET /api/visit-templates/{id}`) once per session and drive section visibility, field lists, required-ness, GPS strictness, and submission rules from it. Do not hardcode field lists.
3. **Respect the visit lifecycle exactly**: `draft → checked_in → in_progress → submitted`, with `cancelled` reachable per `allow_cancel`. Don't skip check-in just because it's convenient — GPS check-in is how `retailer_distance_meters` and radius enforcement work.
4. **Orders are never created directly.** They appear automatically when a submitted visit has a product row with `retailer_order_qty > 0`. After submit, read `order_reference`/`order_status` off the visit response and show it to the user ("Order placed") — don't build a separate "create order" flow.
5. **Attendance is independent of visits.** One punch-in/punch-out pair per day, unrelated to how many visits are logged that day. Build it as its own home-screen widget, not nested inside the visit flow.
6. **Respect permission gating.** `attendance.view`/`attendance.manage` and `orders.view`/`orders.manage` come back on `/auth/me`'s `permissions` array — hide screens/actions the current user doesn't hold, rather than showing them and letting the API 403.
7. **GPS handling must cover the real states**: `granted`, `denied`, `unavailable`, `prompt`. If denied/unavailable and the template's `manual_override_allowed` is true, require a `location_exception_reason` before letting check-in proceed with degraded location data. Never silently fabricate coordinates.
8. **Scoping is server-side, trust it.** Field staff/managers already get a scoped visit/attendance list from the backend; don't add client-side filtering on top that could hide data an admin should see, or leak data a field rep shouldn't.

## Build order

1. Auth (reuse existing flow) → `/auth/me` → cache permissions.
2. Fetch + cache the default Visit Template.
3. Home screen: attendance punch in/out widget + today's visit list (`GET /retailer-visits?mr_user_id=<self>&visit_date_from=<today>`).
4. Visit creation → check-in → dynamic section/field rendering from the template → product/competitor/doctor-reference/prescription rows → check-out (if required) → submit → show order confirmation if one was created.
5. Orders screen (only for roles with `orders.view`): list, detail, status-advance action (only if `orders.manage`).
6. Attendance history screen (self-service `GET /attendance/me`) and, for managers/admins, the team view (`GET /attendance`, `GET /attendance/summary`).

## Definition of done

- Every field the Visit Template marks `required` is enforced client-side before allowing submit, matching the backend's own submission-requirement checks (so the user sees the error before the round-trip, not just after a 422).
- A visit created, checked in, filled with a product order line, and submitted actually produces a visible Order on the Orders screen (if the user's role can see it) — verified against a real backend, not mocked.
- Attendance punch-in/out reflects real GPS state handling, including the denied/manual-override path.
- No endpoint is called that isn't listed in `docs/RETAILER_VISIT_ATTENDANCE_ORDERS_GUIDE.md` or `docs/API_INTEGRATION.md`.
