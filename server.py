from pathlib import Path
from datetime import date
from time import monotonic
from threading import Lock
import subprocess
import json
import os
import psycopg
from flask import Flask, jsonify, send_from_directory, request
import dashboard_core as core

ROOT = Path(__file__).resolve().parent
app = Flask(__name__, static_folder=None)
refresh_lock = Lock()
race_lock = Lock()
last_refresh = 0.0
initial = json.loads((ROOT / "initial-dashboard.json").read_text())

def snapshot():
    data = core.read("garmin.json", initial).copy()
    data["storage"] = "postgres" if core.DATABASE_URL else "temporary"
    if os.environ.get("PUBLISH_RECOVERY_METRICS") != "true":
        data.pop("recovery", None)
    data["races"] = core.read("races.json", initial.get("races", []))
    data["activities"] = [
        {k: a[k] for k in ("date", "type", "km", "minutes", "load", "aerobic", "anaerobic", "threshold_hr", "threshold_speed", "elevation", "avg_hr", "power") if k in a}
        for a in data.get("activities", [])
    ]
    return data

@app.errorhandler(psycopg.Error)
def database_error(error):
    return jsonify(error="데이터베이스에 연결하지 못했습니다. Render의 DATABASE_URL과 Neon 상태를 확인해 주세요."), 503

@app.get("/")
def home():
    return send_from_directory(ROOT / "static", "index.html")

@app.get("/<path:filename>")
def assets(filename):
    return send_from_directory(ROOT / "static", filename)

@app.get("/api/dashboard")
def dashboard():
    return jsonify(snapshot())

@app.post("/api/sync")
def synchronize():
    global last_refresh
    if not refresh_lock.acquire(blocking=False):
        return jsonify(error="동기화가 진행 중입니다. 잠시 후 확인해 주세요."), 409
    try:
        if last_refresh and monotonic() - last_refresh < 30:
            return jsonify(ok=True, cached=True)
        core.sync()
        last_refresh = monotonic()
        return jsonify(ok=True)
    except (ValueError, OSError, subprocess.SubprocessError, psycopg.Error):
        return jsonify(error="Garmin 동기화에 실패했습니다. Render 로그와 API 연결을 확인해 주세요."), 502
    finally:
        refresh_lock.release()

@app.post("/api/races")
def register_races():
    proposed = request.get_json(silent=True)
    if not isinstance(proposed, list) or len(proposed) > 100:
        return jsonify(error="대회 목록을 확인해 주세요."), 400
    cleaned = []
    try:
        for race in proposed:
            name = race["name"].strip()
            day = date.fromisoformat(race["date"]).isoformat()
            kind = race["type"]
            if not name or len(name) > 100 or kind not in core.TYPES:
                raise ValueError()
            cleaned.append({"name": name, "date": day, "type": kind})
    except (ValueError, KeyError, TypeError, AttributeError):
        return jsonify(error="대회 이름, 날짜, 종목을 확인해 주세요."), 400
    with race_lock:
        current = core.read("races.json", initial.get("races", []))
        if cleaned[:len(current)] != current or len(cleaned) != len(current) + 1:
            return jsonify(error="대회 목록이 변경되었습니다. 새로고침 후 다시 등록해 주세요."), 409
        core.save("races.json", cleaned)
    return jsonify(ok=True)
