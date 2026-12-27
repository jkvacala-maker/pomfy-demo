"""Vyrobí dáta vinárstiev v tvare Google tabuľky.

- app/wineries/<id>/{Vina,Rozvoz,Odber,Nastavenia}.csv  (zabudované dáta appky)
- templates/<id>-tabulka.xlsx                           (šablóna na import do Google tabuliek)

Pomfy: vína z app/data/products.json (snapshot e-shopu) + chuťové profily z app/data/taste.json,
pri ďalších behoch z existujúceho Vina.csv (zachová ručné úpravy).
"""
import csv
import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
WINERIES = ROOT / "app" / "wineries"
TEMPLATES = ROOT / "app" / "templates"

VINA_HEAD = ["ID", "Názov", "Farba", "Sladkosť", "Telo", "Cena", "Pôvodná cena", "Sklad", "Fotka",
             "Krátky popis", "Popis", "K jedlu", "Príležitosť", "Poznámka", "Aktívne", "Odkaz"]
ROZVOZ_HEAD = ["Región", "Názov", "Dni", "Okná"]
ODBER_HEAD = ["Deň", "Od", "Do"]
NAST_HEAD = ["Kľúč", "Hodnota", "Poznámka"]

COLOR = {"white": "biele", "red": "červené", "rose": "ružové", "sparkling": "perlivé"}
SWEET = {"dry": "suché", "offdry": "polosuché", "semisweet": "polosladké"}
BODY = {1: "ľahké", 2: "stredné", 3: "plné"}
FOOD = {"maso": "mäso"}
OCC = {"aperitiv": "aperitív", "vecera": "večera", "darcek": "darček", "len-tak": "len tak"}


def eur(cents):
    return ("%.2f" % (cents / 100)).replace(".", ",")


def pomfy_wines():
    products = json.loads((ROOT / "tools/seed/products.json").read_text(encoding="utf-8"))
    taste = json.loads((ROOT / "tools/seed/taste.json").read_text(encoding="utf-8"))
    rows = []
    for p in products:
        t = taste[p["slug"]]
        rows.append([
            p["slug"], p["name"], COLOR[t["color"]], SWEET[t["sweetness"]], BODY[t["body"]],
            eur(p["price"]), eur(p["regularPrice"]) if p["regularPrice"] > p["price"] else "",
            "" if p["inStock"] else "0", p["image"], p["summary"][:300], p["description"],
            ", ".join(FOOD.get(f, f) for f in t["foods"]), ", ".join(OCC.get(o, o) for o in t["occasions"]),
            t["note"], "áno", p["permalink"],
        ])
    return rows


POMFY = {
    "rozvoz": [
        ["bratislava", "Bratislava a okolie", "ut, pi", "8:00-11:00; 13:00-16:00"],
        ["male-karpaty", "Malé Karpaty (Pezinok, Modra, Senec)", "st", "8:00-11:00; 13:00-16:00"],
        ["trnava", "Trnava", "št", "8:00-11:00; 13:00-16:00"],
        ["nitra", "Nitra", "pi", "8:00-11:00; 13:00-16:00"],
        ["ostatne", "Ostatné Slovensko (po dohode)", "pi", "8:00-11:00; 13:00-16:00"],
    ],
    "odber": [[d, "9:00", "17:00"] for d in ["po", "ut", "st", "št", "pi"]] + [["so", "9:00", "12:00"]],
    "nastavenia": [
        ["nazov", "Vinárstvo Martin Pomfy", "Celý názov vinárstva"],
        ["kratky_nazov", "Pomfy", "Krátky názov do appky"],
        ["popis", "Malokarpatské vinohrady vo Vinosadoch, od roku 2021 v ekologickom režime. Minimálne zásahy, nízky obsah histamínu a SO₂.", "Krátky text na úvodnú obrazovku"],
        ["adresa", "Pezinská 7", "Adresa pre osobný odber"],
        ["mesto", "902 01 Vinosady", ""],
        ["telefon", "", "Telefón pre zákazníkov"],
        ["email", "", "E-mail pre zákazníkov"],
        ["logo", "img/logo.svg", "Odkaz na logo (biele logo na tmavom pozadí). Prázdne = názov textom"],
        ["farba_hlavna", "#4a1626", "Hlavná farba (hex)"],
        ["farba_akcent", "#b08d57", "Doplnková farba (hex)"],
        ["firemna_zlava", "0", "Štandardná zľava pre firmy v % (0 = bez zľavy; individuálnu nastavíš v admine)"],
        ["doprava", "4,90", "Cena kuriéra pre súkromné osoby v €"],
        ["doprava_zadarmo_od", "70", "Doprava zadarmo od sumy v €"],
        ["uzavierka", "14", "Hodina uzávierky deň pred rozvozom"],
        ["predpona_objednavky", "PMF", "Predpona čísla objednávky (max 4 znaky)"],
    ],
}

NOVA_HORA = {
    "vina": [
        ["veltlin-2025", "Veltlínske zelené 2025", "biele", "suché", "ľahké", "8,90", "", "", "", "Svieže, s tónmi zeleného jablka a bielej papriky.", "", "zelenina, ryba, hydina", "aperitív, len tak", "Svieže a korenisté, ideálne k obedu.", "áno", ""],
        ["zweigelt-rose-2025", "Zweigelt rosé 2025", "ružové", "polosuché", "ľahké", "7,90", "", "", "", "Jahody a malina, jemná sladkosť.", "", "zelenina, dezert", "oslava, len tak", "Ovocné ružové na letné večery.", "áno", ""],
        ["frankovka-2023", "Frankovka modrá 2023", "červené", "suché", "stredné", "10,50", "12,00", "48", "", "Višne, korenie, jemné triesloviny.", "", "mäso, syry", "večera, darček", "Klasická slovenská červená k pečienke.", "áno", ""],
        ["tramin-2024", "Tramín červený 2024", "biele", "polosladké", "plné", "9,90", "", "24", "", "Ruže, liči a med.", "", "dezert, syry", "darček, oslava", "Voňavé a plné, k dezertom a syrom.", "áno", ""],
    ],
    "rozvoz": [
        ["nitra", "Nitra a okolie", "st, pi", "9:00-12:00; 14:00-17:00"],
        ["bratislava", "Bratislava", "št", "9:00-12:00"],
    ],
    "odber": [["pi", "14:00", "18:00"], ["so", "10:00", "14:00"]],
    "nastavenia": [
        ["nazov", "Vinárstvo Nová Hora", ""], ["kratky_nazov", "Nová Hora", ""],
        ["popis", "Rodinné vinárstvo (ukážka). Vymyslené vinárstvo, aby bolo vidieť, že appka funguje pre ktorékoľvek vinárstvo.", ""],
        ["adresa", "Vinohradnícka 1", ""], ["mesto", "Nová Hora", ""], ["telefon", "", ""], ["email", "", ""], ["logo", "", ""],
        ["farba_hlavna", "#24402e", ""], ["farba_akcent", "#c9a227", ""],
        ["firemna_zlava", "0", ""], ["doprava", "3,90", ""], ["doprava_zadarmo_od", "50", ""],
        ["uzavierka", "12", ""], ["predpona_objednavky", "NH", ""],
    ],
}


def read_csv(path):
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.reader(f))[1:]


def write_csv(path, head, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(head)
        w.writerows(rows)


def write_xlsx(path, sheets):
    wb = Workbook()
    wb.remove(wb.active)
    head_fill = PatternFill("solid", fgColor="4A1626")
    for title, head, rows in sheets:
        ws = wb.create_sheet(title)
        ws.append(head)
        for r in rows:
            ws.append(r)
        for c in ws[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = head_fill
        ws.freeze_panes = "A2"
        for i, h in enumerate(head, start=1):
            width = max([len(str(h))] + [min(len(str(r[i - 1])), 60) for r in rows if len(r) >= i]) + 2
            ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = width
        if title == "Vina":
            for col, values in (("C", "biele,červené,ružové,perlivé"), ("D", "suché,polosuché,polosladké"),
                                ("E", "ľahké,stredné,plné"), ("O", "áno,nie")):
                dv = DataValidation(type="list", formula1='"%s"' % values, allow_blank=True)
                ws.add_data_validation(dv)
                dv.add("%s2:%s500" % (col, col))
    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)


def export(wid, data):
    base = WINERIES / wid
    sheets = [("Vina", VINA_HEAD, data["vina"]), ("Rozvoz", ROZVOZ_HEAD, data["rozvoz"]),
              ("Odber", ODBER_HEAD, data["odber"]), ("Nastavenia", NAST_HEAD, data["nastavenia"])]
    for title, head, rows in sheets:
        write_csv(base / (title + ".csv"), head, rows)
    write_xlsx(TEMPLATES / (wid + "-tabulka.xlsx"), sheets)
    print(wid, len(data["vina"]), "vín")


def main():
    vina = WINERIES / "pomfy" / "Vina.csv"
    POMFY["vina"] = read_csv(vina) if vina.exists() else pomfy_wines()
    export("pomfy", POMFY)
    export("nova-hora", NOVA_HORA)


if __name__ == "__main__":
    main()
