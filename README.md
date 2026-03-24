# GraphQ — Graph-Based Data Modeling & Query System

A context graph system with an LLM-powered natural language query interface built on top of business data (orders, deliveries, invoices, payments, customers, products).

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│  Frontend  (React + ReactFlow + Tailwind-like CSS vars)      │
│  ┌──────────────────────┐  ┌──────────────────────────────┐  │
│  │   Graph Visualizer   │  │      Chat Interface          │  │
│  │   (ReactFlow canvas) │  │  (NL → SQL → NL answer)     │  │
│  └──────────────────────┘  └──────────────────────────────┘  │
└───────────────────────┬─────────────────────────────────────┘
                        │ REST /api/*
┌───────────────────────▼─────────────────────────────────────┐
│  Backend  (Python · FastAPI)                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐  │
│  │  Graph API   │  │  Query API   │  │   LLM Orchestrator │  │
│  │  /api/graph  │  │  /api/query  │  │   (Text-to-SQL +   │  │
│  │  NetworkX    │  │  Guardrails  │  │    Summarizer)     │  │
│  └──────┬───────┘  └──────┬───────┘  └────────┬───────────┘  │
└─────────┼────────────────┼──────────────────────┼────────────┘
          │                │                      │
┌─────────▼────────────────▼──────┐   ┌───────────▼────────────┐
│  SQLite  (graph.db)              │   │  LLM Provider (free)   │
│  All CSVs loaded on startup      │   │  Gemini Flash / Groq   │
└──────────────────────────────────┘   └────────────────────────┘
```

---

## Tech Stack

| Layer       | Technology                        | Why                                         |
|-------------|-----------------------------------|---------------------------------------------|
| Frontend    | React 18 + ReactFlow              | Best-in-class interactive graph canvas      |
| Styling     | CSS variables (dark design system)| Zero dependency, fast, theme-consistent     |
| Backend     | Python 3.11 + FastAPI             | Async, typed, fast to iterate               |
| Graph       | NetworkX                          | Rich graph algorithms, easy to query        |
| Database    | SQLite                            | Zero setup, file-based, full SQL support    |
| LLM         | Google Gemini 1.5 Flash (free)    | Generous free tier, strong SQL generation   |
| LLM alt     | Groq llama3-8b (free)             | Fallback, very fast inference               |

---

## Key Design Decisions

### 1. Graph Modeling Strategy

Rather than hard-coding a fixed schema, the graph builder uses **heuristic FK detection**:

- Every CSV row becomes a node, classified by table name patterns (`order_item`, `delivery`, etc.)
- Columns matching FK patterns (`*_id`, `customer_no`, `billing_doc`, etc.) automatically create edges
- This makes the system robust to differently-named datasets without schema migration

Node types: `order`, `order_item`, `delivery`, `invoice`, `payment`, `customer`, `product`, `plant`, `address`

### 2. Text-to-SQL Approach

The LLM is given:
- Full SQLite schema with column types and sample values
- A strict system prompt that allows only SELECT statements
- The user's natural language question

It returns raw SQL which is executed against SQLite. Results are then passed to a second LLM call for summarization in natural language.

**Why two LLM calls instead of one?**
- SQL generation and answer summarization are different tasks with different temperatures
- SQL needs deterministic output (temp=0.1); summaries benefit from slightly more fluent output
- It's easier to debug and retry each step independently

### 3. Guardrail Design

Two-layer approach:

**Layer 1 — Fast regex blocklist** (zero LLM cost):
- Hard-blocks obvious off-topic patterns: poetry, creative writing, general knowledge, code help, other languages
- Runs in <1ms before any LLM call

**Layer 2 — LLM system prompt constraint**:
- Even if Layer 1 passes, the system prompt instructs the LLM to return `CANNOT_ANSWER` if the question can't be answered from the schema
- Any non-SELECT SQL is blocked before execution

**Layer 3 — SQL safety**:
- All generated SQL is validated to start with `SELECT`
- DDL/DML (`DROP`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`) is blocked regardless

### 4. Database Choice: SQLite over Graph DB

The dataset is relational at its core (tabular CSVs with FK relationships). SQLite gives:
- Zero setup (file-based, no server)
- Full SQL — complex JOINs, aggregations, window functions
- The LLM knows SQL better than Cypher or Gremlin → better query generation

NetworkX is used as an **in-memory view layer** on top of SQLite — it powers the visual graph and neighbourhood expansion, but all analytical queries run on SQLite.

---

## Project Structure

```
graph-query-system/
├── backend/
│   ├── main.py           # FastAPI app, routes
│   ├── db.py             # SQLite ingestion + query helpers
│   ├── graph.py          # NetworkX graph builder
│   ├── llm.py            # Text-to-SQL + summarizer
│   ├── guardrails.py     # Off-topic detection
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── App.jsx               # Root layout + split pane
│   │   ├── api.js                # Axios wrappers
│   │   ├── index.css             # Design tokens + global reset
│   │   └── components/
│   │       ├── GraphView.jsx     # ReactFlow canvas + filters
│   │       ├── GraphNode.jsx     # Custom node renderer
│   │       ├── ChatPanel.jsx     # Chat UI + SQL/data reveal
│   │       └── NodeInspector.jsx # Metadata sidebar
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── data/                 # Drop CSV files here
├── db/                   # SQLite file (auto-created)
└── README.md
```

---

## Setup & Running

### Prerequisites

- Python 3.10+
- Node.js 18+
- Free API key from [Google AI Studio](https://ai.google.dev) or [Groq](https://console.groq.com)

### 1. Dataset

Download the dataset and place all CSV files in the `data/` directory.

### 2. Backend

```bash
cd backend
pip install -r requirements.txt

# Configure your LLM key
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=your_key_here

# Start the server (auto-ingests CSVs on first run)
uvicorn main:app --reload --port 8000
```

The backend will:
1. Scan `data/*.csv` and load them into `db/graph.db`
2. Build the NetworkX graph in memory
3. Serve the API on `http://localhost:8000`

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
# Opens on http://localhost:3000
```

### 4. Verify

Visit `http://localhost:3000` — you should see:
- The graph canvas with coloured nodes for each entity type
- The chat panel on the right
- Status badges in the header showing node/edge/table counts

---

## API Reference

| Method | Endpoint              | Description                              |
|--------|-----------------------|------------------------------------------|
| GET    | `/api/health`         | Server status, graph stats, table list  |
| GET    | `/api/graph?limit=N`  | Full graph JSON (nodes + edges)         |
| GET    | `/api/graph/node/:id` | 1-hop neighbourhood of a node           |
| GET    | `/api/tables`         | Table names + row counts                |
| POST   | `/api/query`          | NL question → answer                    |
| GET    | `/api/schema`         | Raw schema string                       |

### POST /api/query

Request:
```json
{ "question": "Which customers have the most orders?" }
```

Response:
```json
{
  "answer": "The top customers by order count are...",
  "sql": "SELECT customer_id, COUNT(*) as order_count FROM orders GROUP BY customer_id ORDER BY order_count DESC LIMIT 10",
  "rows": [...],
  "rejected": false,
  "error": null
}
```

---

## Example Queries

| Question | What it tests |
|----------|---------------|
| Which products are associated with the highest number of billing documents? | Aggregation + JOIN |
| Trace the full flow of billing document BL-1234 | Multi-table chain JOIN |
| Find sales orders delivered but not yet billed | LEFT JOIN + IS NULL |
| Which invoices have no corresponding payment? | Broken flow detection |
| Show the top 10 customers by order value | Aggregation + sort |
| List all deliveries for customer C-100 | Filter + JOIN |

---

## Guardrail Examples

These are rejected with a polite message:

- *"Write me a poem about supply chains"* → blocked by regex
- *"What is the capital of France?"* → blocked by regex
- *"How does TCP/IP work?"* → blocked by regex
- *"DROP TABLE orders"* → blocked by SQL safety layer
- *"Translate this to Spanish"* → blocked by regex

---

## Deployment

### Backend (Render / Railway)

```bash
# Render: set start command to:
uvicorn main:app --host 0.0.0.0 --port $PORT

# Set environment variables:
GEMINI_API_KEY=your_key
```

### Frontend (Vercel)

```bash
cd frontend
npm run build
# Deploy dist/ to Vercel
# Set env variable: VITE_API_URL=https://your-backend.render.com
```

Update `vite.config.js` proxy target to point to your deployed backend URL for production.

---

## Bonus Features Implemented

- **Natural language to SQL translation** — full Text-to-SQL pipeline with schema injection
- **Node highlighting** — chat results attempt to highlight related graph nodes
- **Streaming-ready architecture** — LLM calls are isolated in `llm.py`, easy to add SSE streaming
- **Conversation memory** — message history maintained in React state across the session
- **Graph clustering** — nodes grouped by type in the layout; filter bar lets users focus on one entity type
- **Expandable nodes** — click any node → expand to see its 1-hop neighbours pulled live from the API
- **SQL reveal** — every answer shows a collapsible "Show SQL" block for transparency
- **Raw data table** — every answer shows a collapsible data table with the actual query results
- **Resizable split pane** — drag the divider between graph and chat to resize
