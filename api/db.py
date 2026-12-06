"""PostgreSQL connection, schema isolation, city cache, and trip persistence for FlowLens AI."""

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
    """Ensure the active schema and FlowLens 3D Travel tables exist idempotently."""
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

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_city_cache (
        cache_key VARCHAR(160) PRIMARY KEY,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_trips (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
        city VARCHAR(128) NOT NULL,
        country VARCHAR(128) NOT NULL DEFAULT '',
        title VARCHAR(200) NOT NULL,
        days INTEGER NOT NULL DEFAULT 1,
        interests JSONB NOT NULL DEFAULT '[]'::jsonb,
        trip_data JSONB NOT NULL,
        readiness_score INTEGER NOT NULL DEFAULT 80,
        total_distance_km NUMERIC(7,2) NOT NULL DEFAULT 0,
        is_public BOOLEAN DEFAULT FALSE,
        upvotes INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_trip_votes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE CASCADE,
        trip_id INTEGER REFERENCES {DB_SCHEMA}.fl_trips(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (user_id, trip_id)
    );

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_bookings (
        id SERIAL PRIMARY KEY,
        booking_code VARCHAR(40) UNIQUE NOT NULL,
        trip_id INTEGER REFERENCES {DB_SCHEMA}.fl_trips(id) ON DELETE SET NULL,
        user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
        experience_title VARCHAR(200) NOT NULL,
        city VARCHAR(128) NOT NULL,
        amount_pi NUMERIC(10,4) NOT NULL DEFAULT 0.05,
        payment_id VARCHAR(128) UNIQUE,
        txid VARCHAR(128),
        status VARCHAR(32) NOT NULL DEFAULT 'reserved_demo',
        created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_payments (
        id SERIAL PRIMARY KEY,
        payment_id VARCHAR(128) UNIQUE NOT NULL,
        user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
        audit_id INTEGER,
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


def get_cached_city_data(cache_key: str, max_age_hours: int = 6) -> dict[str, Any] | None:
    """Return cached geocode/places/weather JSON if fresh."""
    try:
        init_tables()
        sql = f"""
        SELECT payload
        FROM {DB_SCHEMA}.fl_city_cache
        WHERE cache_key = %s
          AND updated_at >= NOW() - (%s || ' hours')::interval;
        """
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (cache_key, str(max_age_hours)))
                row = cur.fetchone()
                return row[0] if row else None
    except Exception:
        return None


def set_cached_city_data(cache_key: str, payload: dict[str, Any]) -> None:
    """Persist fresh city geocode/places/weather payload into cache."""
    try:
        init_tables()
        sql = f"""
        INSERT INTO {DB_SCHEMA}.fl_city_cache (cache_key, payload, updated_at)
        VALUES (%s, %s::jsonb, NOW())
        ON CONFLICT (cache_key)
        DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW();
        """
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(sql, (cache_key, json.dumps(payload)))
    except Exception:
        pass


def save_trip(
    *,
    city: str,
    country: str,
    title: str,
    days: int,
    interests: list[str],
    trip_data: dict[str, Any],
    readiness_score: int,
    total_distance_km: float,
    user_id: int | None = None,
    is_public: bool = False,
) -> int:
    """Save a generated 3D trip flow and return its ID."""
    init_tables()
    sql = f"""
    INSERT INTO {DB_SCHEMA}.fl_trips (
        user_id, city, country, title, days, interests, trip_data,
        readiness_score, total_distance_km, is_public
    )
    VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s, %s, %s)
    RETURNING id;
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                sql,
                (
                    user_id,
                    city[:128],
                    country[:128],
                    title[:200],
                    days,
                    json.dumps(interests),
                    json.dumps(trip_data),
                    readiness_score,
                    total_distance_km,
                    is_public,
                ),
            )
            return int(cur.fetchone()[0])


def get_trip_by_id(trip_id: int) -> dict[str, Any] | None:
    """Retrieve a saved 3D trip flow by ID."""
    init_tables()
    sql = f"""
    SELECT
        t.id,
        t.city,
        t.country,
        t.title,
        t.days,
        t.interests,
        t.trip_data,
        t.readiness_score,
        t.total_distance_km::float AS total_distance_km,
        t.is_public,
        t.upvotes,
        t.created_at,
        COALESCE(u.username, 'Pioneer') AS author_username
    FROM {DB_SCHEMA}.fl_trips t
    LEFT JOIN {DB_SCHEMA}.fl_users u ON u.id = t.user_id
    WHERE t.id = %s;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (trip_id,))
            row = cur.fetchone()
    if not row:
        return None
    item = dict(row)
    if item.get("created_at") is not None:
        item["created_at"] = item["created_at"].isoformat()
    return item


def query_public_trips(query: str = "", limit: int = 12) -> list[dict[str, Any]]:
    """List public community 3D trip flows ordered by popularity and recency."""
    init_tables()
    params: list[Any] = []
    where = "t.is_public = TRUE"
    if query and query.strip():
        like = f"%{query.strip()}%"
        where += " AND (t.city ILIKE %s OR t.country ILIKE %s OR t.title ILIKE %s)"
        params.extend([like, like, like])

    params.append(max(1, min(limit, 50)))
    sql = f"""
    SELECT
        t.id,
        t.city,
        t.country,
        t.title,
        t.days,
        t.interests,
        t.trip_data,
        t.readiness_score,
        t.total_distance_km::float AS total_distance_km,
        t.upvotes,
        t.created_at,
        COALESCE(u.username, 'Pioneer') AS author_username
    FROM {DB_SCHEMA}.fl_trips t
    LEFT JOIN {DB_SCHEMA}.fl_users u ON u.id = t.user_id
    WHERE {where}
    ORDER BY t.upvotes DESC, t.created_at DESC
    LIMIT %s;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, tuple(params))
            rows = cur.fetchall()

    results: list[dict[str, Any]] = []
    for r in rows:
        item = dict(r)
        if item.get("created_at") is not None:
            item["created_at"] = item["created_at"].isoformat()
        results.append(item)
    return results


def publish_trip_to_library(trip_id: int, user_id: int | None = None) -> dict[str, Any] | None:
    """Publish a 3D trip flow to the public Community Library."""
    init_tables()
    sql = f"""
    UPDATE {DB_SCHEMA}.fl_trips
    SET is_public = TRUE,
        user_id = COALESCE(user_id, %s)
    WHERE id = %s
    RETURNING id, is_public, upvotes;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (user_id, trip_id))
            row = cur.fetchone()
    return dict(row) if row else None


def upvote_trip(trip_id: int, user_id: int | None = None) -> dict[str, Any]:
    """Upvote a public 3D trip flow, enforcing 1 vote per authenticated Pioneer."""
    init_tables()
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if user_id is not None:
                cur.execute(
                    f"""
                    INSERT INTO {DB_SCHEMA}.fl_trip_votes (user_id, trip_id)
                    VALUES (%s, %s)
                    ON CONFLICT (user_id, trip_id) DO NOTHING
                    RETURNING id;
                    """,
                    (user_id, trip_id),
                )
                if not cur.fetchone():
                    cur.execute(
                        f"SELECT id, upvotes FROM {DB_SCHEMA}.fl_trips WHERE id = %s;",
                        (trip_id,),
                    )
                    existing = cur.fetchone()
                    return {
                        "ok": False,
                        "already_voted": True,
                        "upvotes": existing["upvotes"] if existing else 0,
                    }

            cur.execute(
                f"""
                UPDATE {DB_SCHEMA}.fl_trips
                SET upvotes = upvotes + 1
                WHERE id = %s AND is_public = TRUE
                RETURNING id, upvotes;
                """,
                (trip_id,),
            )
            updated = cur.fetchone()
            if not updated:
                return {"ok": False, "already_voted": False, "upvotes": 0}
            return {"ok": True, "already_voted": False, "upvotes": updated["upvotes"]}


def create_booking_record(
    *,
    booking_code: str,
    trip_id: int | None,
    user_id: int | None,
    experience_title: str,
    city: str,
    amount_pi: float,
    payment_id: str | None = None,
    txid: str | None = None,
    status: str = "reserved_demo",
) -> dict[str, Any]:
    """Store a local experience booking pass in PostgreSQL."""
    init_tables()
    sql = f"""
    INSERT INTO {DB_SCHEMA}.fl_bookings (
        booking_code, trip_id, user_id, experience_title, city, amount_pi, payment_id, txid, status
    )
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
    RETURNING id, booking_code, experience_title, city, amount_pi::float AS amount_pi, status, created_at;
    """
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                sql,
                (
                    booking_code,
                    trip_id,
                    user_id,
                    experience_title[:200],
                    city[:128],
                    amount_pi,
                    payment_id,
                    txid,
                    status,
                ),
            )
            row = dict(cur.fetchone())
    if row.get("created_at") is not None:
        row["created_at"] = row["created_at"].isoformat()
    return row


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


def record_payment_status(
    *,
    payment_id: str,
    status: str,
    amount_pi: float = 0.05,
    user_id: int | None = None,
    audit_id: int | None = None,
    txid: str | None = None,
) -> dict[str, Any]:
    """Upsert Pi payment lifecycle state."""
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
            return dict(cur.fetchone())


def seed_public_trips_if_empty(generator_fn: Any) -> int:
    """Seed verified starter 3D trips once if fl_trips has no public rows."""
    init_tables()
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(f"SELECT COUNT(*) FROM {DB_SCHEMA}.fl_trips WHERE is_public = TRUE;")
            if int(cur.fetchone()[0]) > 0:
                return 0

    inserted = 0
    for item in generator_fn():
        save_trip(
            city=item["city"],
            country=item["country"],
            title=item["title"],
            days=item["days"],
            interests=item["interests"],
            trip_data=item["trip_data"],
            readiness_score=item["readiness_score"],
            total_distance_km=item["total_distance_km"],
            is_public=True,
        )
        inserted += 1
    return inserted
