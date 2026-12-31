"""Public, sampled production availability. Does not read credentials or private diagnostics."""
from datetime import datetime, timedelta, timezone
import argparse
import json
import os
from pathlib import Path
import re
import time
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree as ET

BASE = "https://app.jausi.at"
INTERVAL_MINUTES = 15
RETENTION_DAYS = 30
MAX_SAMPLES = 3000
STATUS_URL = "https://jausi.at/status/"
VERSION = re.compile(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:\.(0|[1-9][0-9]*))?\Z")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


OPENER = build_opener(NoRedirect())


def iso(value):
    return value.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_time(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def json_get(url):
    request = Request(url, headers={"Accept": "application/json", "User-Agent": "Jausi-Monitor/1"})
    with OPENER.open(request, timeout=8) as response:
        content_type = response.headers.get_content_type()
        if response.status != 200 or not (content_type == "application/json" or content_type.endswith("+json")):
            raise ValueError("Unexpected response")
        raw = response.read(4097)
        if len(raw) > 4096:
            raise ValueError("Response too large")
        payload = json.loads(raw)
        if not isinstance(payload, dict):
            raise ValueError("Unexpected payload")
        return payload


def probe(now):
    start = time.monotonic()
    try:
        if json_get(BASE + "/actuator/health").get("status") != "UP":
            raise ValueError("Health not UP")
        latency = round((time.monotonic() - start) * 1000)
    except (OSError, ValueError):
        return {"at": iso(now), "state": "DOWN", "latencyMs": None, "version": None}
    version = None
    try:
        candidate = json_get(BASE + "/status-version.json").get("version")
        if isinstance(candidate, str) and len(candidate) <= 32 and VERSION.fullmatch(candidate):
            version = candidate
    except (OSError, ValueError):
        pass
    return {"at": iso(now), "state": "UP", "latencyMs": latency, "version": version}


def valid_sample(value, oldest, now):
    if not isinstance(value, dict) or value.get("state") not in {"UP", "DOWN"}:
        return None
    try:
        stamp = parse_time(value["at"])
        if not oldest <= stamp <= now:
            return None
    except (ValueError, KeyError, TypeError):
        return None
    latency = value.get("latencyMs")
    if type(latency) is not int or not 0 <= latency <= 60000:
        latency = None
    version = value.get("version")
    if not isinstance(version, str) or len(version) > 32 or not VERSION.fullmatch(version):
        version = None
    return {"at": iso(stamp), "state": value["state"], "latencyMs": latency, "version": version}


def update(previous, sample, now):
    oldest = now - timedelta(days=RETENTION_DAYS)
    records = previous.get("samples", [])
    samples = [v for row in records if (v := valid_sample(row, oldest, now))]
    unique = {row["at"]: row for row in samples}
    unique[sample["at"]] = sample
    samples = sorted(unique.values(), key=lambda row: row["at"])[-MAX_SAMPLES:]
    confirmed = previous.get("confirmedState")
    if confirmed not in {"UP", "DOWN"}:
        confirmed = None
    incidents = []
    for item in previous.get("incidents", []):
        if not isinstance(item, dict) or item.get("state") not in {"UP", "DOWN"}:
            continue
        try:
            stamp = parse_time(item["at"])
            if oldest <= stamp <= now:
                incidents.append({"at": iso(stamp), "state": item["state"]})
        except (ValueError, KeyError, TypeError):
            continue
    event = None
    # Confirm an initial outage or a change only after two nearby samples.
    if confirmed is None and sample["state"] == "UP":
        confirmed = "UP"
    elif len(samples) >= 2 and samples[-2]["state"] == sample["state"] and (
        parse_time(sample["at"]) - parse_time(samples[-2]["at"]) <= timedelta(minutes=45)
    ) and sample["state"] != confirmed:
        confirmed = sample["state"]
        event = {"at": sample["at"], "state": confirmed}
        incidents.append(event)
    count = len(samples)
    observed = sum(row["state"] == "UP" for row in samples)
    # Samples, not a time-weighted SLA. Last version is not silently carried across an outage.
    return ({
        "schemaVersion": 1,
        "checkedAt": sample["at"],
        "state": sample["state"],
        "version": sample["version"],
        "latencyMs": sample["latencyMs"],
        "intervalMinutes": INTERVAL_MINUTES,
        "windowDays": RETENTION_DAYS,
        "availabilityPercent": round(100 * observed / count, 3),
        "sampleCount": count,
        "confirmedState": confirmed,
        "samples": samples,
        "incidents": incidents[-100:],
    }, event)


def atom(document):
    ns = "http://www.w3.org/2005/Atom"
    ET.register_namespace("", ns)
    root = ET.Element(f"{{{ns}}}feed")
    def add(parent, name, value):
        ET.SubElement(parent, f"{{{ns}}}{name}").text = value
    add(root, "id", STATUS_URL)
    add(root, "title", "Jausi availability incidents")
    add(root, "updated", document["checkedAt"])
    ET.SubElement(root, f"{{{ns}}}link", {"href": STATUS_URL})
    author = ET.SubElement(root, f"{{{ns}}}author")
    add(author, "name", "Jausi monitoring")
    for event in reversed(document["incidents"]):
        entry = ET.SubElement(root, f"{{{ns}}}entry")
        add(entry, "id", STATUS_URL + "#" + event["at"])
        add(entry, "updated", event["at"])
        add(entry, "title", "Jausi " + ("recovered" if event["state"] == "UP" else "unavailable"))
        add(entry, "summary", "Two consecutive external availability observations confirmed the change.")
        ET.SubElement(entry, f"{{{ns}}}link", {"href": STATUS_URL})
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def validate_alert(url, token):
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or not parsed.path.strip("/") or parsed.query or parsed.fragment or not token
            or any(ch.isspace() for ch in token)):
        raise ValueError("An authenticated HTTPS ntfy topic is required")


def notify(event):
    url, token = os.environ.get("NTFY_URL", ""), os.environ.get("NTFY_TOKEN", "")
    if not url and not token:
        return
    validate_alert(url, token)
    title = "Jausi recovered" if event["state"] == "UP" else "Jausi unavailable"
    request = Request(url, method="POST", data=title.encode(), headers={
        "Authorization": "Bearer " + token, "Title": title, "Click": STATUS_URL,
        "Priority": "3" if event["state"] == "UP" else "4",
    })
    try:
        with OPENER.open(request, timeout=8) as response:
            if response.status != 200:
                raise ValueError("Notification rejected")
    except (OSError, ValueError):
        # Do not log the URL, token or response body.
        raise SystemExit("ntfy delivery failed")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--notify-event", type=Path)
    args = parser.parse_args()
    if args.notify_event:
        event = json.loads(args.notify_event.read_text())
        if event:
            notify(event)
        return
    path = args.directory / "status.json"
    previous = json.loads(path.read_text()) if path.exists() else {}
    now = datetime.now(timezone.utc)
    document, event = update(previous, probe(now), now)
    path.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    (args.directory / "status.atom").write_bytes(atom(document))
    (args.directory / ".event.json").write_text(json.dumps(event), encoding="utf-8")


if __name__ == "__main__":
    main()
