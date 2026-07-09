# Medical RCPA Backend API Integration Guide

This document describes the current FastAPI backend as implemented in the existing codebase.

Source reviewed:
- `backend/app/main.py`
- `backend/app/api/routers/*`
- `backend/app/schemas/*`
- `backend/app/services/*`
- `backend/app/core/*`
- `backend/app/repositories/*`

Scope:
- Useful for Next.js web frontend
- Useful for Flutter mobile app
- Useful for future API developers

This document does not propose code changes. Where behavior is unclear or not ideal, it is marked as `Needs verification` or called out in the notes.

## 1. Backend Base URL

### Local
- App base: `http://localhost:8000`
- Health check: `GET /health`
- Swagger UI: `http://localhost:8000/api/docs`
- Alias Swagger UI: `http://localhost:8000/docs`
- OpenAPI JSON: `http://localhost:8000/api/openapi.json`

### Production Placeholder
- `https://api.example.com`

### API Prefix
- All application APIs are mounted under: `/api`

Examples:
- Login: `POST /api/auth/login`
- Products: `GET /api/products`
- Survey entries: `GET /api/survey-entries`

## 2. Authentication

### Token Model
- Access token: JWT, bearer token
- Refresh token: JWT, bearer token
- Access token expiry: `60` minutes by default
- Refresh token expiry: `14` days by default

### Login
- Endpoint: `POST /api/auth/login`
- Request body:

```json
{
  "email": "admin@rcpa.local",
  "password": "admin123"
}
```

- Success response:

```json
{
  "access_token": "jwt-access-token",
  "refresh_token": "jwt-refresh-token",
  "token_type": "bearer"
}
```

### Access Token Usage
Use the access token in the `Authorization` header:

```http
Authorization: Bearer <access_token>
```

### Refresh Flow
- Endpoint: `POST /api/auth/refresh`
- Refresh token rotation is implemented.
- Every successful refresh creates a new refresh session and revokes the previous one.

Request:

```json
{
  "refresh_token": "jwt-refresh-token"
}
```

Response:

```json
{
  "access_token": "new-access-token",
  "refresh_token": "new-refresh-token",
  "token_type": "bearer"
}
```

### Logout Current Device
- Endpoint: `POST /api/auth/logout`
- Access token required
- Optional request body:

```json
{
  "refresh_token": "jwt-refresh-token"
}
```

Notes:
- If `refresh_token` is provided and valid, its session is revoked.
- If omitted, the endpoint still succeeds and writes an audit log.

### Logout All Devices
- Endpoint: `POST /api/auth/logout-all`
- Access token required
- Revokes all active refresh sessions for the current user.

### Current User
- Endpoint: `GET /api/auth/me`
- Access token required
- Response:

```json
{
  "id": "uuid",
  "company_id": "uuid",
  "name": "RCPA Admin",
  "email": "admin@rcpa.local",
  "role": "super_admin",
  "permissions": []
}
```

### Token Expiry Handling Recommendation

For web and mobile clients:
1. Store access token and refresh token securely.
2. Use access token for all authenticated API calls.
3. On `401` from a protected API, call `POST /api/auth/refresh`.
4. Replace both stored tokens with the rotated values.
5. Retry the original request once.
6. If refresh fails, clear session and send user to login.

## 3. Common Response Format

### Important
There is no single global success envelope such as `{ "success": true, "data": ... }`.

Actual patterns in this backend:
- Object responses for single resources
- `Page` object for paginated lists
- `{ "ok": true }` for many delete/logout/reorder actions
- File download responses for CSV/XLSX

### Success Response Patterns

Single resource example:

```json
{
  "id": "uuid",
  "company_id": "uuid",
  "name": "Absolvit LC",
  "sku": "ABSOLVIT-LC",
  "description": null,
  "is_active": true,
  "created_at": "2026-07-09T10:00:00Z",
  "updated_at": "2026-07-09T10:00:00Z"
}
```

Action success example:

```json
{
  "ok": true
}
```

### Error Response

Most explicit backend errors use:

```json
{
  "detail": "Error message here"
}
```

Examples:
- `401` invalid login
- `401` missing bearer token
- `403` insufficient permissions
- `404` record not found
- `409` record conflicts with existing data
- `422` business validation or request validation errors

### Validation Error

FastAPI request validation errors use the default structure:

```json
{
  "detail": [
    {
      "type": "missing",
      "loc": ["body", "name"],
      "msg": "Field required",
      "input": {}
    }
  ]
}
```

### Pagination Response

All paginated list endpoints return:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "size": 20
}
```

Common query parameters:
- `page`: default `1`
- `size`: default `20`, max `200`
- `search`: optional string
- `sort`: default `"name"` for generic lists, sometimes `"-updated_at"` in survey entries
- `is_active`: optional boolean where supported

## 4. Endpoint Catalogue

## Auth

### POST /api/auth/login
- Module: Auth
- Auth required: No
- Required role/permission: None
- Request body: `LoginRequest`
- Query parameters: None
- Response body: `TokenResponse`
- Example request:

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "admin@rcpa.local",
  "password": "admin123"
}
```

- Example response:

```json
{
  "access_token": "jwt-access-token",
  "refresh_token": "jwt-refresh-token",
  "token_type": "bearer"
}
```

- Used by Web: Yes
- Used by Mobile: Yes
- Notes: Login lookup is by `users.email`.

### POST /api/auth/refresh
- Module: Auth
- Auth required: No
- Required role/permission: None
- Request body: `RefreshRequest`
- Query parameters: None
- Response body: `TokenResponse`
- Example request:

```json
{
  "refresh_token": "jwt-refresh-token"
}
```

- Example response:

```json
{
  "access_token": "new-access-token",
  "refresh_token": "new-refresh-token",
  "token_type": "bearer"
}
```

- Used by Web: Yes
- Used by Mobile: Yes
- Notes: Refresh token rotation is implemented.

### POST /api/auth/logout
- Module: Auth
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: `LogoutRequest`
- Query parameters: None
- Response body:

```json
{
  "ok": true
}
```

- Example request:

```json
{
  "refresh_token": "jwt-refresh-token"
}
```

- Used by Web: Yes
- Used by Mobile: Yes
- Notes: If `refresh_token` is omitted, logout still succeeds.

### POST /api/auth/logout-all
- Module: Auth
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body:

```json
{
  "ok": true
}
```

- Used by Web: Yes
- Used by Mobile: Yes
- Notes: Revokes all active refresh sessions for the current user.

### GET /api/auth/me
- Module: Auth
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `MeResponse`
- Example response:

```json
{
  "id": "uuid",
  "company_id": "uuid",
  "name": "RCPA Admin",
  "email": "admin@rcpa.local",
  "role": "super_admin",
  "permissions": []
}
```

- Used by Web: Yes
- Used by Mobile: Yes
- Notes: This is the closest current backend has to a profile endpoint.

## Dashboard

### GET /api/dashboard/summary
- Module: Dashboard
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `DashboardSummary`
- Example response:

```json
{
  "total_entries": 12,
  "draft": 3,
  "submitted": 4,
  "approved": 4,
  "rejected": 1
}
```

- Used by Web: Yes
- Used by Mobile: Ready for mobile
- Notes: Company-scoped aggregate only.

### GET /api/dashboard/product-progress
- Module: Dashboard
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `list[ChartPoint]`
- Example response:

```json
[
  {
    "name": "product-uuid",
    "value": 5.0
  }
]
```

- Used by Web: Yes
- Used by Mobile: Needs mobile optimization
- Notes: `name` currently returns `product_id` UUID string, not product display name.

### GET /api/dashboard/team-performance
- Module: Dashboard
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `list[ChartPoint]`
- Example response:

```json
[
  {
    "name": "product-uuid",
    "value": 5.0
  }
]
```

- Used by Web: Yes
- Used by Mobile: Needs mobile optimization
- Notes: Current implementation calls `dashboard_service.product_progress`, so this appears to return product counts instead of team metrics. Needs verification.

### GET /api/dashboard/competitor-price-comparison
- Module: Dashboard
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `list[ChartPoint]`
- Example response:

```json
[
  {
    "name": "Competitor A",
    "value": 111.5
  }
]
```

- Used by Web: Yes
- Used by Mobile: Ready for mobile
- Notes: Average competitor MRP grouped by competitor name.

### GET /api/dashboard/doctor-coverage
- Module: Dashboard
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `list[ChartPoint]`
- Used by Web: Yes
- Used by Mobile: Needs mobile optimization
- Notes: Simple count-by-name list, not geographic coverage summary.

### GET /api/dashboard/retailer-coverage
- Module: Dashboard
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `list[ChartPoint]`
- Used by Web: Yes
- Used by Mobile: Needs mobile optimization
- Notes: Simple count-by-name list.

## Generic Master Modules

The following modules all use the shared CRUD pattern from `crud_factory.py`:
- Products
- Retailers
- Competitors
- Doctors
- Hospitals
- Territories
- Specialities
- Degrees
- Roles

Shared list query parameters:
- `page`
- `size`
- `search`
- `sort`
- `is_active`

Shared behaviors:
- Read/list/export are authenticated
- Create/update/delete/restore/merge/bulk-import require `admin` or `super_admin`
- Delete is soft delete for models with `is_deleted`
- Audit history endpoint exists for each module

### GET /api/products
- Module: Products
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: `page`, `size`, `search`, `sort`, `is_active`
- Response body: `Page[ProductRead]`
- Example response item:

```json
{
  "id": "uuid",
  "company_id": "uuid",
  "name": "Absolvit LC",
  "sku": "ABSOLVIT-LC",
  "description": null,
  "is_active": true,
  "created_at": "2026-07-09T10:00:00Z",
  "updated_at": "2026-07-09T10:00:00Z"
}
```

- Used by Web: Yes
- Used by Mobile: Yes
- Notes: Search supports `name`.

### POST /api/products
- Module: Products
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: `ProductCreate`
- Query parameters: None
- Response body: `ProductRead`
- Example request:

```json
{
  "name": "Absolvit LC",
  "sku": "ABSOLVIT-LC",
  "description": "Liver support product",
  "is_active": true
}
```

- Used by Web: Yes
- Used by Mobile: Web only
- Notes: Admin management endpoint.

### GET /api/products/{item_id}
- Module: Products
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `ProductRead`
- Used by Web: Yes
- Used by Mobile: Ready for mobile

### PATCH /api/products/{item_id}
- Module: Products
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: `ProductUpdate`
- Query parameters: None
- Response body: `ProductRead`
- Used by Web: Yes
- Used by Mobile: Web only

### DELETE /api/products/{item_id}
- Module: Products
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: None
- Query parameters: None
- Response body:

```json
{
  "ok": true
}
```

- Used by Web: Yes
- Used by Mobile: Web only

### GET /api/products/export.csv
- Module: Product Export
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: Same as list
- Response body: CSV file
- Used by Web: Yes
- Used by Mobile: Needs mobile optimization

### POST /api/products/bulk-import
- Module: Product Import
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: `multipart/form-data` with `file`
- Query parameters: None
- Response body:

```json
{
  "created": 1,
  "updated": 0
}
```

- Used by Web: Yes
- Used by Mobile: Web only
- Notes: CSV only.

### POST /api/products/{item_id}/restore
- Module: Products
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: None
- Query parameters: None
- Response body: `ProductRead`
- Used by Web: Yes
- Used by Mobile: Web only

### GET /api/products/{item_id}/audit
- Module: Audit Logs
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: `Page` of audit records
- Example item:

```json
{
  "id": "uuid",
  "action": "update",
  "actor_id": "uuid",
  "before": {},
  "after": {},
  "created_at": "2026-07-09T10:00:00+00:00"
}
```

- Used by Web: Yes
- Used by Mobile: Needs mobile optimization
- Notes: Similar audit endpoint exists for all generic master modules and for companies.

### POST /api/products/{source_id}/merge/{target_id}
- Module: Products
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: None
- Query parameters: None
- Response body:

```json
{
  "ok": true
}
```

- Used by Web: Yes
- Used by Mobile: Web only
- Notes: Merge currently soft-deletes source and logs target ID. It does not reassign related records. Needs verification before heavy production use.

### Retailers

Endpoints follow the same pattern as products:
- `GET /api/retailers`
- `POST /api/retailers`
- `GET /api/retailers/{item_id}`
- `PATCH /api/retailers/{item_id}`
- `DELETE /api/retailers/{item_id}`
- `GET /api/retailers/export.csv`
- `POST /api/retailers/bulk-import`
- `POST /api/retailers/{item_id}/restore`
- `GET /api/retailers/{item_id}/audit`
- `POST /api/retailers/{source_id}/merge/{target_id}`

Request schema:
- `RetailerCreate` / `RetailerUpdate`

```json
{
  "name": "Apollo Retail",
  "phone": "9999999999",
  "territory_id": "uuid",
  "address": "Main road",
  "is_active": true
}
```

Response item:

```json
{
  "id": "uuid",
  "company_id": "uuid",
  "name": "Apollo Retail",
  "phone": "9999999999",
  "territory_id": "uuid",
  "address": "Main road",
  "is_active": true,
  "created_at": "2026-07-09T10:00:00Z",
  "updated_at": "2026-07-09T10:00:00Z"
}
```

Used by Web: Yes
Used by Mobile: Yes for `GET`, maybe for lookup/search; admin mutation endpoints are Web only
Notes: Search supports `name`, `phone`, `area` where model fields exist.

### Competitors

Endpoints follow the same CRUD/export/import/restore/audit/merge pattern:
- Base path: `/api/competitors`

Request schema:

```json
{
  "name": "Competitor A",
  "product_id": "uuid",
  "mrp": 111.5,
  "is_active": true
}
```

Used by Web: Yes
Used by Mobile: Yes for lookup; admin mutation mostly Web only
Notes: Important for survey competitor lookup and price auto-fill.

### Doctors

Base path: `/api/doctors`

Request schema:

```json
{
  "name": "Dr Sample",
  "speciality_id": "uuid",
  "degree_id": "uuid",
  "hospital_id": "uuid",
  "phone": "9999990000",
  "is_active": true
}
```

Used by Web: Yes
Used by Mobile: Yes for lookup/search; admin mutation mostly Web only
Notes: Search supports `name`, `phone`.

### Hospitals

Base path: `/api/hospitals`

Request schema:

```json
{
  "name": "Sample Clinic",
  "territory_id": "uuid",
  "address": "Clinic road",
  "is_active": true
}
```

Used by Web: Yes
Used by Mobile: Yes for lookup/search; admin mutation mostly Web only

### Territories / Areas

Base path: `/api/territories`

Request schema:

```json
{
  "name": "North Territory",
  "area": "Central Area",
  "city": "Mumbai",
  "state": "MH",
  "is_active": true
}
```

Used by Web: Yes
Used by Mobile: Yes

### Specialities

Base path: `/api/specialities`

Request schema:

```json
{
  "name": "Cardiology",
  "is_active": true
}
```

Used by Web: Yes
Used by Mobile: Yes

### Degrees

Base path: `/api/degrees`

Request schema:

```json
{
  "name": "MD",
  "is_active": true
}
```

Used by Web: Yes
Used by Mobile: Yes

### Roles

Base path: `/api/roles`

Request schema:

```json
{
  "name": "Manager",
  "code": "manager",
  "is_active": true
}
```

Used by Web: Yes
Used by Mobile: Ready for mobile for read-only role lookup
Notes: Mutations are admin only.

## Companies

### GET /api/companies
- Module: Companies
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: None
- Query parameters: `page`, `size`, `search`, `sort`, `is_active`
- Response body: `Page[CompanyRead]`
- Used by Web: Yes
- Used by Mobile: Web only

### POST /api/companies
- Module: Companies
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body:

```json
{
  "name": "Demo Medical Company",
  "code": "DEMO",
  "is_active": true
}
```

- Response body: `CompanyRead`
- Used by Web: Yes
- Used by Mobile: Web only

### GET /api/companies/{item_id}
### PATCH /api/companies/{item_id}
### DELETE /api/companies/{item_id}
### GET /api/companies/export.csv
### POST /api/companies/bulk-import
### POST /api/companies/{item_id}/restore
### GET /api/companies/{item_id}/audit
### POST /api/companies/{source_id}/merge/{target_id}

All follow the same general patterns as the generic master endpoints, but company access is restricted to admin roles.

## Users

### GET /api/users
- Module: Users
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: None
- Query parameters: `page`, `size`, `search`, `sort`, `is_active`
- Response body: `Page[UserRead]`
- Used by Web: Yes
- Used by Mobile: Web only

### POST /api/users
- Module: Users
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: `UserCreate`

```json
{
  "name": "Field Staff One",
  "email": "staff1@example.com",
  "password": "Temp@12345",
  "role_id": "uuid",
  "territory_id": null,
  "manager_id": null,
  "phone": "9999999998",
  "is_active": true
}
```

- Response body: `UserRead`
- Used by Web: Yes
- Used by Mobile: Web only

### GET /api/users/{item_id}
### PATCH /api/users/{item_id}
### DELETE /api/users/{item_id}

Used by Web: Yes
Used by Mobile: Web only

### POST /api/users/{item_id}/reset-password
- Module: Users
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body:

```json
{
  "password": "newpass123"
}
```

- Response body:

```json
{
  "ok": true
}
```

- Used by Web: Yes
- Used by Mobile: Web only

### POST /api/users/{item_id}/activate
### POST /api/users/{item_id}/deactivate

- Response body: `UserRead`
- Used by Web: Yes
- Used by Mobile: Web only

## Survey Templates

### GET /api/survey-templates
- Module: Survey Templates
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters:
  - `page`
  - `size`
  - `search`
  - `sort`
  - `is_active`
  - `product_id`
- Response body: `Page[TemplateRead]`
- Example response item:

```json
{
  "id": "uuid",
  "company_id": "uuid",
  "product_id": "uuid",
  "name": "Absolvit LC RCPA Template",
  "description": null,
  "target_count": 40,
  "is_active": true,
  "fields": [
    {
      "id": "uuid",
      "template_id": "uuid",
      "field_key": "retail_name",
      "label": "Retail Name",
      "field_type": "text",
      "required": true,
      "sort_order": 2,
      "placeholder": null,
      "options_source": "static",
      "options_json": null,
      "auto_master_mapping": "retailer.name",
      "section": "Retail Outlet",
      "is_active": true
    }
  ]
}
```

- Used by Web: Yes
- Used by Mobile: Yes

### POST /api/survey-templates
- Module: Survey Templates
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: `TemplateCreate`
- Response body: `TemplateRead`
- Used by Web: Yes
- Used by Mobile: Web only

### GET /api/survey-templates/{template_id}
### PATCH /api/survey-templates/{template_id}
### DELETE /api/survey-templates/{template_id}

- Used by Web: Yes
- Used by Mobile: `GET` ready for mobile, others Web only

## Survey Template Fields

### POST /api/survey-templates/{template_id}/fields
- Module: Survey Template Fields
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body: `TemplateFieldCreate`
- Response body: `TemplateFieldRead`
- Example request:

```json
{
  "field_key": "retail_name",
  "label": "Retail Name",
  "field_type": "text",
  "required": true,
  "sort_order": 2,
  "placeholder": "Enter retailer name",
  "options_source": "static",
  "options_json": null,
  "auto_master_mapping": "retailer.name",
  "section": "Retail Outlet",
  "is_active": true
}
```

- Used by Web: Yes
- Used by Mobile: Web only

### PATCH /api/survey-template-fields/{field_id}
### DELETE /api/survey-template-fields/{field_id}

- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Used by Web: Yes
- Used by Mobile: Web only

### POST /api/survey-template-fields/reorder
- Module: Survey Template Fields
- Auth required: Yes
- Required role/permission: `admin` or `super_admin`
- Request body:

```json
{
  "fields": [
    {
      "field_id": "uuid",
      "sort_order": 1
    }
  ]
}
```

- Response body:

```json
{
  "ok": true
}
```

- Used by Web: Yes
- Used by Mobile: Web only

## Survey Entries

### POST /api/survey-entries
- Module: Survey Entries
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: `SurveyEntryCreate`
- Example request:

```json
{
  "product_id": "uuid",
  "template_id": "uuid",
  "status": "draft",
  "gps_lat": 12.9716,
  "gps_lng": 77.5946,
  "values": [
    { "field_key": "retail_name", "value": "Apollo Retail" },
    { "field_key": "retail_contact_no", "value": "9999999999" },
    { "field_key": "area", "value": "Central Area" }
  ]
}
```

- Response body: `SurveyEntryRead`
- Used by Web: Yes
- Used by Mobile: Yes
- Notes:
  - Field staff can create `draft` or `submitted`.
  - Approved/rejected cannot be created directly.
  - Required field validation is template-driven.
  - Master upsert is triggered automatically from mapped template fields.

### GET /api/survey-entries
- Module: Survey Entries
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters:
  - `page`
  - `size`
  - `search`
  - `sort`
  - `product_id`
  - `user_id`
  - `territory_id`
  - `status`
- Response body: `Page[SurveyEntryRead]`
- Used by Web: Yes
- Used by Mobile: Yes
- Notes: Field staff are automatically restricted to their own entries.

### GET /api/survey-entries/{entry_id}
- Module: Survey Entries
- Auth required: Yes
- Required role/permission: Any authenticated user
- Response body: `SurveyEntryRead`
- Used by Web: Yes
- Used by Mobile: Yes

### PATCH /api/survey-entries/{entry_id}
- Module: Survey Entries
- Auth required: Yes
- Required role/permission: Depends on ownership/status
- Request body: `SurveyEntryUpdate`
- Response body: `SurveyEntryRead`
- Used by Web: Yes
- Used by Mobile: Yes
- Notes:
  - Field staff can edit only own `draft` or `rejected` entries.
  - Approved entries are locked for non-admin roles.
  - `unlock_approved` exists in schema but is not currently used in router/service behavior. Needs verification.

### DELETE /api/survey-entries/{entry_id}
- Module: Survey Entries
- Auth required: Yes
- Required role/permission: Owner for editable entries or admin
- Response body:

```json
{
  "ok": true
}
```

- Used by Web: Yes
- Used by Mobile: Maybe later

## Survey Approval

### POST /api/survey-entries/{entry_id}/submit
- Module: Survey Approval
- Auth required: Yes
- Required role/permission: Entry owner for field staff, broader access for higher roles
- Request body: None
- Response body: `SurveyEntryRead`
- Used by Web: Yes
- Used by Mobile: Yes

### POST /api/survey-entries/{entry_id}/approve
- Module: Survey Approval
- Auth required: Yes
- Required role/permission: `manager`, `admin`, or `super_admin`
- Request body: None
- Response body: `SurveyEntryRead`
- Used by Web: Yes
- Used by Mobile: Ready for mobile if manager workflow is needed

### POST /api/survey-entries/{entry_id}/reject
- Module: Survey Approval
- Auth required: Yes
- Required role/permission: `manager`, `admin`, or `super_admin`
- Request body:

```json
{
  "reason": "Needs correction"
}
```

- Response body: `SurveyEntryRead`
- Used by Web: Yes
- Used by Mobile: Ready for mobile if manager workflow is needed

## Excel Export

### GET /api/exports/survey-entries.csv
- Module: Excel Export
- Auth required: Yes
- Required role/permission: Any authenticated user
- Query parameters:
  - `product_id`
  - `user_id`
  - `territory_id`
  - `status`
  - `date_from`
  - `date_to`
- Response body: CSV file
- Used by Web: Yes
- Used by Mobile: Needs mobile optimization
- Notes: CSV export is generic tabular output.

### GET /api/exports/survey-entries.xlsx
- Module: Excel Export
- Auth required: Yes
- Required role/permission: Any authenticated user
- Query parameters:
  - `product_id`
  - `user_id`
  - `territory_id`
  - `status`
  - `date_from`
  - `date_to`
- Response body: XLSX file
- Used by Web: Yes
- Used by Mobile: Needs mobile optimization
- Notes:
  - Generates one workbook with one sheet per product.
  - Current implementation uses RCPA workbook formatting.
  - Field staff export is restricted to own entries.

### GET /api/exports/survey-entries.sample.xlsx
- Module: Excel Export
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: None
- Query parameters: None
- Response body: XLSX file
- Used by Web: Yes
- Used by Mobile: Web only
- Notes: Blank sample workbook for import format.

## Excel Import

### POST /api/exports/survey-entries.import.xlsx
- Module: Excel Import
- Auth required: Yes
- Required role/permission: Any authenticated user
- Request body: `multipart/form-data` with `file`
- Query parameters: None
- Response body:

```json
{
  "products_processed": 4,
  "rows_imported": 2,
  "rows_skipped": 0,
  "errors": []
}
```

- Used by Web: Yes
- Used by Mobile: Web only
- Notes:
  - Accepts `.xlsx` and `.xlsm`
  - Detects product by sheet name
  - Creates survey entries via the existing survey entry service
  - Triggers current master auto-upsert flow

## Master Import / Master Export

Current master import/export coverage:
- Generic master export CSV:
  - `/api/products/export.csv`
  - `/api/retailers/export.csv`
  - `/api/competitors/export.csv`
  - `/api/doctors/export.csv`
  - `/api/hospitals/export.csv`
  - `/api/territories/export.csv`
  - `/api/specialities/export.csv`
  - `/api/degrees/export.csv`
  - `/api/roles/export.csv`
- Company export CSV:
  - `/api/companies/export.csv`

Current master import CSV:
- `/api/products/bulk-import`
- `/api/retailers/bulk-import`
- `/api/competitors/bulk-import`
- `/api/doctors/bulk-import`
- `/api/hospitals/bulk-import`
- `/api/territories/bulk-import`
- `/api/specialities/bulk-import`
- `/api/degrees/bulk-import`
- `/api/roles/bulk-import`
- `/api/companies/bulk-import`

Notes:
- CSV only, not XLSX
- Requires admin role

## Audit Logs

### Existing Endpoints

Audit history is exposed only through per-record endpoints:
- `/api/products/{item_id}/audit`
- `/api/retailers/{item_id}/audit`
- `/api/competitors/{item_id}/audit`
- `/api/doctors/{item_id}/audit`
- `/api/hospitals/{item_id}/audit`
- `/api/territories/{item_id}/audit`
- `/api/specialities/{item_id}/audit`
- `/api/degrees/{item_id}/audit`
- `/api/roles/{item_id}/audit`
- `/api/companies/{item_id}/audit`

### Missing
- No standalone `/api/audit-logs` list/search endpoint currently exists.

## 5. Flutter Integration Guide

### Login Flow
1. Call `POST /api/auth/login`
2. Store `access_token` in memory or secure storage
3. Store `refresh_token` in secure storage
4. Call `GET /api/auth/me` to load user role and company context

### Token Storage
- Recommended: `flutter_secure_storage` for refresh token
- Access token can also be stored securely, or in memory plus persisted refresh token

### Refresh Token Flow
1. On `401`, call `POST /api/auth/refresh`
2. Replace both tokens with rotated values
3. Retry the failed request once
4. If refresh fails, clear local session and route to login

### Product List Flow
1. `GET /api/products?size=100`
2. Render product tabs or cards

### Survey Template Load Flow
1. User selects product
2. Call `GET /api/survey-templates?product_id=<product_id>&size=1`
3. Use first returned template
4. Render dynamic fields using `template.fields`

### Survey Save Draft Flow
1. Build `values` array as `field_key/value` pairs
2. Call `POST /api/survey-entries` with `status: "draft"`
3. Persist returned entry ID locally if you will continue editing
4. Later updates use `PATCH /api/survey-entries/{entry_id}`

### Survey Submit Flow
Option A:
- Create entry with `status: "submitted"`

Option B:
1. Save draft first
2. Call `POST /api/survey-entries/{entry_id}/submit`

### Master Lookup / Search Flow
Use existing list endpoints with `search`:
- `/api/retailers?search=<text>&size=20`
- `/api/doctors?search=<text>&size=20`
- `/api/hospitals?search=<text>&size=20`
- `/api/competitors?search=<text>&size=20`
- `/api/territories?search=<text>&size=20`
- `/api/specialities?search=<text>&size=20`
- `/api/degrees?search=<text>&size=20`

### Logout Flow
- Current device:
  - `POST /api/auth/logout`
- All devices:
  - `POST /api/auth/logout-all`

Then clear tokens locally.

## 6. Mobile API Checklist

### Ready for mobile
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/auth/logout-all`
- `GET /api/auth/me`
- `GET /api/products`
- `GET /api/survey-templates`
- `GET /api/survey-templates/{template_id}`
- `POST /api/survey-entries`
- `GET /api/survey-entries`
- `GET /api/survey-entries/{entry_id}`
- `PATCH /api/survey-entries/{entry_id}`
- `POST /api/survey-entries/{entry_id}/submit`
- Master lookup list endpoints for retailers/doctors/hospitals/competitors/territories/specialities/degrees
- `GET /api/dashboard/summary`

### Needs mobile optimization
- `GET /api/dashboard/product-progress`
- `GET /api/dashboard/team-performance`
- `GET /api/dashboard/competitor-price-comparison`
- `GET /api/dashboard/doctor-coverage`
- `GET /api/dashboard/retailer-coverage`
- `GET /api/exports/survey-entries.csv`
- `GET /api/exports/survey-entries.xlsx`
- `GET /api/products/{item_id}/audit` and similar audit endpoints

### Web only
- Most master create/update/delete/restore/merge endpoints
- Companies module
- Users module
- Roles mutation endpoints
- Survey template builder endpoints
- Master bulk CSV import/export endpoints
- Excel import endpoint

## 7. Missing API Gaps

These are not implemented now. They are recommendations only.

### Useful for Flutter
- Lightweight product + template bootstrap endpoint
  - Example: `/api/mobile/bootstrap`
- Dedicated master lookup endpoints optimized for typeahead and small payloads
  - Current list endpoints work, but are generic
- Quick-create master endpoints
  - For retailer, doctor, hospital, competitor from mobile forms
- Dedicated profile endpoint
  - Current `/api/auth/me` is enough for basic identity
- App config endpoint
  - Example: brands, row limits, export options, feature flags
- Offline sync endpoint
  - Not currently available
- Mobile dashboard endpoint
  - Current dashboard endpoints are generic chart feeds
- Audit log list endpoint
  - Currently only per-record audit history exists

## 8. Postman Collection Plan

Future Postman collection should include:
- Auth
  - Login
  - Refresh
  - Me
  - Logout
  - Logout all
- Product master
  - List
  - Create
  - Update
  - Delete
  - Export CSV
  - Bulk import
- Retailer / Doctor / Hospital / Competitor / Territory / Speciality / Degree / Role / Company
  - Same CRUD/import/export/audit coverage as applicable
- Users
  - List
  - Create
  - Update
  - Reset password
  - Activate
  - Deactivate
- Survey templates
  - List
  - Create
  - Update
  - Delete
  - Add field
  - Update field
  - Delete field
  - Reorder fields
- Survey entries
  - Create draft
  - Update draft
  - Submit
  - Approve
  - Reject
  - Delete
- Dashboard
  - Summary
  - Product progress
  - Team performance
  - Competitor prices
  - Doctor coverage
  - Retailer coverage
- Export / Import
  - CSV export
  - XLSX export
  - Sample workbook
  - Workbook import

## 9. API Versioning Recommendation

Current API prefix:
- `/api`

Recommended future structure:
- `/api/v1/...`

Suggested migration path:
1. Keep current `/api` as-is for compatibility
2. Introduce `/api/v1` aliases for stable clients
3. Put breaking changes into `/api/v2`

Suggested versioning rules:
- Add fields without breaking existing clients
- Do not rename or remove fields inside the same major version
- Keep mobile-specific optimized endpoints inside the same version namespace

## 10. Final Summary

Flutter can use the backend immediately for:
- Authentication
- Product loading
- Template loading
- Dynamic survey form rendering
- Draft save
- Submit flow
- Survey history
- Master lookup search
- Basic summary dashboard

Flutter would benefit from additional APIs later for:
- Faster bootstrap payloads
- Quick-create master workflows
- Offline sync
- Mobile-specific dashboard views
- Cleaner lookup endpoints
- Global audit browsing

Current backend is already strong enough for a first mobile client if the app is comfortable consuming the generic list endpoints and handling token rotation correctly.
