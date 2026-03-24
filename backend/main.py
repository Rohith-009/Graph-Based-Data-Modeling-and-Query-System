"""
main.py — FastAPI application entry point.

Endpoints:
  GET  /api/health          — health check
  GET  /api/graph           — full graph JSON (nodes + edges)
  GET  /api/graph/node/{id} — 1-hop neighbourhood of a node
  GET  /api/tables          — list of tables + row counts
  POST /api/query           — natural language query → answer
"""
import os
from pathlib import Path
from dotenv import load_dotenv
load_dotenv(dotenv_path=Path(__file__).parent / ".env", override=True)
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import db as database
import graph as graph_module
from guardrails import is_on_topic, REJECTION_MESSAGE
from llm import answer_question
import networkx as nx

# ── Startup ────────────────────────────────────────────────────────────────────

_graph: nx.DiGraph = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _graph
    database.ingest()
    _graph = graph_module.build_graph()
    yield


app = FastAPI(title="Graph Query System", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Routes ─────────────────────────────────────────────────────────────────────

@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "nodes": _graph.number_of_nodes() if _graph else 0,
        "edges": _graph.number_of_edges() if _graph else 0,
        "tables": database.list_tables(),
    }


@app.get("/api/graph")
def get_graph(limit: int = 300):
    """Return the full graph, capped at `limit` nodes for performance."""
    if _graph is None:
        raise HTTPException(503, "Graph not ready")
    data = graph_module.graph_to_json(_graph)
    # Limit nodes for initial load
    data["nodes"] = data["nodes"][:limit]
    node_ids = {n["id"] for n in data["nodes"]}
    data["edges"] = [e for e in data["edges"]
                     if e["source"] in node_ids and e["target"] in node_ids]
    return data


@app.get("/api/graph/node/{node_id:path}")
def get_node_neighbourhood(node_id: str):
    """Return 1-hop subgraph around a node."""
    if _graph is None:
        raise HTTPException(503, "Graph not ready")
    result = graph_module.get_node_neighbors(_graph, node_id)
    if not result["nodes"]:
        raise HTTPException(404, f"Node '{node_id}' not found")
    return result


@app.get("/api/tables")
def get_tables():
    return {"tables": database.table_counts()}


class QueryRequest(BaseModel):
    question: str


@app.post("/api/query")
def query(req: QueryRequest):
    """Natural language question → SQL → answer."""
    question = req.question.strip()
    if not question:
        raise HTTPException(400, "Empty question")

    on_topic, _ = is_on_topic(question)
    if not on_topic:
        return {
            "answer": REJECTION_MESSAGE,
            "sql": None,
            "rows": [],
            "rejected": True,
        }

    result = answer_question(question)
    result["rejected"] = False
    return result


@app.get("/api/schema")
def get_schema():
    return {"schema": database.get_schema()}


@app.get("/api/preview/{table}")
def preview_table(table: str, limit: int = 5):
    """Return first N rows of a table — useful for debugging ingestion."""
    tables = database.list_tables()
    if table not in tables:
        raise HTTPException(404, f"Table '{table}' not found. Available: {tables}")
    rows = database.run_query(f"SELECT * FROM {table} LIMIT {limit}")
    return {"table": table, "rows": rows, "columns": list(rows[0].keys()) if rows else []}


@app.get("/api/discover")
def discover():
    """List all files found under data/ and how they map to table names."""
    from pathlib import Path
    files = database._discover_files()
    result = []
    for f in files:
        result.append({
            "file": str(f.relative_to(Path(database.DATA_DIR).parent)),
            "table": database._table_name(f),
            "size_kb": round(f.stat().st_size / 1024, 1),
        })
    return {"files": result}


@app.get("/api/debug-env")
def debug_env():
    """Temporary debug endpoint — remove before deploying publicly."""
    from pathlib import Path
    env_path = Path(__file__).parent / ".env"
    return {
        "env_file_exists": env_path.exists(),
        "env_file_path": str(env_path),
        "env_file_contents_redacted": [
            line.split("=")[0] + "=***"
            for line in (env_path.read_text().splitlines() if env_path.exists() else [])
            if "=" in line and not line.startswith("#")
        ],
        "GEMINI_API_KEY_in_os_environ": bool(os.environ.get("GEMINI_API_KEY")),
        "GROQ_API_KEY_in_os_environ": bool(os.environ.get("GROQ_API_KEY")),
        "GEMINI_from_llm_module": bool(__import__('llm').GEMINI_API_KEY),
        "GROQ_from_llm_module": bool(__import__('llm').GROQ_API_KEY),
    }
