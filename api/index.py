import os
from fastapi import FastAPI

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

app = FastAPI(
    title="FlowLens AI API",
    version="0.1.0",
    docs_url="/api/py/docs",
    openapi_url="/api/py/openapi.json",
)


def check_database_status() -> dict:
    """Verify PostgreSQL connectivity when DATABASE_URL is configured."""
    database_url = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")
    if not database_url:
        return {"configured": False, "connected": False, "detail": "DATABASE_URL not set yet"}

    try:
        import psycopg2

        conn = psycopg2.connect(database_url, connect_timeout=3)
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT 1;")
                cur.fetchone()
            return {"configured": True, "connected": True, "detail": "PostgreSQL connected"}
        finally:
            conn.close()
    except Exception as exc:
        return {"configured": True, "connected": False, "detail": str(exc)}


@app.get("/api/py/health")
def health_check() -> dict:
    """Return service and database health status."""
    db_status = check_database_status()
    return {
        "status": "ok",
        "app": "FlowLens AI",
        "backend": "FastAPI (Python)",
        "database": db_status,
    }
