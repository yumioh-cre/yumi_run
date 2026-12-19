from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from datetime import date, timedelta
import json, random, subprocess, os, shutil, threading

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("DASHBOARD_DATA_DIR", ROOT / "data"))
DATA.mkdir(parents=True, exist_ok=True)
LOCK = threading.Lock()
TYPES = ["달리기", "트레일러닝", "수영", "사이클"]

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
_schema_lock = threading.Lock()
_schema_ready = False

def database_connection():
    import psycopg
    global _schema_ready
    connection = psycopg.connect(DATABASE_URL, connect_timeout=15)
    try:
        if not _schema_ready:
            with _schema_lock:
                if not _schema_ready:
                    with connection.cursor() as cursor:
                        cursor.execute("""CREATE TABLE IF NOT EXISTS stride_snapshots (
                            name text PRIMARY KEY, payload jsonb NOT NULL,
                            updated_at timestamptz NOT NULL DEFAULT now()
                        )""")
                    connection.commit()
                    _schema_ready = True
        return connection
    except Exception:
        connection.close()
        raise

def read(name, default):
    if DATABASE_URL:
        with database_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT payload FROM stride_snapshots WHERE name = %s", (name,))
                row = cursor.fetchone()
                return row[0] if row else default
    try:
        return json.loads((DATA / name).read_text())
    except (OSError, ValueError):
        return default

def save(name, value):
    if DATABASE_URL:
        from psycopg.types.json import Jsonb
        with database_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("""INSERT INTO stride_snapshots (name, payload)
                    VALUES (%s, %s) ON CONFLICT (name) DO UPDATE
                    SET payload = EXCLUDED.payload, updated_at = now()""", (name, Jsonb(value)))
        return
    temp = DATA / (name + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False))
    temp.replace(DATA / name)

def demo():
    rng = random.Random(24)
    today = date.today()
    acts = []
    for i in range(180):
        day = today - timedelta(days=i)
        if i == 0 or rng.random() < .67:
            kind = rng.choices(TYPES, [52, 17, 14, 17])[0]
            distance = round(rng.uniform(*{"달리기": (4, 14), "트레일러닝": (8, 22), "수영": (1, 3), "사이클": (20, 65)}[kind]), 2)
            acts.append(dict(id=i, date=day.isoformat(), type=kind, km=distance, minutes=round(distance * {"달리기": 6, "트레일러닝": 9, "수영": 24, "사이클": 3}[kind]), name=kind))
    metrics = [dict(date=(today-timedelta(days=i)).isoformat(), vo2=round(49-i*.022 + rng.random()*.7, 1), resting=52+rng.randrange(4), hrv=55+rng.randrange(9)) for i in range(90)]
    return dict(activities=acts, metrics=metrics, wellness=dict(resting=54, steps=8432, date=today.isoformat()), source="demo")

def classify(t):
    if "trail" in t: return "트레일러닝"
    if "running" in t or t in ("run", "treadmill"): return "달리기"
    if "swim" in t: return "수영"
    if any(x in t for x in ("cycling", "biking", "bicycle", "mountain_bike", "road_bike", "indoor_bike", "bike")): return "사이클"
    return None

def cli(*args):
    executable = ROOT / ".venv" / "bin" / "gc-personal"
    cmd = str(executable) if executable.exists() else shutil.which("gc-personal")
    if not cmd: raise ValueError("공식 Garmin Python 클라이언트를 먼저 설치해 주세요. README를 참고하세요.")
    result = subprocess.run([cmd, "--quiet", *args], capture_output=True, text=True, timeout=120)
    if result.returncode: raise ValueError("Garmin 데이터를 가져오지 못했습니다. 개인 API 키와 연결 상태를 확인해 주세요.")
    return json.loads(result.stdout)

def training_fields(row):
    """Keep only numeric training fields supplied by Garmin."""
    fields = {
        "load": ("activityTrainingLoad",),
        "aerobic": ("aerobicTrainingEffect",),
        "anaerobic": ("anaerobicTrainingEffect",),
        "threshold_hr": ("lactateThresholdHeartRate", "lactateThresholdBpm"),
        "threshold_speed": ("lactateThresholdSpeed",),
        "elevation": ("elevationGain",),
        "avg_hr": ("averageHR",),
        "power": ("avgPower",),
    }
    result = {}
    for target, keys in fields.items():
        for key in keys:
            value = row.get(key)
            if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0:
                result[target] = value
                break
    return result

def sync():
    with LOCK:
        end = date.today()
        start = end - timedelta(days=179)
        activities = []
        offset = 0
        while True:
            raw = cli("activities", "--start", str(offset), "--limit", "100", "--start-date", start.isoformat(), "--end-date", end.isoformat())
            rows = raw if isinstance(raw, list) else raw.get("activities", [])
            for a in rows:
                typ = a.get("activityType") or {}
                key = typ.get("typeKey", "") if isinstance(typ, dict) else str(typ)
                kind = classify(key.lower())
                day = (a.get("startTimeLocal") or "")[:10]
                if kind and day:
                    activity = dict(id=a.get("activityId"), date=day, type=kind, km=round((a.get("distance") or 0)/1000, 3), minutes=round((a.get("duration") or 0)/60, 1), name=a.get("activityName") or kind)
                    activity.update(training_fields(a))
                    activities.append(activity)
            if len(rows) < 100: break
            offset += len(rows)
            if offset >= 10000: raise ValueError("활동 조회 한도를 초과했습니다.")
        # Some fields are returned only in activity details. Limit extra calls.
        recent = sorted(activities, key=lambda a: a["date"], reverse=True)
        detail_count = 0
        for activity in recent:
            if activity["date"] < (end-timedelta(days=27)).isoformat() or detail_count >= 12:
                break
            if not activity.get("id") or all(k in activity for k in ("load", "aerobic", "anaerobic")):
                continue
            detail_count += 1
            try:
                detail = cli("activity", str(activity["id"]))
                if isinstance(detail, dict):
                    summary = detail.get("summaryDTO") or {}
                    activity.update(training_fields(detail))
                    if isinstance(summary, dict): activity.update(training_fields(summary))
            except (ValueError, OSError, subprocess.SubprocessError):
                pass
        raw = cli("vo2-max", "--start-date", start.isoformat(), "--end-date", end.isoformat())
        metrics = []
        def collect(node, inherited_day=None):
            if isinstance(node, list):
                for item in node: collect(item, inherited_day)
            elif isinstance(node, dict):
                day = node.get("calendarDate") or inherited_day
                value = node.get("vo2MaxPreciseValue") or node.get("vo2MaxValue")
                if value and day and ("generic" in str(node.get("sport") or "generic").lower() or "running" in str(node.get("sport") or "").lower()):
                    metrics.append(dict(date=day[:10], vo2=value))
                for child in node.values():
                    if isinstance(child, (dict, list)): collect(child, day)
        collect(raw)
        wellness = {}
        try:
            summaries = cli("daily-summaries", "--start-date", (end-timedelta(days=7)).isoformat(), "--end-date", end.isoformat())
            if isinstance(summaries, list):
                for item in sorted(summaries, key=lambda x: x.get("calendarDate") or "", reverse=True):
                    if item.get("restingHeartRate") and "resting" not in wellness:
                        wellness["resting"] = item["restingHeartRate"]
                        wellness["date"] = item.get("calendarDate")
                    if item.get("totalSteps") is not None and "steps" not in wellness:
                        wellness["steps"] = item["totalSteps"]
        except (ValueError, OSError, subprocess.SubprocessError):
            pass
        recovery = {}
        since = (end-timedelta(days=27)).isoformat()
        recovery_commands = (("hrv-summaries", "hrv"), ("sleep-summaries", "sleep")) if os.environ.get("PUBLISH_RECOVERY_METRICS") == "true" else ()
        for command, key in recovery_commands:
            try:
                response = cli(command, "--start-date", since, "--end-date", end.isoformat())
                if isinstance(response, list):
                    rows = []
                    for item in response:
                        if not isinstance(item, dict): continue
                        summary = item.get("hrvSummary") or item.get("dailySleepDTO") or item
                        if not isinstance(summary, dict): continue
                        day = item.get("calendarDate") or summary.get("calendarDate")
                        if not day: continue
                        value = (summary.get("lastNightAvg") or summary.get("weeklyAvg")) if key == "hrv" else summary.get("sleepTimeSeconds")
                        if isinstance(value, (int, float)) and value > 0:
                            rows.append({"date": str(day)[:10], "value": round(value / 3600, 2) if key == "sleep" else value})
                    recovery[key] = rows
            except (ValueError, OSError, subprocess.SubprocessError):
                pass
        save("garmin.json", dict(activities=activities, metrics=metrics, wellness=wellness, recovery=recovery, source="garmin", synced=__import__("datetime").datetime.now().isoformat(timespec="minutes")))

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "static"), **kwargs)
    def reply(self, obj, code=200):
        body=json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        if self.path == "/api/dashboard":
            self.reply(dict(**read("garmin.json", demo()), races=read("races.json", [])))
        else: super().do_GET()
    def do_POST(self):
        if self.headers.get("Origin") and self.headers["Origin"] != "http://" + self.headers.get("Host", ""):
            return self.reply({"error":"요청을 처리할 수 없습니다."}, 403)
        try:
            if self.path == "/api/sync":
                sync()
                return self.reply({"ok": True})
            if self.path == "/api/races":
                n=int(self.headers.get("Content-Length", "0"))
                if n > 100000: raise ValueError("입력 크기가 너무 큽니다.")
                races=json.loads(self.rfile.read(n))
                if not isinstance(races, list) or len(races)>100: raise ValueError("대회 목록을 확인해 주세요.")
                for r in races:
                    date.fromisoformat(r["date"])
                    if not isinstance(r["name"], str) or not r["name"].strip(): raise ValueError("대회 이름을 입력해 주세요.")
                save("races.json", races)
                return self.reply({"ok":True})
            self.reply({"error":"찾을 수 없습니다."},404)
        except (ValueError, KeyError, OSError, subprocess.SubprocessError) as e:
            self.reply({"error":str(e)},400)

if __name__ == "__main__":
    print("Garmin Dashboard · http://127.0.0.1:8765", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
