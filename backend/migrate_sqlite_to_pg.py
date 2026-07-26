#!/usr/bin/env python3
"""One-shot migration: SQLite sentinel.db -> PostgreSQL.

Copies all table data from a local SQLite file into the PostgreSQL
database identified by DATABASE_URL.  Designed to run inside the
sentinel-backend pod where both psycopg2 and the SQLite file are
available.

Usage:
    DATABASE_URL=postgresql://... python3 migrate_sqlite_to_pg.py /tmp/sentinel.db
"""

from __future__ import annotations

import os
import sqlite3
import sys

import psycopg2
from psycopg2.extras import execute_values

# FK-safe insertion order (parents first).
TABLES: list[str] = [
    "metric_groups",
    "baseline_configs",
    "sites",
    "import_logs",
    "alerts",
    "inventory_items",
    "alert_status_history",
]

# Integer-PK tables whose sequences must be reset after explicit-id inserts.
SEQ_TABLES: list[str] = [
    "metric_groups",
    "import_logs",
    "inventory_items",
    "alert_status_history",
]

# Columns declared BOOLEAN in the ORM — SQLite stores them as 0/1 integers.
BOOL_COLUMNS: dict[str, set[str]] = {
    "metric_groups": {"is_enabled"},
    "baseline_configs": {"is_enabled"},
}

# Columns that are VARCHAR(N) in the ORM but may hold longer values in
# SQLite (which does not enforce length).  Widen to TEXT before inserting.
WIDEN_TO_TEXT: dict[str, list[str]] = {
    "inventory_items": ["last_value"],
}


def main() -> int:
    sqlite_path = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("SQLITE_PATH", "/tmp/sentinel.db")
    pg_url = os.environ["DATABASE_URL"]

    sq = sqlite3.connect(sqlite_path)
    sq.row_factory = sqlite3.Row

    pg = psycopg2.connect(pg_url)
    pg.autocommit = False
    cur = pg.cursor()

    # --- Widen risky VARCHAR columns to TEXT ---------------------------------
    for tbl, cols in WIDEN_TO_TEXT.items():
        for col in cols:
            cur.execute(f'ALTER TABLE "{tbl}" ALTER COLUMN "{col}" TYPE TEXT;')
            print(f"  widened {tbl}.{col} -> TEXT")

    # --- Temporarily disable FK checks for a clean swap ----------------------
    cur.execute("SET session_replication_role = 'replica';")

    # --- Truncate all target tables (reverse FK order for safety) -----------
    for tbl in reversed(TABLES):
        cur.execute(f'TRUNCATE TABLE "{tbl}" CASCADE;')
    print("Truncated all target tables.")

    # --- Copy rows table by table -------------------------------------------
    total = 0
    for tbl in TABLES:
        pragma = sq.execute(f"PRAGMA table_info({tbl});").fetchall()
        cols = [r[1] for r in pragma]  # column name is index 1
        col_list = ", ".join(f'"{c}"' for c in cols)
        select_cols = ", ".join(c for c in cols)  # SQLite tolerates bare names
        placeholders = ", ".join(["%s"] * len(cols))
        bool_cols = BOOL_COLUMNS.get(tbl, set())

        rows_raw = sq.execute(f'SELECT {select_cols} FROM "{tbl}";').fetchall()
        converted: list[tuple] = []
        for row in rows_raw:
            tup = tuple(
                bool(row[c]) if c in bool_cols and row[c] is not None else row[c]
                for c in cols
            )
            converted.append(tup)

        if converted:
            execute_values(
                cur,
                f'INSERT INTO "{tbl}" ({col_list}) VALUES %s;',
                converted,
            )
        n = len(converted)
        total += n
        print(f"  {tbl:24s} {n:>6d} rows")

    # --- Reset sequences so future auto-generated IDs don't collide ---------
    for tbl in SEQ_TABLES:
        cur.execute(
            f"""
            SELECT setval(
                pg_get_serial_sequence('"{tbl}"','id'),
                COALESCE((SELECT MAX(id) FROM "{tbl}"), 0) + 1,
                false
            );
            """
        )

    # --- Re-enable FK enforcement --------------------------------------------
    cur.execute("SET session_replication_role = 'origin';")

    pg.commit()
    print(f"\nMigration complete: {total} rows migrated.")

    # Sanity counts
    for tbl in TABLES:
        cur.execute(f'SELECT COUNT(*) FROM "{tbl}";')
        pg_count = cur.fetchone()[0]
        sq.execute(f'SELECT COUNT(*) FROM "{tbl}";')
        sq_count = cur.fetchone()[0] if False else sq.fetchone()[0]
        flag = "OK" if pg_count == sq_count else "MISMATCH"
        print(f"  verify {tbl:24s} pg={pg_count:>6d}  sqlite={sq_count:>6d}  [{flag}]")

    cur.close()
    pg.close()
    sq.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
