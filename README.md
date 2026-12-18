# YCCE_Hackumbh2026_Vigilantes (UDAAN)

ED-04 YCCE student development and mentor-mentee ERP platform.

## Backend Directory Structure

```text
backend/
├── alembic/
│   ├── versions/
│   ├── env.py
│   └── script.py.mako
├── alembic.ini
├── app/
│   ├── api/
│   │   └── auth.py
│   ├── core/
│   │   ├── config.py
│   │   └── security.py
│   ├── db/
│   │   ├── models.py
│   │   └── session.py
│   ├── schemas/
│   │   ├── auth.py
│   │   └── user.py
│   └── main.py
├── requirements.txt
└── tests/
    └── test_health.py
```

## User Roles

The `RoleEnum` in `backend/app/db/models.py` defines the following roles:
- `student`
- `mentor`
- `hod`
- `admin`

## Running the Backend

1. Copy `.env.example` to `.env` at the repository root and configure your values (`DATABASE_URL`, `SECRET_KEY`, `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`).
2. Activate your virtual environment and install dependencies from `backend/requirements.txt`:
   ```bash
   pip install -r backend/requirements.txt
   ```
3. Run database migrations from inside `backend/`:
   ```bash
   cd backend
   alembic upgrade head
   ```
4. Start the FastAPI server from inside `backend/`:
   ```bash
   cd backend
   uvicorn app.main:app --reload
   ```
5. Run tests from inside `backend/`:
   ```bash
   cd backend
   pytest
   ```
