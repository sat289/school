#!/usr/bin/env python3
"""
Swamy High School Cloud Companion Tool (Python 3 — Termux & Desktop)
Uses environment variable FIREBASE_AUTH_TOKEN so no secret is stored in source code.

Commands:
  python school_manager.py import students.csv          # Bulk import (class,roll,name,phone,parentName)
  python school_manager.py export-attendance att.csv    # Export attendance register
  python school_manager.py export-marks marks.csv       # Export FA1–SA2 exam tables summary
  python school_manager.py backup backup.json           # Full non-destructive DB backup
"""
import csv
import json
import os
import sys
import urllib.request

FIREBASE_DB_URL = os.environ.get(
    "FIREBASE_DB_URL",
    "https://school-df2e7-default-rtdb.firebaseio.com",
)
AUTH_TOKEN = os.environ.get("FIREBASE_AUTH_TOKEN", "")


def fb_request(path, method="GET", payload=None):
    url = f"{FIREBASE_DB_URL.rstrip('/')}/{path.lstrip('/')}.json"
    if AUTH_TOKEN:
        url += f"?auth={AUTH_TOKEN}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    if data:
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def bulk_import_students(csv_path):
    count = 0
    with open(csv_path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            cls = row["class"].strip()
            roll = row["roll"].strip()
            key = f"{cls}_{roll}"
            class_id = (row.get("classId") or f"CLS{cls.upper()}-{roll.zfill(2)}").strip()
            fb_request(f"students/{key}", method="PUT", payload={
                "classId": class_id,
                "className": cls,
                "roll": roll,
                "name": row["name"].strip(),
                "parentName": (row.get("parentName") or "").strip(),
                "phone": row["phone"].strip(),
                "photo": "",
                "remarks": ""
            })
            count += 1
    print(f"Uploaded {count} students to Firebase Cloud.")


def export_attendance(out_csv):
    data = fb_request("attendance") or {}
    rows = [r for r in data.values() if isinstance(r, dict)]
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["date", "className", "roll", "classId", "name", "status"])
        writer.writeheader()
        for r in rows:
            writer.writerow({k: r.get(k, "") for k in writer.fieldnames})
    print(f"Exported {len(rows)} attendance records to {out_csv}.")


def export_marks(out_csv):
    tables = fb_request("examTables") or {}
    students = fb_request("students") or {}
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["Class", "Exam", "Class ID", "Roll", "Student Name", "Total Obtained", "Total Max", "Percentage"])
        for t in tables.values():
            if not isinstance(t, dict):
                continue
            subs = t.get("subjects") or []
            total_max = sum(float(s.get("maxMarks", 100)) for s in subs)
            scores = t.get("scores") or {}
            for st_key, st_scores in scores.items():
                st = students.get(st_key, {})
                obt = sum(float(st_scores.get(s["id"], 0) or 0) for s in subs)
                pct = round((obt / total_max) * 100, 2) if total_max else 0
                writer.writerow([
                    t.get("className", ""),
                    t.get("examName", t.get("examId", "")),
                    st.get("classId", st_key),
                    st.get("roll", ""),
                    st.get("name", ""),
                    obt,
                    total_max,
                    f"{pct}%",
                ])
    print(f"Exported examination marks summary to {out_csv}.")


def backup_database(out_json):
    nodes = ["publicConfig", "classes", "teachers", "students", "parents", "attendance", "exams", "examTables", "marks", "homework", "files", "timetable", "notices"]
    dump = {n: fb_request(n) for n in nodes}
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(dump, f, indent=2)
    print(f"Backup saved to {out_json}.")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python school_manager.py [import <csv> | export-attendance <csv> | export-marks <csv> | backup <json>]")
        sys.exit(1)
    cmd, target = sys.argv[1], sys.argv[2]
    if cmd == "import":
        bulk_import_students(target)
    elif cmd == "export-attendance":
        export_attendance(target)
    elif cmd == "export-marks":
        export_marks(target)
    elif cmd == "backup":
        backup_database(target)
    else:
        print("Unknown command.")

