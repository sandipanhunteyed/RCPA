# Retailer Visit / Attendance / Orders API Guide

This document supersedes the "Survey Entries" workflow described in `API_INTEGRATION.md`
for any **new** client (mobile or web). The Survey Entries module documented there is the
**legacy** field-capture system. The current, actively-developed field workflow is the
**Retailer Visit** system below, together with the **Attendance** and **Orders** modules
that hang off it. All three are real, implemented, and already used by the Next.js web
frontend — nothing in this document is aspirational.

Source reviewed:
- `backend/app/api/routers/retailer_visits.py`, `retailer_visit_children.py`, `visit_templates.py`
- `backend/app/api/routers/attendance.py`, `orders.py`
- `backend/app/schemas/retailer_visit.py`, `visit_template.py`, `attendance.py`, `order.py`
- `backend/app/services/retailer_visit_service.py`, `attendance_service.py`, `order_service.py`

Auth, base URL, pagination envelope, and error formats are identical to `API_INTEGRATION.md`
sections 1–3 — not repeated here.

---

## 1. Why this replaces Survey Entries for new clients

| | Legacy Survey Entries | Retailer Visit (current) |
|---|---|---|
| Unit of work | One flat form per product | One Visit per retailer per day, with GPS check-in/out and multiple observation types |
| Structure | Static field list per template | Configurable **Visit Template** with sections, dynamic fields, GPS rules, submission rules |
| GPS | Two loose lat/lng fields | First-class check-in/check-out with accuracy, source, permission state, distance-from-retailer |
| Downstream effects | None | Auto-creates an **Order** when a product line has an order quantity; feeds **Attendance** reports |
| Status model | draft / submitted / approved / rejected | draft / checked_in / in_progress / submitted / cancelled |

Build new clients against Retailer Visits, not Survey Entries.

---

## 2. Visit Templates (configuration the client must read before rendering a visit form)

A company has exactly one **default + active** Visit Template at a time. The client must
fetch it before showing the visit form, because it drives which sections/fields appear,
GPS strictness, and what's required to submit.

### GET /api/visit-templates?is_default=true&size=1 (or filter client-side)
- Auth required: Yes (any authenticated user)
- Response: `Page[VisitTemplateSummary]` — filter for `is_default && is_active` client-side if no server filter is used.

### GET /api/visit-templates/{template_id}
- Auth required: Yes
- Response: `VisitTemplateDetailRead`, including:
  - `gps_required`, `checkin_required`, `checkout_required`, `allowed_radius`, `radius_behavior` ("warn" | "block"), `minimum_accuracy`
  - `require_visit_outcome`, `require_product`, `require_doctor_reference`, `require_prescription`
  - `draft_enabled`, `auto_start_after_checkin`, `allow_cancel`, `allow_duplicate_visit_same_day`
  - `role_visibility`: per-action role gating (`edit`, `approve`, `cancel`, `submit`, etc.)
  - `sections[]`: ordered, each with `fields[]` (dynamic field config: key, label, type, required, visible, options_source)
  - `active_products[]`: `{id, product_id, product_name}` — **only these products** may be logged in a Product Observation row
- Notes: A mobile client should treat this as its form schema. Do not hardcode field lists.

---

## 3. Retailer Visit lifecycle

Statuses: `draft` → `checked_in` → `in_progress` → `submitted`, with `cancelled` reachable
from any non-terminal state (if `allow_cancel`).

### POST /api/retailer-visits
- Auth required: Yes (field staff creates their own; admin/manager may create for others via `mr_user_id`)
- Request (`RetailerVisitCreate`):
```json
{
  "retailer_id": "uuid",
  "territory_id": "uuid",
  "beat_id": "uuid or null",
  "mr_user_id": "uuid or null (defaults to caller)",
  "visit_date": "2026-07-30",
  "contact_person": "string or null",
  "visit_purpose": "string or null",
  "remarks": "string or null",
  "custom_values": {}
}
```
- Response: `RetailerVisitDetailRead` (status `draft`)
- Notes: `territory_id` must match the retailer's own assigned territory or the request is rejected with 422.

### GET /api/retailer-visits
- Query params: `status`, `retailer_id`, `territory_id`, `beat_id`, `mr_user_id`, `visit_date_from`, `visit_date_to`, `search`, `page`, `size` (max 200)
- Scoping: field staff/manager see only their own/team's visits (`visible_user_ids`); admin/super_admin see the whole company unrestricted.
- Response items include denormalized `retailer_name`, `territory_name`, `beat_name`, `mr_name` — no client-side master lookups needed to render a list row.

### GET /api/retailer-visits/{visit_id}
- Response: `RetailerVisitDetailRead` — full detail including GPS check-in/out fields, `products[]`, `competitors[]`, `doctor_references[]`, `prescriptions[]`, and (if an Order was auto-created) `order_reference` + `order_status`.

### PATCH /api/retailer-visits/{visit_id}
- Body: `RetailerVisitUpdate` (partial: `visit_date`, `contact_person`, `visit_purpose`, `remarks`, `custom_values`)
- Only allowed while the visit is editable (not submitted/cancelled), subject to `role_visibility.edit`.

### POST /api/retailer-visits/{visit_id}/check-in
- Request (`VisitCheckInRequest`):
```json
{
  "latitude": 12.9352,
  "longitude": 77.6146,
  "accuracy_meters": 12.5,
  "location_source": "gps",
  "permission_state": "granted",
  "heading": null,
  "speed": null,
  "altitude": null,
  "location_exception_reason": null
}
```
  - `location_source`: `"gps" | "network" | "manual" | "imported" | "admin_corrected"`
  - `permission_state`: `"granted" | "denied" | "unavailable" | "prompt"`
  - `location_exception_reason`: required if GPS was denied/unavailable and the template still allows a manual override (`manual_override_allowed`).
- Response: `VisitCheckInResponse` (= full visit detail). Sets status to `checked_in`, computes `retailer_distance_meters` against the retailer's verified location if one exists, and enforces `allowed_radius`/`radius_behavior` (warns or blocks per template config).

### POST /api/retailer-visits/{visit_id}/start
- No body. Moves `checked_in` → `in_progress`. Skip this call if the template has `auto_start_after_checkin: true` (check-in already advances the status).

### Adding observations (all four follow the identical pattern)
- `POST /api/retailer-visits/{visit_id}/products`
- `POST /api/retailer-visits/{visit_id}/competitors`
- `POST /api/retailer-visits/{visit_id}/doctor-references`
- `POST /api/retailer-visits/{visit_id}/prescriptions`
- Each also supports `PATCH .../{row_id}` and `DELETE .../{row_id}`.
- Only rows for products in the template's `active_products` list are meaningful for Product Observations — the client should restrict the product picker to that list.

Product Observation body (`RetailerVisitProductCreate`):
```json
{
  "product_id": "uuid",
  "stock_available": true,
  "current_stock_qty": 12,
  "monthly_sale_qty": 40,
  "purchase_qty": 0,
  "retailer_order_qty": 25,
  "estimated_prescription_count": 15,
  "mrp": 145.50,
  "ptr": 130.00,
  "pts": 125.00,
  "scheme": "10+1",
  "availability_status": "in_stock",
  "observation": "free text",
  "custom_values": {}
}
```
> **Order auto-creation**: on submit, any product row with `retailer_order_qty > 0` gets rolled into a single auto-created Order for the visit (see section 5). This is automatic — the client never calls an "create order" endpoint directly.

Doctor Reference body (`RetailerVisitDoctorReferenceCreate`):
```json
{
  "doctor_id": "uuid",
  "practice_location_id": "uuid or null",
  "relationship_type": "string or null",
  "retailer_feedback": "string or null",
  "remarks": "string or null",
  "custom_values": {}
}
```

### POST /api/retailer-visits/{visit_id}/check-out (optional, only if `checkout_required`)
- Same shape as check-in (`VisitCheckOutRequest`, no `location_exception_reason`).

### POST /api/retailer-visits/{visit_id}/submit
- No body. Validates the template's submission requirements (`require_product`, `require_doctor_reference`, `require_prescription`, `require_visit_outcome`, GPS check-in if required) before allowing it. Response: `VisitSubmitResponse` (full visit detail, status now `submitted`, `order_reference`/`order_status` populated if an order was created).

### POST /api/retailer-visits/{visit_id}/cancel
- Request: `{ "reason": "string, required" }`. Only allowed if `allow_cancel` and status is non-terminal.

### GET /api/retailer-visits/{visit_id}/audit
- Read-only change history for the visit (same shape as the generic master audit endpoints).

---

## 4. Attendance

Independent of Retailer Visits — a Medical Representative punches in/out once per day
regardless of how many visits they log.

### POST /api/attendance/punch-in
- Auth required: Yes (self-service, no special permission)
- Request: same GPS shape as visit check-in minus `location_exception_reason`:
```json
{ "latitude": 12.9352, "longitude": 77.6146, "accuracy_meters": 12.5, "location_source": "gps", "permission_state": "granted" }
```
- Response: `AttendanceRead`. Fails with 422 if already punched in today. Sets `is_late` if punched in after 10:00 local (Asia/Kolkata).

### POST /api/attendance/punch-out
- Same GPS body shape. Fails with 422 if not punched in yet, or already punched out. Computes `total_hours`; status becomes `half_day` if under 4 hours, else `present`.

### GET /api/attendance/me
- Query: `date_from`, `date_to`, `page`, `size` (default 31, max 200)
- Self-service, no permission needed. Returns the caller's own attendance history.

### GET /api/attendance (admin/manager)
- Requires permission `attendance.view`
- Query: `user_id`, `territory_id`, `status`, `date_from`, `date_to`, `page`, `size`
- Scoped: manager sees their team, admin/super_admin see the whole company. Items include denormalized `user_name`/`marked_by_name`.

### GET /api/attendance/summary?date=YYYY-MM-DD (admin/manager)
- Requires `attendance.view`. Response: `{ date, present, half_day, on_leave, absent, late, scoped_employees }` — a single day's aggregate for whoever is in scope.

### POST /api/attendance/mark (admin/manager correction, e.g. marking leave)
- Requires `attendance.manage`
- Request: `{ "user_id": "uuid", "attendance_date": "2026-07-30", "status": "present|absent|half_day|on_leave", "remarks": "string or null" }`

---

## 5. Orders (read + fulfillment status only — creation is automatic)

Orders are never created directly by a client. They're auto-created server-side when a
Retailer Visit is submitted with at least one product line carrying `retailer_order_qty > 0`.
The client's job is to **display** them and, for whoever fulfills orders, **advance their status**.

Status flow: `pending` → `confirmed` → `dispatched` → `delivered` (or `cancelled` from `pending`/`confirmed`). No other transition is valid; the backend rejects illegal jumps with 422.

### GET /api/orders
- Requires `orders.view`
- Query: `status`, `retailer_id`, `territory_id`, `mr_user_id`, `date_from`, `date_to`, `search`, `page`, `size`
- Items include denormalized `retailer_name`, `territory_name`, `beat_name`, `mr_name`, `total_amount`.

### GET /api/orders/{order_id}
- Requires `orders.view`. Response: `OrderDetailRead` — adds `items[]` (`product_id`, `product_name`, `quantity`, `unit_price`, `line_amount`), `remarks`, and timestamps for each status transition (`confirmed_at`, `dispatched_at`, `delivered_at`, `cancelled_at`).

### POST /api/orders/{order_id}/status
- Requires `orders.manage`
- Request: `{ "status": "confirmed|dispatched|delivered|cancelled", "remarks": "string or null" }`
- Response: `OrderDetailRead`. 422 if the transition isn't in the allowed set above.

---

## 6. Permission summary for these three modules

| Action | Permission code | Typical holders |
|---|---|---|
| Create/view own visits, check-in/out, submit | none (ownership-based) | field_staff, manager, admin |
| View all visits company-wide | none (role-based: admin/super_admin unrestricted; manager/field_staff scoped) | — |
| Punch in/out, view own attendance | none (self-service) | everyone |
| View team/company attendance list + summary | `attendance.view` | manager, admin, super_admin |
| Correct/mark attendance | `attendance.manage` | admin, super_admin |
| View orders | `orders.view` | manager, admin, super_admin |
| Change order status | `orders.manage` | admin, super_admin |

---

## 7. Implementation checklist for a new client (mobile or otherwise)

1. Auth: reuse `API_INTEGRATION.md` section 2 unchanged (login, refresh rotation, `/auth/me`).
2. On app start (for field staff): fetch the default active Visit Template once and cache it for the session — it is the form schema.
3. Home/dashboard: show today's attendance state (call `GET /attendance/me?date_from=today&date_to=today`) and a punch in/out button.
4. Visit list: `GET /retailer-visits?mr_user_id=<self>&visit_date_from=today` for "today's visits"; a full history view drops the date filter.
5. Visit creation flow: retailer picker (typeahead via `GET /retailers?search=`) → territory auto-fills from the retailer → create draft → check-in (request GPS permission first; fall back to manual reason if denied and the template allows it) → render sections/fields from the template → let the user add product/competitor/doctor/prescription rows → check-out if required → submit.
6. After submit, surface the returned `order_reference`/`order_status` prominently if present ("Order placed") — this is the MR's only signal that their product-order lines became a real order.
7. Orders screen (for roles with `orders.view`): list + detail, with a status-advance action gated behind `orders.manage`.
8. Never invent endpoints for things this document doesn't list (e.g. there is no "create order" or "delete visit" endpoint) — if a screen needs one, that's a gap to flag, not to work around.
