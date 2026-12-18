"""Neon PostgreSQL + pgvector persistence layer for FlowLens UrbanTwin."""

from __future__ import annotations

import json
import os
from contextlib import contextmanager
from typing import Any, Generator

import psycopg2
from psycopg2.extras import Json, RealDictCursor

DB_SCHEMA = "public" if os.getenv("VERCEL") else "dev"
_TABLES_INITIALIZED = False
_VECTOR_ENABLED = False


def get_database_url() -> str | None:
    url = os.getenv("DATABASE_URL", "").strip()
    return url or None


@contextmanager
def get_conn() -> Generator[Any, None, None]:
    db_url = get_database_url()
    if not db_url:
        raise RuntimeError("DATABASE_URL is not set.")
    init_tables()
    conn = psycopg2.connect(db_url)
    try:
        with conn.cursor() as cur:
            cur.execute(f"SET search_path TO {DB_SCHEMA}, public;")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_tables(force: bool = False) -> dict[str, Any]:
    global _TABLES_INITIALIZED, _VECTOR_ENABLED
    if _TABLES_INITIALIZED and not force:
        return {"schema": DB_SCHEMA, "initialized": True, "vector_enabled": _VECTOR_ENABLED}

    db_url = get_database_url()
    if not db_url:
        raise RuntimeError("DATABASE_URL is not set.")

    conn = psycopg2.connect(db_url)
    try:
        conn.autocommit = True
        with conn.cursor() as cur:
            cur.execute(f"CREATE SCHEMA IF NOT EXISTS {DB_SCHEMA};")
            try:
                cur.execute("CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;")
                _VECTOR_ENABLED = True
            except Exception:
                _VECTOR_ENABLED = False

            cur.execute(f"SET search_path TO {DB_SCHEMA}, public;")
            emb_col = "VECTOR(768)" if _VECTOR_ENABLED else "JSONB"

            ddl = f"""
            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_users (
                id SERIAL PRIMARY KEY,
                pi_uid VARCHAR(128) UNIQUE NOT NULL,
                username VARCHAR(128) NOT NULL,
                role VARCHAR(32) NOT NULL DEFAULT 'pioneer',
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
            ALTER TABLE {DB_SCHEMA}.fl_users
                ADD COLUMN IF NOT EXISTS role VARCHAR(32) NOT NULL DEFAULT 'pioneer';

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_workspaces (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
                name VARCHAR(160) NOT NULL,
                city VARCHAR(128) NOT NULL DEFAULT 'Jaipur',
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_spatial_cache (
                cache_key VARCHAR(180) PRIMARY KEY,
                payload JSONB NOT NULL,
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_benchmarks_vec (
                id SERIAL PRIMARY KEY,
                slug VARCHAR(120) UNIQUE NOT NULL,
                business_type VARCHAR(64) NOT NULL,
                title VARCHAR(200) NOT NULL,
                content TEXT NOT NULL,
                metrics JSONB NOT NULL DEFAULT '{{}}'::jsonb,
                embedding {emb_col},
                search_tsv TSVECTOR,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE INDEX IF NOT EXISTS idx_fl_bench_tsv
                ON {DB_SCHEMA}.fl_benchmarks_vec USING GIN (search_tsv);

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_sites (
                id SERIAL PRIMARY KEY,
                workspace_id INTEGER REFERENCES {DB_SCHEMA}.fl_workspaces(id) ON DELETE SET NULL,
                user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
                city VARCHAR(128) NOT NULL,
                country VARCHAR(128) NOT NULL DEFAULT '',
                business_type VARCHAR(64) NOT NULL,
                label VARCHAR(200) NOT NULL,
                latitude DOUBLE PRECISION NOT NULL,
                longitude DOUBLE PRECISION NOT NULL,
                viability_score INTEGER NOT NULL DEFAULT 75,
                saturation_pct INTEGER NOT NULL DEFAULT 30,
                break_even_months INTEGER NOT NULL DEFAULT 10,
                cluster_label VARCHAR(80) NOT NULL DEFAULT 'Balanced Hub',
                analysis_data JSONB NOT NULL,
                is_public BOOLEAN DEFAULT FALSE,
                upvotes INTEGER DEFAULT 0,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_site_votes (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE CASCADE,
                site_id INTEGER REFERENCES {DB_SCHEMA}.fl_sites(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                UNIQUE (user_id, site_id)
            );

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_site_monitors (
                id SERIAL PRIMARY KEY,
                site_id INTEGER REFERENCES {DB_SCHEMA}.fl_sites(id) ON DELETE CASCADE,
                user_id INTEGER REFERENCES {DB_SCHEMA}.fl_users(id) ON DELETE SET NULL,
                last_competitor_count INTEGER NOT NULL DEFAULT 0,
                last_score INTEGER NOT NULL DEFAULT 75,
                alert_status VARCHAR(32) NOT NULL DEFAULT 'CLEAR',
                last_alert_message TEXT NOT NULL DEFAULT 'Initial baseline verified.',
                active BOOLEAN DEFAULT TRUE,
                last_checked_at TIMESTAMPTZ DEFAULT NOW(),
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_monitor_runs (
                id SERIAL PRIMARY KEY,
                trigger_source VARCHAR(48) NOT NULL DEFAULT 'cron',
                sites_checked INTEGER NOT NULL DEFAULT 0,
                alerts_triggered INTEGER NOT NULL DEFAULT 0,
                avg_drift_psi DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                duration_ms INTEGER NOT NULL DEFAULT 0,
                summary JSONB NOT NULL DEFAULT '{{}}'::jsonb,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS {DB_SCHEMA}.fl_ml_eval_runs (
                id SERIAL PRIMARY KEY,
                model_version VARCHAR(64) NOT NULL,
                rmse DOUBLE PRECISION NOT NULL,
                r2 DOUBLE PRECISION NOT NULL,
                rag_precision DOUBLE PRECISION NOT NULL,
                faithfulness DOUBLE PRECISION NOT NULL,
                drift_psi DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                latency_ms INTEGER NOT NULL DEFAULT 0,
                sample_count INTEGER NOT NULL DEFAULT 0,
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
            ALTER TABLE {DB_SCHEMA}.fl_payments
                ADD COLUMN IF NOT EXISTS audit_id INTEGER;
            ALTER TABLE {DB_SCHEMA}.fl_payments
                DROP CONSTRAINT IF EXISTS fl_payments_audit_id_fkey;
            """
            cur.execute(ddl)
    finally:
        conn.close()

    _TABLES_INITIALIZED = True
    return {"schema": DB_SCHEMA, "initialized": True, "vector_enabled": _VECTOR_ENABLED}


def upsert_pi_user(pi_uid: str, username: str) -> dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_users (pi_uid, username)
                VALUES (%s, %s)
                ON CONFLICT (pi_uid)
                DO UPDATE SET username = EXCLUDED.username
                RETURNING id, pi_uid, username, role;
                """,
                (pi_uid, username),
            )
            row = dict(cur.fetchone())
            if row.get("amount_pi") is not None:
                row["amount_pi"] = float(row["amount_pi"])
            return row


def get_or_create_workspace(user_id: int | None, name: str, city: str) -> dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if user_id is not None:
                cur.execute(
                    f"""
                    SELECT id, user_id, name, city
                    FROM {DB_SCHEMA}.fl_workspaces
                    WHERE user_id = %s AND LOWER(city) = LOWER(%s)
                    ORDER BY id DESC LIMIT 1;
                    """,
                    (user_id, city),
                )
                row = cur.fetchone()
                if row:
                    return dict(row)
            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_workspaces (user_id, name, city)
                VALUES (%s, %s, %s)
                RETURNING id, user_id, name, city;
                """,
                (user_id, name[:160], city[:120]),
            )
            row = dict(cur.fetchone())
            if row.get("amount_pi") is not None:
                row["amount_pi"] = float(row["amount_pi"])
            return row


def get_cached_spatial_data(cache_key: str, max_age_hours: int = 12) -> dict[str, Any] | None:
    if not get_database_url():
        return None
    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    SELECT payload
                    FROM {DB_SCHEMA}.fl_spatial_cache
                    WHERE cache_key = %s
                      AND updated_at >= NOW() - (%s || ' hours')::interval;
                    """,
                    (cache_key[:180], max_age_hours),
                )
                row = cur.fetchone()
                if row and isinstance(row.get("payload"), dict):
                    return row["payload"]
    except Exception:
        return None
    return None


def set_cached_spatial_data(cache_key: str, payload: dict[str, Any]) -> None:
    if not get_database_url():
        return
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    INSERT INTO {DB_SCHEMA}.fl_spatial_cache (cache_key, payload, updated_at)
                    VALUES (%s, %s, NOW())
                    ON CONFLICT (cache_key)
                    DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW();
                    """,
                    (cache_key[:180], Json(payload)),
                )
    except Exception:
        pass


def upsert_benchmark_doc(
    *,
    slug: str,
    business_type: str,
    title: str,
    content: str,
    metrics: dict[str, Any],
    embedding: list[float],
) -> None:
    if not get_database_url():
        return
    init_tables()
    emb_val: Any = f"[{','.join(f'{x:.6f}' for x in embedding)}]" if _VECTOR_ENABLED else Json(embedding)
    cast_expr = "%s::vector" if _VECTOR_ENABLED else "%s"
    tsv_text = f"{business_type} {title} {content}"
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_benchmarks_vec
                    (slug, business_type, title, content, metrics, embedding, search_tsv)
                VALUES (%s, %s, %s, %s, %s, {cast_expr}, to_tsvector('english', %s))
                ON CONFLICT (slug) DO UPDATE SET
                    business_type = EXCLUDED.business_type,
                    title = EXCLUDED.title,
                    content = EXCLUDED.content,
                    metrics = EXCLUDED.metrics,
                    embedding = EXCLUDED.embedding,
                    search_tsv = EXCLUDED.search_tsv;
                """,
                (slug, business_type, title, content, Json(metrics), emb_val, tsv_text),
            )


def benchmark_count() -> int:
    if not get_database_url():
        return 0
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(f"SELECT COUNT(*) FROM {DB_SCHEMA}.fl_benchmarks_vec;")
                return int(cur.fetchone()[0])
    except Exception:
        return 0


def hybrid_search_benchmarks(
    *,
    query_text: str,
    query_embedding: list[float] | None = None,
    business_type: str = "",
    limit: int = 4,
) -> list[dict[str, Any]]:
    """Hybrid pgvector + tsvector BM25 Reciprocal Rank Fusion search."""
    if not get_database_url():
        return []
    init_tables()
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if _VECTOR_ENABLED and query_embedding:
                vec_lit = f"[{','.join(f'{x:.6f}' for x in query_embedding)}]"
                cur.execute(
                    f"""
                    WITH dense AS (
                        SELECT id, slug, business_type, title, content, metrics,
                               ROW_NUMBER() OVER (ORDER BY embedding <=> %s::vector) AS r_dense,
                               1.0 - (embedding <=> %s::vector) AS cosine_sim
                        FROM {DB_SCHEMA}.fl_benchmarks_vec
                        WHERE (%s = '' OR LOWER(business_type) = LOWER(%s) OR business_type = 'general')
                        LIMIT 10
                    ),
                    lexical AS (
                        SELECT id,
                               ROW_NUMBER() OVER (
                                   ORDER BY ts_rank_cd(search_tsv, plainto_tsquery('english', %s)) DESC
                               ) AS r_lex
                        FROM {DB_SCHEMA}.fl_benchmarks_vec
                        WHERE (%s = '' OR LOWER(business_type) = LOWER(%s) OR business_type = 'general')
                        LIMIT 10
                    )
                    SELECT d.slug, d.business_type, d.title, d.content, d.metrics,
                           ROUND(d.cosine_sim::numeric, 3) AS cosine_sim,
                           ROUND((1.0 / (60 + d.r_dense) + 1.0 / (60 + COALESCE(l.r_lex, 25)))::numeric, 5) AS rrf_score
                    FROM dense d
                    LEFT JOIN lexical l ON d.id = l.id
                    ORDER BY rrf_score DESC
                    LIMIT %s;
                    """,
                    (
                        vec_lit,
                        vec_lit,
                        business_type,
                        business_type,
                        query_text,
                        business_type,
                        business_type,
                        limit,
                    ),
                )
            else:
                cur.execute(
                    f"""
                    SELECT slug, business_type, title, content, metrics,
                           0.75 AS cosine_sim,
                           ROUND(ts_rank_cd(search_tsv, plainto_tsquery('english', %s))::numeric, 5) AS rrf_score
                    FROM {DB_SCHEMA}.fl_benchmarks_vec
                    WHERE (%s = '' OR LOWER(business_type) = LOWER(%s) OR business_type = 'general')
                    ORDER BY rrf_score DESC, id ASC
                    LIMIT %s;
                    """,
                    (query_text, business_type, business_type, limit),
                )
            rows = cur.fetchall()
            out = []
            for r in rows:
                d = dict(r)
                if d.get("cosine_sim") is not None:
                    d["cosine_sim"] = float(d["cosine_sim"])
                if d.get("rrf_score") is not None:
                    d["rrf_score"] = float(d["rrf_score"])
                out.append(d)
            return out


def save_site_analysis(
    *,
    workspace_id: int | None,
    user_id: int | None,
    city: str,
    country: str,
    business_type: str,
    label: str,
    latitude: float,
    longitude: float,
    viability_score: int,
    saturation_pct: int,
    break_even_months: int,
    cluster_label: str,
    analysis_data: dict[str, Any],
    is_public: bool = False,
) -> int:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_sites (
                    workspace_id, user_id, city, country, business_type, label,
                    latitude, longitude, viability_score, saturation_pct,
                    break_even_months, cluster_label, analysis_data, is_public
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id;
                """,
                (
                    workspace_id,
                    user_id,
                    city[:120],
                    country[:120],
                    business_type[:64],
                    label[:200],
                    latitude,
                    longitude,
                    viability_score,
                    saturation_pct,
                    break_even_months,
                    cluster_label[:80],
                    Json(analysis_data),
                    is_public,
                ),
            )
            return int(cur.fetchone()[0])


def get_site_by_id(site_id: int) -> dict[str, Any] | None:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                SELECT s.*, COALESCE(u.username, 'urbantwin_analyst') AS author_username
                FROM {DB_SCHEMA}.fl_sites s
                LEFT JOIN {DB_SCHEMA}.fl_users u ON s.user_id = u.id
                WHERE s.id = %s;
                """,
                (site_id,),
            )
            row = cur.fetchone()
            return dict(row) if row else None


def query_public_sites(query: str = "", limit: int = 12) -> list[dict[str, Any]]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            q = (query or "").strip()
            if q:
                like = f"%{q}%"
                cur.execute(
                    f"""
                    SELECT s.id, s.city, s.country, s.business_type, s.label,
                           s.latitude, s.longitude, s.viability_score, s.saturation_pct,
                           s.break_even_months, s.cluster_label, s.upvotes,
                           s.analysis_data, s.created_at,
                           COALESCE(u.username, 'urbantwin_analyst') AS author_username
                    FROM {DB_SCHEMA}.fl_sites s
                    LEFT JOIN {DB_SCHEMA}.fl_users u ON s.user_id = u.id
                    WHERE s.is_public = TRUE
                      AND (s.city ILIKE %s OR s.business_type ILIKE %s OR s.label ILIKE %s)
                    ORDER BY s.upvotes DESC, s.viability_score DESC, s.id DESC
                    LIMIT %s;
                    """,
                    (like, like, like, limit),
                )
            else:
                cur.execute(
                    f"""
                    SELECT s.id, s.city, s.country, s.business_type, s.label,
                           s.latitude, s.longitude, s.viability_score, s.saturation_pct,
                           s.break_even_months, s.cluster_label, s.upvotes,
                           s.analysis_data, s.created_at,
                           COALESCE(u.username, 'urbantwin_analyst') AS author_username
                    FROM {DB_SCHEMA}.fl_sites s
                    LEFT JOIN {DB_SCHEMA}.fl_users u ON s.user_id = u.id
                    WHERE s.is_public = TRUE
                    ORDER BY s.upvotes DESC, s.viability_score DESC, s.id DESC
                    LIMIT %s;
                    """,
                    (limit,),
                )
            return [dict(r) for r in cur.fetchall()]


def publish_site_to_library(site_id: int, user_id: int | None = None) -> dict[str, Any] | None:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                UPDATE {DB_SCHEMA}.fl_sites
                SET is_public = TRUE,
                    user_id = COALESCE(user_id, %s)
                WHERE id = %s
                RETURNING id, city, label, is_public, upvotes;
                """,
                (user_id, site_id),
            )
            row = cur.fetchone()
            return dict(row) if row else None


def upvote_site(site_id: int, user_id: int | None = None) -> dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            if user_id is not None:
                cur.execute(
                    f"""
                    INSERT INTO {DB_SCHEMA}.fl_site_votes (user_id, site_id)
                    VALUES (%s, %s)
                    ON CONFLICT (user_id, site_id) DO NOTHING
                    RETURNING id;
                    """,
                    (user_id, site_id),
                )
                if cur.fetchone() is None:
                    cur.execute(f"SELECT id, upvotes FROM {DB_SCHEMA}.fl_sites WHERE id = %s;", (site_id,))
                    row = cur.fetchone()
                    return {"id": site_id, "upvotes": row["upvotes"] if row else 0, "already_voted": True}

            cur.execute(
                f"""
                UPDATE {DB_SCHEMA}.fl_sites
                SET upvotes = upvotes + 1
                WHERE id = %s
                RETURNING id, upvotes;
                """,
                (site_id,),
            )
            row = cur.fetchone()
            return {"id": site_id, "upvotes": row["upvotes"] if row else 0, "already_voted": False}


def create_site_monitor(
    *,
    site_id: int,
    user_id: int | None,
    last_competitor_count: int,
    last_score: int,
) -> dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                SELECT m.*, s.city, s.business_type, s.label
                FROM {DB_SCHEMA}.fl_site_monitors m
                JOIN {DB_SCHEMA}.fl_sites s ON m.site_id = s.id
                WHERE m.site_id = %s AND m.active = TRUE
                LIMIT 1;
                """,
                (site_id,),
            )
            existing = cur.fetchone()
            if existing:
                return dict(existing)

            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_site_monitors
                    (site_id, user_id, last_competitor_count, last_score, alert_status, last_alert_message)
                VALUES (%s, %s, %s, %s, 'CLEAR', '24/7 Watchdog active — tracking nearby competitors & weather shifts.')
                RETURNING *;
                """,
                (site_id, user_id, last_competitor_count, last_score),
            )
            created = dict(cur.fetchone())
            cur.execute(
                f"SELECT city, business_type, label FROM {DB_SCHEMA}.fl_sites WHERE id = %s;",
                (site_id,),
            )
            s_row = cur.fetchone() or {}
            created.update(dict(s_row))
            return created


def list_monitors(limit: int = 12) -> list[dict[str, Any]]:
    if not get_database_url():
        return []
    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    SELECT m.id, m.site_id, m.last_competitor_count, m.last_score,
                           m.alert_status, m.last_alert_message, m.active, m.last_checked_at,
                           s.city, s.business_type, s.label, s.latitude, s.longitude
                    FROM {DB_SCHEMA}.fl_site_monitors m
                    JOIN {DB_SCHEMA}.fl_sites s ON m.site_id = s.id
                    WHERE m.active = TRUE
                    ORDER BY m.last_checked_at DESC, m.id DESC
                    LIMIT %s;
                    """,
                    (limit,),
                )
                return [dict(r) for r in cur.fetchall()]
    except Exception:
        return []


def update_monitor_status(
    *,
    monitor_id: int,
    new_competitor_count: int,
    new_score: int,
    alert_status: str,
    alert_message: str,
) -> None:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                UPDATE {DB_SCHEMA}.fl_site_monitors
                SET last_competitor_count = %s,
                    last_score = %s,
                    alert_status = %s,
                    last_alert_message = %s,
                    last_checked_at = NOW()
                WHERE id = %s;
                """,
                (new_competitor_count, new_score, alert_status, alert_message, monitor_id),
            )


def record_monitor_sweep(
    *,
    trigger_source: str,
    sites_checked: int,
    alerts_triggered: int,
    avg_drift_psi: float,
    duration_ms: int,
    summary: dict[str, Any],
) -> dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_monitor_runs
                    (trigger_source, sites_checked, alerts_triggered, avg_drift_psi, duration_ms, summary)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING *;
                """,
                (trigger_source, sites_checked, alerts_triggered, avg_drift_psi, duration_ms, Json(summary)),
            )
            row = dict(cur.fetchone())
            if row.get("amount_pi") is not None:
                row["amount_pi"] = float(row["amount_pi"])
            return row


def list_recent_sweeps(limit: int = 8) -> list[dict[str, Any]]:
    if not get_database_url():
        return []
    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    SELECT id, trigger_source, sites_checked, alerts_triggered,
                           avg_drift_psi, duration_ms, summary, created_at
                    FROM {DB_SCHEMA}.fl_monitor_runs
                    ORDER BY id DESC LIMIT %s;
                    """,
                    (limit,),
                )
                return [dict(r) for r in cur.fetchall()]
    except Exception:
        return []


def record_ml_eval_run(
    *,
    model_version: str,
    rmse: float,
    r2: float,
    rag_precision: float,
    faithfulness: float,
    drift_psi: float,
    latency_ms: int,
    sample_count: int,
) -> dict[str, Any]:
    if not get_database_url():
        return {}
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_ml_eval_runs
                    (model_version, rmse, r2, rag_precision, faithfulness, drift_psi, latency_ms, sample_count)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING *;
                """,
                (model_version, rmse, r2, rag_precision, faithfulness, drift_psi, latency_ms, sample_count),
            )
            row = dict(cur.fetchone())
            if row.get("amount_pi") is not None:
                row["amount_pi"] = float(row["amount_pi"])
            return row


def get_mlops_summary() -> dict[str, Any]:
    if not get_database_url():
        return {"runs": [], "recent_sweeps": [], "vector_enabled": False}
    try:
        with get_conn() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(
                    f"""
                    SELECT id, model_version, rmse, r2, rag_precision, faithfulness,
                           drift_psi, latency_ms, sample_count, created_at
                    FROM {DB_SCHEMA}.fl_ml_eval_runs
                    ORDER BY id DESC LIMIT 10;
                    """
                )
                runs = [dict(r) for r in cur.fetchall()]
                sweeps = list_recent_sweeps(limit=6)
                return {
                    "vector_enabled": _VECTOR_ENABLED,
                    "benchmark_docs": benchmark_count(),
                    "runs": runs,
                    "recent_sweeps": sweeps,
                }
    except Exception:
        return {"runs": [], "recent_sweeps": [], "vector_enabled": _VECTOR_ENABLED}


def record_payment_status(
    *,
    payment_id: str,
    status: str,
    amount_pi: float = 0.05,
    user_id: int | None = None,
    audit_id: int | None = None,
    txid: str | None = None,
) -> dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f"""
                INSERT INTO {DB_SCHEMA}.fl_payments (payment_id, user_id, audit_id, amount_pi, txid, status)
                VALUES (%s, %s, %s, %s, %s, %s)
                ON CONFLICT (payment_id)
                DO UPDATE SET
                    status = EXCLUDED.status,
                    txid = COALESCE(EXCLUDED.txid, {DB_SCHEMA}.fl_payments.txid)
                RETURNING id, payment_id, status, txid, amount_pi;
                """,
                (payment_id, user_id, audit_id, amount_pi, txid, status),
            )
            row = dict(cur.fetchone())
            if row.get("amount_pi") is not None:
                row["amount_pi"] = float(row["amount_pi"])
            return row


def seed_public_sites_if_empty(generator_fn: Any) -> int:
    monitor_targets: list[tuple[int, int, int]] = []
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT pg_advisory_xact_lock(7484001);")
            cur.execute(f"SELECT COUNT(*) FROM {DB_SCHEMA}.fl_sites WHERE is_public = TRUE;")
            existing = int(cur.fetchone()[0])
            if existing > 0:
                return 0

            seeds = generator_fn()
            for idx, item in enumerate(seeds):
                cur.execute(
                    f"""
                    INSERT INTO {DB_SCHEMA}.fl_sites (
                        workspace_id, user_id, city, country, business_type, label,
                        latitude, longitude, viability_score, saturation_pct,
                        break_even_months, cluster_label, analysis_data, is_public
                    )
                    VALUES (NULL, NULL, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, TRUE)
                    RETURNING id;
                    """,
                    (
                        item["city"],
                        item["country"],
                        item["business_type"],
                        item["label"],
                        item["latitude"],
                        item["longitude"],
                        item["viability_score"],
                        item["saturation_pct"],
                        item["break_even_months"],
                        item["cluster_label"],
                        Json(item["analysis_data"]),
                    ),
                )
                site_id = int(cur.fetchone()[0])
                if idx < 2:
                    monitor_targets.append(
                        (
                            site_id,
                            int(item["analysis_data"]["spatial_metrics"]["competitor_count"]),
                            int(item["viability_score"]),
                        )
                    )
    for site_id, comp_count, score in monitor_targets:
        create_site_monitor(
            site_id=site_id,
            user_id=None,
            last_competitor_count=comp_count,
            last_score=score,
        )
    return len(seeds)
