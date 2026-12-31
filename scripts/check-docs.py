#!/usr/bin/env python3
"""Prüft die Projektdokumentation auf Konsistenz (Skill doku-konsistenz, automatisiert).

Aufruf im Repository-Stamm: python3 scripts/check-docs.py
Nur Standardbibliothek. Exit-Code 1, wenn ein Befund vorliegt.
"""

import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED = ["README.md", "AGENTS.md", "docs/requirements.md", "docs/mvp.md", "docs/ai-usage.md", "docs/personas.md"]
SKIP_DIRS = {"node_modules", ".git", "target", "dist"}
ID = r"(?:US|FR|NFR)-\d{2}"

findings = []


def report(path, line, message):
    findings.append(f"{path}:{line}: {message}")


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def line_of(text, index):
    return text.count("\n", 0, index) + 1


def markdown_files():
    for path in sorted(ROOT.rglob("*.md")):
        if not SKIP_DIRS.intersection(path.relative_to(ROOT).parts):
            yield path


# --- Pflichtdokumente -------------------------------------------------------

def check_required():
    for rel in REQUIRED:
        path = ROOT / rel
        if not path.is_file() or not path.read_text(encoding="utf-8").strip():
            report(rel, 0, "Pflichtdokument fehlt oder ist leer")


# --- Links und Anker --------------------------------------------------------

def slug(heading):
    """Anker wie GitHub: Kleinbuchstaben, nur Buchstaben, Ziffern, Zeichen-Marken, _ - und Leerzeichen."""
    heading = re.sub(r"<[^>]+>", "", heading)
    heading = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading)
    heading = heading.replace("`", "").strip().lower()
    kept = [
        ch for ch in heading
        if ch in " -_" or unicodedata.category(ch)[0] in "LMN"
    ]
    return "".join(kept).replace(" ", "-")


def anchors(text):
    found, seen = set(), {}
    in_code = False
    for line in text.split("\n"):
        if line.startswith("```"):
            in_code = not in_code
            continue
        match = None if in_code else re.match(r"#{1,6} (.+)", line)
        if match:
            base = slug(match.group(1))
            count = seen.get(base, 0)
            found.add(base if count == 0 else f"{base}-{count}")
            seen[base] = count + 1
    found.update(re.findall(r'<a (?:id|name)="([^"]+)"', text))
    return found


def check_links():
    cache = {}
    for path in markdown_files():
        text = path.read_text(encoding="utf-8")
        rel = path.relative_to(ROOT).as_posix()
        stripped = re.sub(r"```.*?```", lambda m: "\n" * m.group(0).count("\n"), text, flags=re.S)
        for match in re.finditer(r"\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)", stripped):
            target = match.group(1)
            if re.match(r"[a-z]+:", target):
                continue
            file_part, _, anchor = target.partition("#")
            dest = (path.parent / file_part).resolve() if file_part else path
            line = line_of(stripped, match.start())
            if not dest.exists():
                report(rel, line, f"Link auf fehlende Datei: {target}")
                continue
            if anchor and dest.suffix == ".md":
                if dest not in cache:
                    cache[dest] = anchors(dest.read_text(encoding="utf-8"))
                if anchor.lower() not in cache[dest]:
                    report(rel, line, f"Anker nicht gefunden: {target}")


# --- MVP-Umfang und Story Map ------------------------------------------------

def expand(text):
    """'US-01 bis US-06, US-08' -> {'US-01', ..., 'US-06', 'US-08'}; ebenso mit Gedankenstrich."""
    ids = set()
    for a, b in re.findall(rf"({ID})\s*(?:bis|–)\s*({ID})", text):
        prefix = a.split("-")[0]
        for n in range(int(a.split("-")[1]), int(b.split("-")[1]) + 1):
            ids.add(f"{prefix}-{n:02d}")
    ids.update(re.findall(ID, text))
    return ids


def requirement_priorities(req):
    prio = {}
    for sid, p in re.findall(r"<summary><strong>(US-\d{2}) · [^<]*</strong> · (\w+)</summary>", req):
        prio[sid] = p
    for rid, p in re.findall(r"^\| ((?:FR|NFR)-\d{2}) \|.*\| (Must|Should|Could|Später) \|", req, flags=re.M):
        prio[rid] = p
    return prio


def check_mvp(req, prio):
    mvp = read("docs/mvp.md")
    match = re.search(r"Der MVP umfasst.*", mvp)
    if not match:
        report("docs/mvp.md", 0, "Absatz „Der MVP umfasst …“ nicht gefunden")
        return
    listed = expand(match.group(0))
    must = {i for i, p in prio.items() if p == "Must"}
    line = line_of(mvp, match.start())
    for i in sorted(must - listed):
        report("docs/mvp.md", line, f"{i} ist in requirements.md Must, fehlt aber im MVP-Umfang")
    for i in sorted(listed - must):
        report("docs/mvp.md", line, f"{i} steht im MVP-Umfang, ist in requirements.md aber {prio.get(i, 'nicht vorhanden')}")


def check_story_map(req, prio):
    start = req.find("### Story Map")
    table = re.search(r"\n(\|.*\|\n)+", req[start:])
    if start < 0 or not table:
        report("docs/requirements.md", 0, "Story Map nicht gefunden")
        return
    line = line_of(req, start)
    placed = {}
    for row in table.group(0).strip().split("\n"):
        label = re.match(r"\| \*\*(\w+)\*\*", row)
        if not label:
            continue
        for sid in re.findall(r"\[(US-\d{2})\]", row):
            placed.setdefault(sid, []).append(label.group(1))
    stories = {i for i in prio if i.startswith("US-")}
    for sid in sorted(stories | set(placed)):
        rows = placed.get(sid, [])
        if len(rows) != 1:
            report("docs/requirements.md", line, f"{sid} steht {len(rows)}-mal in der Story Map")
        elif sid not in prio:
            report("docs/requirements.md", line, f"{sid} steht in der Story Map, hat aber keine Story")
        elif rows[0] != prio[sid]:
            report("docs/requirements.md", line, f"{sid} steht in Zeile {rows[0]}, ist aber {prio[sid]}")


def check_personas(prio):
    text = read("docs/personas.md")
    for match in re.finditer(r"\*\*Wichtigste User Stories:\*\*(.*)", text):
        for sid in re.findall(r"US-\d{2}", match.group(1)):
            if sid not in prio:
                report("docs/personas.md", line_of(text, match.start()), f"{sid} existiert nicht")


# --- Begriffe ----------------------------------------------------------------

# Wörter aus „Nicht verwenden“, die im Deutschen auch etwas anderes heißen (Tag = Kalendertag).
AMBIGUOUS_TERMS = {"Tag"}


def check_terms(req):
    banned = set()
    for row in re.findall(r"^\| \*\*.+?\*\*.*\| (.+?) \|$", req, flags=re.M):
        banned.update(w.strip() for w in row.split(",") if w.strip() not in {"–", ""})
    banned -= AMBIGUOUS_TERMS
    glossary = req[req.find("## Begriffe"):req.find("## Fachliche Regeln")]
    for path in markdown_files():
        rel = path.relative_to(ROOT).as_posix()
        if rel == "docs/ai-usage.md" or not (rel.startswith("docs/") or rel == "README.md"):
            continue
        text = path.read_text(encoding="utf-8")
        if rel == "docs/requirements.md":
            text = text.replace(glossary, "\n" * glossary.count("\n"))
        # Code names are English by design (ADR-0006); the glossary rule applies to German prose only.
        text = re.sub(r"```.*?```", lambda m: "\n" * m.group(0).count("\n"), text, flags=re.S)
        text = re.sub(r"`[^`\n]*`", "", text)
        for word in banned:
            for match in re.finditer(rf"\b{re.escape(word)}\b", text):
                report(rel, line_of(text, match.start()), f"Begriff „{word}“ laut Glossar nicht verwenden")


# --- Länge -------------------------------------------------------------------

# Wortbudgets laut Schreibregeln in AGENTS.md; Codeblöcke zählen nicht.
WORD_BUDGETS = {
    "docs/team/recipe-integration.md": 700,
    "docs/team/swagger.md": 350,
    "README.md": 900,  # Getrennte Schnellstarts für Entwicklung, private Docker-Instanz und VPS
    "docs/requirements.md": 6220,  # Akzeptanzkriterien erhalten, Verweis auf Story-Stand
    "docs/mvp.md": 790,  # Verweis auf Story-Abgleich
    "docs/ai-usage.md": 1420,  # kritische Reflexion der AI-Grenzen verlangt Phase 3/5
    "docs/architecture.md": 1200,
    "docs/hosting.md": 750,
    "docs/implementation.md": 910,  # wächst mit Phase 3
    "docs/api.md": 800,
    "docs/datenmodell.md": 900,
    "docs/personas.md": 500,
    "docs/testing.md": 1600,  # Rückverfolgbarkeit und Verweis auf aktuelle Messwerte
    "docs/ai-code-review.md": 1400,  # Review-Ergebnis Phase 4; passt nicht mehr ins Budget von testing.md
    "docs/evaluation.md": 3100,  # Phase 5: Teamreflexion erhalten; datierte technische Nachträge mit CI-Belegen bis v0.5.0
    "docs/team/kursvorgaben.md": 1000,  # Beurteilungskriterien aus CIS sind verbindlich; Phase 4 ergänzt
    "docs/team/netcup-vps.md": 850,
    "docs/team/identity.md": 850,  # separater Identitätsdienst, Abnahme und Betrieb
    "docs/team/staging-acceptance.md": 550,  # manueller Betriebscheck und Abnahmebelege
    "docs/team/staging-experience.md": 350,  # eigenständige Laufzeitfreigabe und Zielgruppenabnahme
    "docs/team/production-readiness.md": 900,  # Artefaktbindung und umgebungsübergreifende Abnahmebelege
    "docs/team/staging-release.md": 950,  # eigener Betriebsablauf mit sicherer Promotion und Rückweg
    "docs/team/geraetetest.md": 450,
    "docs/team/selbsthosting.md": 400,  # eigenständige Anleitung für private Betreiber
    "docs/team/einkaufsplanung.md": 700,  # optionaler Produktumfang: getrennt vom Kurs-MVP
    "docs/team/monitoring.md": 750,  # Betrieb außerhalb des Kurs-MVP
    "docs/team/stock-receipts.md": 1100,  # separater technischer Vertragsentwurf für Mengen und Erhaltsbuchung
    "docs/team/systemmodell.md": 1050,  # Zielbild und Ist-Modelle der vier Produktpfade, Mermaid-Quellen
    "docs/team/projektstatus.md": 1100,  # Baseline und belegter aktueller Meilenstein
    "docs/team/backlog-review.md": 900,  # Technische Übersicht aller Kurs-Stories und Epics, keine neue Anforderung
    "docs/team/agent-workflow.md": 650,  # Navigation und bedarfsweiser Kontext, keine zweite Architektur  # Vorlage mit leerer Protokolltabelle
}
ADR_BUDGET = 1000
MAX_SENTENCE_WORDS = 40


def prose(text):
    text = re.sub(r"```.*?```", lambda m: "\n" * m.group(0).count("\n"), text, flags=re.S)
    text = re.sub(r"<!--.*?-->", lambda m: "\n" * m.group(0).count("\n"), text, flags=re.S)
    return text


def check_length():
    budgets = dict(WORD_BUDGETS)
    for path in (ROOT / "docs/adr").glob("[0-9][0-9][0-9][0-9]-*.md"):
        budgets[path.relative_to(ROOT).as_posix()] = ADR_BUDGET
    for rel, budget in sorted(budgets.items()):
        words = len(re.findall(r"\w+", prose(read(rel))))
        if words > budget:
            report(rel, 0, f"{words} Wörter, Budget {budget}")
    for rel in sorted(budgets):
        text = prose(read(rel))
        for number, line in enumerate(text.split("\n"), 1):
            if line.lstrip().startswith("|"):
                continue
            clean = re.sub(r"\]\([^)]*\)", "]", line)
            for sentence in re.split(r"(?<=[.!?])\s+(?=[A-ZÄÖÜ„])", clean):
                count = len(re.findall(r"\w+", sentence))
                if count > MAX_SENTENCE_WORDS:
                    report(rel, number, f"Satz mit {count} Wörtern (höchstens {MAX_SENTENCE_WORDS})")


# --- Ablage ------------------------------------------------------------------

# Neue Dokumente sind eine bewusste Entscheidung: eintragen statt einfach anlegen (Regeln in AGENTS.md).
ALLOWED_MARKDOWN = {
    "README.md", "AGENTS.md", "CLAUDE.md", "GEMINI.md", ".github/copilot-instructions.md",
    "docs/branding.md",  # ohne Budget, besteht vor allem aus Bildern und Farbwerten
    "docs/adr/README.md", "docs/adr/adr-template.md",
    "docs/team/kursvorgaben.md", "docs/team/teamfragen.md",
    "docs/team/github-workflow.md", "docs/team/ai-protokoll.md",
    ".github/pull_request_template.md",
} | set(WORD_BUDGETS)
ALLOWED_DOC_DIRS = {"adr", "team", "assets"}
CODE_DIRS = {"frontend", "backend", "infra", "node_modules", "target", "dist", ".git"}


def check_structure():
    for path in (ROOT / "docs").iterdir():
        if path.is_dir() and path.name not in ALLOWED_DOC_DIRS:
            report(f"docs/{path.name}/", 0, "Neuer Ordner in docs/; nur adr/, team/ und assets/ vorgesehen")
    for path in sorted(ROOT.rglob("*.md")):
        rel = path.relative_to(ROOT).as_posix()
        if CODE_DIRS.intersection(path.relative_to(ROOT).parts):
            continue
        if re.fullmatch(r"docs/adr/\d{4}-[a-z0-9-]+\.md", rel) or re.fullmatch(r"\.agents/skills/[a-z0-9-]+/SKILL\.md", rel):
            continue
        if rel not in ALLOWED_MARKDOWN:
            report(rel, 0, "Neues Dokument: in ein bestehendes einarbeiten oder bewusst in scripts/check-docs.py eintragen "
                           "(Kursabgaben mit Wortbudget in docs/, Team-Internes in docs/team/)")


def check_protocol():
    rel = "docs/team/ai-protokoll.md"
    text = read(rel)
    for number, line in enumerate(text.split("\n"), 1):
        if not re.match(r"\| \d{2}\.\d{2}\.\d{4} \|", line):
            continue
        result = line.rstrip(" |").rsplit(" | ", 1)[-1]
        sentences = [s for s in re.split(r"(?<=[.!?])\s+(?=[A-ZÄÖÜ„])", result) if s.strip()]
        if len(sentences) > 2:
            report(rel, number, f"Protokolleintrag mit {len(sentences)} Sätzen (höchstens 2 laut AGENTS.md)")


# --- ADR-Status --------------------------------------------------------------

def check_adrs():
    index = read("docs/adr/README.md")
    rows = dict(re.findall(r"^\| \[(\d{4})\]\([^)]*\) \|.*\| (\w+)", index, flags=re.M))
    for path in sorted((ROOT / "docs/adr").glob("[0-9][0-9][0-9][0-9]-*.md")):
        number = path.name[:4]
        status = re.search(r'^status: "(\w+)"', path.read_text(encoding="utf-8"), flags=re.M)
        rel = path.relative_to(ROOT).as_posix()
        if not status:
            report(rel, 1, "Status im Frontmatter fehlt")
        elif number not in rows:
            report("docs/adr/README.md", 0, f"ADR-{number} fehlt in der Übersicht")
        elif rows[number].lower() != status.group(1).lower():
            report("docs/adr/README.md", 0, f"ADR-{number}: Übersicht „{rows[number]}“, ADR „{status.group(1)}“")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    check_required()
    check_links()
    req = read("docs/requirements.md")
    prio = requirement_priorities(req)
    check_mvp(req, prio)
    check_story_map(req, prio)
    check_personas(prio)
    check_terms(req)
    check_adrs()
    check_length()
    check_structure()
    check_protocol()
    for finding in findings:
        print(finding)
    print(f"{len(findings)} Befund(e)" if findings else "Keine Befunde")
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
