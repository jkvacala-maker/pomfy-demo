"""Snapshot produktov z verejného WooCommerce Store API pomfy.sk -> app/data/products.json."""
import html
import json
import re
import urllib.request
from pathlib import Path

URL = "https://www.pomfy.sk/wp-json/wc/store/v1/products?per_page=100"
OUT = Path(__file__).resolve().parent.parent / "app" / "data" / "products.json"
CATEGORY = {"biele": "biele", "cervene": "cervene", "ruzove": "ruzove", "rose": "ruzove"}


def clean(text):
    text = re.sub(r"<[^>]+>", " ", text or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def category(p):
    name = p["name"].lower()
    if "frizzante" in name or "sekt" in name:
        return "sumive"
    for c in p["categories"]:
        for key, val in CATEGORY.items():
            if key in c["slug"]:
                return val
    return "ruzove" if "rose" in name or "rosé" in name else "biele"


def main():
    with urllib.request.urlopen(URL, timeout=30) as r:
        data = json.load(r)
    out = []
    for p in data:
        price = int(p["prices"]["price"])
        if price <= 0:
            continue
        summary = clean(p["short_description"]) or clean(p["description"])
        out.append({
            "id": p["id"],
            "slug": p["slug"],
            "name": clean(p["name"]),
            "price": price,
            "regularPrice": int(p["prices"]["regular_price"] or price),
            "image": p["images"][0]["src"] if p["images"] else "",
            "permalink": p["permalink"],
            "category": category(p),
            "summary": summary[:600],
            "description": clean(p["description"])[:1500],
            "inStock": p["is_in_stock"],
        })
    out.sort(key=lambda w: w["price"])
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(len(out), "wines ->", OUT)


if __name__ == "__main__":
    main()
