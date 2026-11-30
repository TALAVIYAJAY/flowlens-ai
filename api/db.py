"""PostgreSQL connection and schema-isolated persistence for FlowLens AI."""

from __future__ import annotations

import json
import os
from contextlib import contextmanager
from typing import Any, Generator

import psycopg2
from psycopg2.extras import RealDictCursor

DB_SCHEMA = "public" if os.getenv("VERCEL") else "dev"

_TABLES_INITIALIZED = False


def get_database_url() -> str | None:
    """Return the configured PostgreSQL connection string if present."""
    return os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")


@contextmanager
def get_conn() -> Generator[Any, None, None]:
    """Open a short-lived PostgreSQL connection safe for serverless pooling."""
    database_url = get_database_url()
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured.")

    conn = psycopg2.connect(database_url, connect_timeout=5)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_tables(force: bool = False) -> dict[str, Any]:
    """Ensure the active schema and fl_* tables exist idempotently."""
    global _TABLES_INITIALIZED
    if _TABLES_INITIALIZED and not force:
        return {"schema": DB_SCHEMA, "initialized": True}

    ddl = f"""
    CREATE SCHEMA IF NOT EXISTS {DB_SCHEMA};

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_users (
        id SERIAL PRIMARY KEY,
        pi_uid VARCHAR(128) UNIQUE NOT NULL,
        username VARCHAR(128) NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_workflow_audits (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
        role VARCHAR(64) NOT NULL,
        title VARCHAR(200) NOT NULL,
        input_payload JSONB NOT NULL,
        audit_result JSONB NOT NULL,
        pro_pack JSONB,
        readiness_score INTEGER NOT NULL,
        hours_saved_weekly NUMERIC(5,2) NOT NULL,
        is_pro_unlocked BOOLEAN DEFAULT FALSE,
        is_public BOOLEAN DEFAULT FALSE,
        upvotes INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_blueprint_votes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE CASCADE,
        audit_id INTEGER REFERENCES {DB_SCHEMA}.fl_workflow_audits(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (user_id, audit_id)
    );

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_payments (
        id SERIAL PRIMARY KEY,
        payment_id VARCHAR(128) UNIQUE NOT NULL,
        user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
        audit_id INTEGER REFERENCES {DB_SCHEMA}.fl_workflow_audits(id) ON DELETE SET NULL,
        amount_pi NUMERIC(10,4) NOT NULL,
        txid VARCHAR(128),
        status VARCHAR(32) NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
    );
    """

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(ddl)

    _TABLES_INITIALIZED = True
    return {"schema": DB_SCHEMA, "initialized": True}


def save_workflow_audit(
    *,
    role: str,
    title: str,
    input_payload: dict[str, Any],
    audit_result: dict[str, Any],
    pro_pack: dict[str, Any] | None,
    readiness_score: int,
    hours_saved_weekly: float,
    user_id: int | None = None,
    is_public: bool = False,
) -> int:
    """Persist a workflow audit record and return its primary key."""
    init_tables()
    sql = f"""
    INSERT INTO {DB_SCHEMA}.fl_workflow_audits (
        user_id, role, title, input_payload, audit_result, pro_pack,
        readiness_score, hours_saved_weekly, is_public
    )
    VALUES (%s, %s, %s, %s::jsonb, %s::jsonb, %s::jsonb, %s, %s, %s)
    RETURNING id;
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                sql,
                (
                    user_id,
                    role,
                    title[:200],
                    json.dumps(input_payload),
                    json.dumps(audit_result),
                    json.dumps(pro_pack) if pro_pack is not None else None,
                    readiness_score,
                    hours_saved_weekly,
                    is_public,
                ),
            )
            row = cur.fetchone()
            return int(row[0])


def query_public_blueprints(
    role: str | None = None,
    query: str | None = None,
    limit: int = 10,
) -> list[dict[str, Any]]:
    """Fetch public community workflow blueprints filtered by role or search text."""
    init_tables()
    conditions = ["a.is_public = TRUE"]
    params: list[Any] = []

    if role and role != "all":
        conditions.append("a.role = %s")
        params.append(role)

    if query and query.strip():
        like = f"%{query.strip()}%"
        conditions.append("(a.title ILIKE %s OR a.audit_result::text ILIKE %s)")
        params.extend([like, like])

    where_clause = " AND ".join(conditions)
    safe_limit = max(1, min(limit, 50))
    params.append(safe_limit)

    sql = f"""
    SELECT
        a.id,
        a.role,
        a.title,
        a.readiness_score,
        a.hours_saved_weekly::float AS hours_saved_weekly,
        a.upvotes,
        a.audit_result,
        a.created_at,
        COALESCE(u.username, 'Pioneer') AS author_username
    FROM {DB_SCHEMA}.fl_workflow_audits a
    LEFT JOIN {DB_SCHEMA}.fl_users u ON u.id = a.user_id
    WHERE {where_clause}
    ORDER BY a.upvotes DESC, a.created_at DESC
    LIMIT %s;
    """

    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, tuple(params))
            rows = cur.fetchall()

    results: list[dict[str, Any]] = []
    for row in rows:
        item = dict(row)
        if item.get("created_at") is not None:
            item["created_at"] = item["created_at"].isoformat()
        results.append(item)
    return results


def get_audit_by_id(audit_id: int) -> dict[str, Any] | None:
    """Fetch a single workflow audit by ID from the active schema."""
    init_tables()
    sql = f"""
    SELECT
        id,
        role,
        title,
        input_payload,
        audit_result,
        pro_pack,
        readiness_score,
        hours_saved_weekly::float AS hours_saved_weekly,
        is_pro_unlocked,
        is_public,
        upvotes,
        created_at
    FROM {DB_SCHEMA}.fl_workflow_audits
    WHERE id = %s;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (audit_id,))
            row = cur.fetchone()
    if not row:
        return None
    item = dict(row)
    if item.get("created_at") is not None:
        item["created_at"] = item["created_at"].isoformat()
    return item


def upsert_pi_user(pi_uid: str, username: str) -> dict[str, Any]:
    """Create or update a Pi Network user in the active schema."""
    init_tables()
    sql = f"""
    INSERT INTO {DB_SCHEMA}.fl_users (pi_uid, username)
    VALUES (%s, %s)
    ON CONFLICT (pi_uid)
    DO UPDATE SET username = EXCLUDED.username
    RETURNING id, pi_uid, username, created_at;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (pi_uid, username[:128]))
            row = dict(cur.fetchone())
    if row.get("created_at") is not None:
        row["created_at"] = row["created_at"].isoformat()
    return row


def publish_audit_to_library(audit_id: int, user_id: int | None = None) -> dict[str, Any] | None:
    """Mark an audit as publicly visible in the Community Blueprint Library."""
    init_tables()
    sql = f"""
    UPDATE {DB_SCHEMA}.fl_workflow_audits
    SET is_public = TRUE,
        user_id = COALESCE(user_id, %s)
    WHERE id = %s
    RETURNING id, is_public, upvotes;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (user_id, audit_id))
            row = cur.fetchone()
    return dict(row) if row else None


def upvote_blueprint(audit_id: int, user_id: int | None = None) -> dict[str, Any]:
    """Upvote a public blueprint, enforcing 1 vote per KYC'd user when authenticated."""
    init_tables()
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if user_id is not None:
                cur.execute(
                    f"""
                    INSERT INTO {DB_SCHEMA}.fl_blueprint_votes (user_id, audit_id)
                    VALUES (%s, %s)
                    ON CONFLICT (user_id, audit_id) DO NOTHING
                    RETURNING id;
                    """,
                    (user_id, audit_id),
                )
                inserted = cur.fetchone()
                if not inserted:
                    cur.execute(
                        f"SELECT id, upvotes FROM {DB_SCHEMA}.fl_workflow_audits WHERE id = %s;",
                        (audit_id,),
                    )
                    existing = cur.fetchone()
                    return {
                        "ok": False,
                        "already_voted": True,
                        "upvotes": existing["upvotes"] if existing else 0,
                    }

            cur.execute(
                f"""
                UPDATE {DB_SCHEMA}.fl_workflow_audits
                SET upvotes = upvotes + 1
                WHERE id = %s AND is_public = TRUE
                RETURNING id, upvotes;
                """,
                (audit_id,),
            )
            updated = cur.fetchone()
            if not updated:
                return {"ok": False, "already_voted": False, "upvotes": 0}
            return {"ok": True, "already_voted": False, "upvotes": updated["upvotes"]}


def record_payment_status(
    *,
    payment_id: str,
    status: str,
    amount_pi: float = 0.05,
    user_id: int | None = None,
    audit_id: int | None = None,
    txid: str | None = None,
) -> dict[str, Any]:
    """Upsert Pi payment lifecycle state and unlock Pro Pack on completion."""
    init_tables()
    sql = f"""
    INSERT INTO {DB_SCHEMA}.fl_payments (payment_id, user_id, audit_id, amount_pi, txid, status)
    VALUES (%s, %s, %s, %s, %s, %s)
    ON CONFLICT (payment_id)
    DO UPDATE SET
        status = EXCLUDED.status,
        txid = COALESCE(EXCLUDED.txid, {DB_SCHEMA}.fl_payments.txid),
        user_id = COALESCE(EXCLUDED.user_id, {DB_SCHEMA}.fl_payments.user_id),
        audit_id = COALESCE(EXCLUDED.audit_id, {DB_SCHEMA}.fl_payments.audit_id)
    RETURNING id, payment_id, status, txid, audit_id;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (payment_id, user_id, audit_id, amount_pi, txid, status))
            row = dict(cur.fetchone())
            if status == "completed" and row.get("audit_id"):
                cur.execute(
                    f"""
                    UPDATE {DB_SCHEMA}.fl_workflow_audits
                    SET is_pro_unlocked = TRUE
                    WHERE id = %s;
                    """,
                    (row["audit_id"],),
                )
    return row


def seed_public_blueprints_if_empty(generator_fn: Any) -> int:
    """Seed initial public blueprints once so the Community Library is never blank."""
    init_tables()
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(f"SELECT COUNT(*) FROM {DB_SCHEMA}.fl_workflow_audits WHERE is_public = TRUE;")
            count = int(cur.fetchone()[0])
            if count > 0:
                return 0

    inserted = 0
    for item in generator_fn():
        save_workflow_audit(
            role=item["role"],
            title=item["title"],
            input_payload=item["input_payload"],
            audit_result=item["audit_result"],
            pro_pack=item["pro_pack"],
            readiness_score=item["readiness_score"],
            hours_saved_weekly=item["hours_saved_weekly"],
            is_public=True,
        )
        inserted += 1
    return inserted


