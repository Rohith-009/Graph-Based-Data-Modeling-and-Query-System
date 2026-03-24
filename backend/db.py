"""
db.py — SQLite ingestion and query helpers.

Supports:
  - Nested folder structures under data/
  - JSONL files (.jsonl, .ndjson) — one JSON object per line
  - JSON files (.json) — array or single object
  - CSV files (.csv) — fallback / mixed datasets

Table naming:
  - data/orders/orders.jsonl        → table: orders
  - data/billing/billing_docs.jsonl → table: billing_docs
  - If multiple files share the same base name, they are concatenated.
"""
import os, re, sqlite3, json
from pathlib import Path
import pandas as pd

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "db", "graph.db")
DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def _clean_col(name: str) -> str:
    """Normalize column names: lowercase, spaces→underscores, strip specials."""
    return re.sub(r"[^\w]", "_", str(name).strip().lower()).strip("_") or "col"


def _table_name(path: Path) -> str:
    """
    Derive a SQLite table name from a file path.
    Prefers the parent folder name if it's more descriptive than the file stem.
    e.g.  data/purchase_orders/po_header.jsonl  →  po_header
          data/deliveries/deliveries.jsonl       →  deliveries
    """
    stem = _clean_col(path.stem)
    parent = _clean_col(path.parent.name)
    data_dir_clean = _clean_col(Path(DATA_DIR).name)

    # If parent folder == 'data' (top-level file), just use stem
    if parent == data_dir_clean or parent == "data":
        return stem
    # If stem is generic (e.g. 'data', 'export', 'output'), use parent
    if stem in ("data", "export", "output", "file", "records"):
        return parent
    return stem


def _read_jsonl(path: Path) -> pd.DataFrame:
    """Read a .jsonl / .ndjson file (one JSON object per line)."""
    rows = []
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        for i, line in enumerate(f):
            line = line.strip()
            if not line:
                continue
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError as e:
                if i < 5:
                    print(f"[db]   skipping malformed line {i+1} in {path.name}: {e}")
    if not rows:
        return pd.DataFrame()
    # Flatten one level of nested dicts into dot-notation columns
    df = pd.json_normalize(rows, max_level=1)
    return df


def _read_json(path: Path) -> pd.DataFrame:
    """Read a .json file — handles array or single object."""
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        data = json.load(f)
    if isinstance(data, list):
        df = pd.json_normalize(data, max_level=1)
    elif isinstance(data, dict):
        # Maybe it's a wrapper like {"records": [...]}
        for key in ("records", "data", "items", "results", "rows"):
            if key in data and isinstance(data[key], list):
                df = pd.json_normalize(data[key], max_level=1)
                break
        else:
            df = pd.json_normalize([data], max_level=1)
    else:
        return pd.DataFrame()
    return df


def _read_file(path: Path) -> pd.DataFrame | None:
    """Dispatch to the right reader based on extension."""
    ext = path.suffix.lower()
    try:
        if ext in (".jsonl", ".ndjson"):
            return _read_jsonl(path)
        elif ext == ".json":
            return _read_json(path)
        elif ext == ".csv":
            return pd.read_csv(path, low_memory=False)
        else:
            return None
    except Exception as e:
        print(f"[db]   error reading {path}: {e}")
        return None


def _discover_files() -> list[Path]:
    """Walk data/ recursively and collect all supported files."""
    root = Path(DATA_DIR)
    supported = {".jsonl", ".ndjson", ".json", ".csv"}
    files = []
    for p in sorted(root.rglob("*")):
        if p.is_file() and p.suffix.lower() in supported:
            files.append(p)
    return files


def ingest():
    """
    Walk data/ recursively, read every JSONL/JSON/CSV file,
    and load them into SQLite. Safe to re-run (replaces tables).
    """
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    files = _discover_files()

    if not files:
        print(f"[db] No data files found under {DATA_DIR}/")
        print("[db] Supported formats: .jsonl, .ndjson, .json, .csv")
        return

    print(f"[db] Found {len(files)} file(s) to ingest:")
    for f in files:
        print(f"[db]   {f.relative_to(Path(DATA_DIR).parent)}")

    # Group files by resolved table name — concatenate if multiple map to same table
    table_groups: dict[str, list[Path]] = {}
    for path in files:
        tname = _table_name(path)
        table_groups.setdefault(tname, []).append(path)

    conn = get_conn()
    total_tables = 0

    for table, paths in table_groups.items():
        dfs = []
        for path in paths:
            df = _read_file(path)
            if df is not None and not df.empty:
                dfs.append(df)
                print(f"[db]   read {len(df):,} rows from {path.name}")

        if not dfs:
            print(f"[db]   skipping '{table}' — no readable data")
            continue

        combined = pd.concat(dfs, ignore_index=True) if len(dfs) > 1 else dfs[0]

        # Normalize column names
        combined.columns = [_clean_col(c) for c in combined.columns]

        # Drop fully-empty columns
        combined = combined.dropna(axis=1, how="all")

        # Coerce object columns that look numeric
        for col in combined.columns:
            try:
                combined[col] = pd.to_numeric(combined[col], errors="ignore")
            except Exception:
                pass

        try:
            combined.to_sql(table, conn, if_exists="replace", index=False)
            print(f"[db] ✓ table '{table}': {len(combined):,} rows, {len(combined.columns)} cols")
            total_tables += 1
        except Exception as e:
            print(f"[db] ✗ failed to write table '{table}': {e}")

    conn.close()
    print(f"[db] Ingestion complete — {total_tables} table(s) ready.")


def get_schema() -> str:
    """Return a compact schema string for LLM prompting."""
    conn = get_conn()
    cur = conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    tables = [r[0] for r in cur.fetchall()]
    lines = []
    for t in tables:
        cols = conn.execute(f"PRAGMA table_info({t})").fetchall()
        col_defs = ", ".join(f"{c['name']} ({c['type'] or 'TEXT'})" for c in cols)
        # Add a sample row for context
        sample = conn.execute(f"SELECT * FROM {t} LIMIT 1").fetchone()
        sample_str = ""
        if sample:
            sample_str = " | sample: " + ", ".join(
                f"{k}={repr(v)}" for k, v in dict(sample).items() if v is not None
            )[:200]
        lines.append(f"  {t}({col_defs}){sample_str}")
    conn.close()
    return "Tables:\n" + "\n".join(lines)


def run_query(sql: str) -> list[dict]:
    """Execute a SELECT query and return rows as list of dicts."""
    conn = get_conn()
    try:
        rows = conn.execute(sql).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def list_tables() -> list[str]:
    conn = get_conn()
    rows = conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").fetchall()
    conn.close()
    return [r[0] for r in rows]


def table_counts() -> dict[str, int]:
    conn = get_conn()
    result = {}
    for t in list_tables():
        row = conn.execute(f"SELECT COUNT(*) as c FROM {t}").fetchone()
        result[t] = row["c"] if row else 0
    conn.close()
    return result
