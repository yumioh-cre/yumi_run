from pathlib import Path
from time import monotonic
from threading import Lock
import subprocess
import json
from flask import Flask, jsonify, send_from_directory
import dashboard_core as core

ROOT = Path(__file__).resolve().parent
app = Flask(__name__, static_folder=None)
refresh_lock = Lock()
last_refresh = 0.0
initial = json.loads((ROOT / "initial-dashboard.json").read_text())

def snapshot():
    data = core.read("garmin.json", initial)
    data["races"] = core.read("races.json", initial.get("races", []))
    data["activities"] = [
        {k: a[k] for k in ("date", "type", "km", "minutes") if k in a}
        for a in data.get("activities", [])
    ]
    return data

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
    except (ValueError, OSError, subprocess.SubprocessError):
        return jsonify(error="Garmin 동기화에 실패했습니다. Render 로그와 API 연결을 확인해 주세요."), 502
    finally:
        refresh_lock.release()
