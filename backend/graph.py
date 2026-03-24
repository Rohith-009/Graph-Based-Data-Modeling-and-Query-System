"""
graph.py — Build a NetworkX graph from the SQLite database.

Node types and the FK heuristics used to link them:
  - order / sales_order
  - order_item / sales_order_item
  - delivery
  - invoice / billing
  - payment / journal_entry
  - customer
  - product / material
  - plant / address

The builder is intentionally heuristic: it scans column names for common
FK patterns (e.g. *order_id*, *customer_id*) rather than requiring a fixed schema.
This makes it robust across differently-named datasets.
"""
import re
import networkx as nx
from db import get_conn, list_tables

# ── colour hints sent to the frontend ─────────────────────────────────────────
NODE_COLORS: dict[str, str] = {
    "order":        "#7F77DD",   # purple
    "order_item":   "#AFA9EC",
    "delivery":     "#1D9E75",   # teal
    "invoice":      "#D85A30",   # coral
    "billing":      "#D85A30",
    "payment":      "#BA7517",   # amber
    "journal":      "#BA7517",
    "customer":     "#378ADD",   # blue
    "product":      "#639922",   # green
    "material":     "#639922",
    "plant":        "#888780",   # gray
    "address":      "#888780",
}

# Regex patterns to classify a table name into a node type
TABLE_TYPE_PATTERNS: list[tuple[str, str]] = [
    (r"order_item|so_item|sales.*item|po_item",  "order_item"),
    (r"sales.?order|purchase.?order|^order",     "order"),
    (r"delivery|shipment",                        "delivery"),
    (r"billing|invoice",                          "invoice"),
    (r"payment|journal",                          "payment"),
    (r"customer|client",                          "customer"),
    (r"product|material|item",                    "product"),
    (r"plant|warehouse|location",                 "plant"),
    (r"address",                                  "address"),
]

# FK column patterns: (column_regex, target_node_type)
FK_PATTERNS: list[tuple[str, str]] = [
    (r"(^|_)order_id$|^so_id$|^po_id$|^sales_order_id$",     "order"),
    (r"(^|_)delivery_id$|^shipment_id$",                       "delivery"),
    (r"(^|_)invoice_id$|^billing_id$|^billing_doc",            "invoice"),
    (r"(^|_)payment_id$|^journal_id$|^journal_entry",          "payment"),
    (r"(^|_)customer_id$|^sold_to|^ship_to|^customer_no",      "customer"),
    (r"(^|_)product_id$|^material_id$|^material_no$|^sku$",    "product"),
    (r"(^|_)plant_id$|^plant$|^plant_code$",                   "plant"),
]


def _classify_table(name: str) -> str:
    name_l = name.lower()
    for pattern, node_type in TABLE_TYPE_PATTERNS:
        if re.search(pattern, name_l):
            return node_type
    return name_l   # fall back to the table name itself


def _classify_fk(col: str) -> str | None:
    col_l = col.lower()
    for pattern, node_type in FK_PATTERNS:
        if re.search(pattern, col_l):
            return node_type
    return None


def build_graph(max_nodes_per_table: int = 200) -> nx.DiGraph:
    """
    Build and return a directed NetworkX graph.

    Each row in every table becomes a node.
    FK columns create edges to the referenced nodes.
    """
    G = nx.DiGraph()
    conn = get_conn()
    tables = list_tables()

    # First pass: create nodes
    table_type_map: dict[str, str] = {}
    table_pk_map: dict[str, str] = {}   # table → primary key column

    for table in tables:
        node_type = _classify_table(table)
        table_type_map[table] = node_type

        cols_info = conn.execute(f"PRAGMA table_info({table})").fetchall()
        col_names = [c["name"] for c in cols_info]

        # Heuristic: first column called *id* or *_id* or *_no* or the table name + _id
        pk = None
        for c in col_names:
            if c.lower() in ("id", f"{table}_id", f"{table}_no", f"{node_type}_id",
                             "order_id", "delivery_id", "invoice_id", "payment_id",
                             "customer_id", "material_id", "billing_doc",
                             "sales_order", "po_number"):
                pk = c
                break
        if pk is None and col_names:
            pk = col_names[0]
        table_pk_map[table] = pk

        rows = conn.execute(
            f"SELECT * FROM {table} LIMIT {max_nodes_per_table}"
        ).fetchall()

        for row in rows:
            row_d = dict(row)
            pk_val = row_d.get(pk, None)
            if pk_val is None:
                continue
            node_id = f"{table}:{pk_val}"
            G.add_node(
                node_id,
                label=str(pk_val),
                table=table,
                node_type=node_type,
                color=NODE_COLORS.get(node_type, "#888780"),
                **{k: str(v) if v is not None else "" for k, v in row_d.items()},
            )

    # Second pass: create edges from FK columns
    for table in tables:
        node_type = table_type_map[table]
        cols_info = conn.execute(f"PRAGMA table_info({table})").fetchall()
        col_names = [c["name"] for c in cols_info]
        pk = table_pk_map[table]

        fk_cols = [(col, _classify_fk(col)) for col in col_names if _classify_fk(col)]

        if not fk_cols:
            continue

        rows = conn.execute(
            f"SELECT * FROM {table} LIMIT {max_nodes_per_table}"
        ).fetchall()

        for row in rows:
            row_d = dict(row)
            pk_val = row_d.get(pk)
            if pk_val is None:
                continue
            src_id = f"{table}:{pk_val}"

            for fk_col, target_type in fk_cols:
                fk_val = row_d.get(fk_col)
                if fk_val is None or fk_val == "":
                    continue
                # Find a node that matches the FK value in any table of that type
                for t2, nt2 in table_type_map.items():
                    if nt2 == target_type:
                        target_id = f"{t2}:{fk_val}"
                        if G.has_node(target_id) and src_id != target_id:
                            G.add_edge(
                                src_id,
                                target_id,
                                relation=f"{node_type}→{target_type}",
                                via=fk_col,
                            )
                            break

    conn.close()
    print(f"[graph] Built graph: {G.number_of_nodes()} nodes, {G.number_of_edges()} edges")
    return G


def graph_to_json(G: nx.DiGraph) -> dict:
    """Serialize graph to {nodes, edges} JSON for the frontend."""
    nodes = []
    for nid, data in G.nodes(data=True):
        nodes.append({
            "id": nid,
            "label": data.get("label", nid),
            "node_type": data.get("node_type", "unknown"),
            "color": data.get("color", "#888780"),
            "table": data.get("table", ""),
            "metadata": {k: v for k, v in data.items()
                         if k not in ("label", "node_type", "color", "table")},
        })

    edges = []
    for src, tgt, data in G.edges(data=True):
        edges.append({
            "source": src,
            "target": tgt,
            "relation": data.get("relation", ""),
            "via": data.get("via", ""),
        })

    return {"nodes": nodes, "edges": edges}


def get_node_neighbors(G: nx.DiGraph, node_id: str) -> dict:
    """Return a subgraph around a given node (1-hop)."""
    if node_id not in G:
        return {"nodes": [], "edges": []}
    neighbors = list(G.predecessors(node_id)) + list(G.successors(node_id))
    sub_nodes = set([node_id] + neighbors)
    sub = G.subgraph(sub_nodes)
    return graph_to_json(sub)
