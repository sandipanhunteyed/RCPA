# Medical RCPA Field Survey SaaS

Full-stack Medical RCPA / field survey SaaS with a FastAPI backend and Next.js frontend.

## Run Locally

```bash
docker compose up --build
```

Services:

- Backend API: http://localhost:8000
- OpenAPI docs: http://localhost:8000/api/docs
- Frontend: http://localhost:3000
- PostgreSQL: localhost:5432

Seeded login:

- Email: `admin@rcpa.local`
- Password: `admin123`

## What Is Included

- FastAPI, async SQLAlchemy 2.x, PostgreSQL, Alembic
- JWT access and refresh tokens
- Company-scoped editable masters
- Dynamic survey templates and template fields
- Survey entry save/submit/approve/reject workflow
- Auto-upsert logic for retailer, competitor, doctor, hospital, speciality, degree, and territory mappings
- CSV/XLSX exports from template columns
- Dashboard APIs
- Next.js 16 App Router frontend with mobile-first survey UI, admin dashboard, masters, template builder, review/export pages
- Pytest suite for auth, OpenAPI contracts, dynamic fields, entry payloads, master normalization, and export generation

## Verification Run

Completed locally:

```bash
python -m compileall backend\app
pytest tests
npm.cmd run build
docker compose config
```
