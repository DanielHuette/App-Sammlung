import hashlib
import hmac
import json
import mimetypes
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(os.environ.get("FLIRT_WEB", "/app/web"))
DATA = Path(os.environ.get("FLIRT_DATEN", "/data"))
PASSWORD = os.environ.get("FLIRT_PASSWORT", "")
PUBLIC_DEMO = not PASSWORD
API_KEY = os.environ["ANTHROPIC_API_KEY"]
MODEL = os.environ.get("FLIRT_MODELL", "claude-haiku-5-5")
MONTHLY_LIMIT_USD = float(os.environ.get("FLIRT_MONATSLIMIT_USD", "5"))
DAILY_LIMIT_USD = float(os.environ.get("FLIRT_TAGESLIMIT_USD", "1"))
MESSAGES_PER_VISITOR = int(os.environ.get("FLIRT_NACHRICHTEN_PRO_TAG", "20"))
DEMO_PROMPT_LIMIT = 12_000
DEMO_MAX_TOKENS = 1200
PRICE_IN_PER_MTOK = float(os.environ.get("FLIRT_PREIS_EIN", "1"))
PRICE_OUT_PER_MTOK = float(os.environ.get("FLIRT_PREIS_AUS", "5"))
COOKIE = "ft"
TOKEN = hmac.new(PASSWORD.encode(), b"flirttrainer", hashlib.sha256).hexdigest()
PUBLIC = {"/manifest.webmanifest", "/sw.js", "/icon-192.png", "/icon-512.png", "/robots.txt"}

lock = threading.Lock()
failed_logins: list[float] = []
visitor_messages: dict[str, int] = {}
visitor_day = [""]

LOGIN_PAGE = """<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><meta name="theme-color" content="#7a1f3d">
<link rel="manifest" href="/manifest.webmanifest"><title>Flirttrainer</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#7a1f3d;font:16px/1.5 system-ui,Roboto,sans-serif;color:#22161a}
form{background:#fff;border-radius:28px;padding:28px;width:min(92vw,360px);display:grid;gap:14px}
h1{margin:0;font-size:24px}input{font:inherit;font-size:16px;padding:14px;border:2px solid #ecd6d0;border-radius:12px}
button{font:inherit;font-weight:600;min-height:48px;border:0;border-radius:999px;background:#7a1f3d;color:#fff}
p{margin:0;color:#b3261e;min-height:1.5em}</style></head><body>
<form method="post" action="/login"><h1>Flirttrainer</h1><input type="password" name="passwort" placeholder="Passwort" autocomplete="current-password" autofocus required>
<button>Anmelden</button><p>__FEHLER__</p></form></body></html>"""


def month_key() -> str:
    return time.strftime("%Y-%m")


def read_json(path: Path, default):
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path: Path, value) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False), "utf-8")
    tmp.replace(path)


def day_key() -> str:
    return time.strftime("%Y-%m-%d")


def spent(key: str) -> float:
    return read_json(DATA / "kosten.json", {}).get(key, 0.0)


def add_cost(usd: float) -> None:
    with lock:
        costs = read_json(DATA / "kosten.json", {})
        for key in (month_key(), day_key()):
            costs[key] = round(costs.get(key, 0.0) + usd, 6)
        write_json(DATA / "kosten.json", costs)


def limit_reached() -> bool:
    return spent(month_key()) >= MONTHLY_LIMIT_USD or (PUBLIC_DEMO and spent(day_key()) >= DAILY_LIMIT_USD)


def count_visitor_message(visitor: str) -> bool:
    with lock:
        if visitor_day[0] != day_key():
            visitor_day[0] = day_key()
            visitor_messages.clear()
        used = visitor_messages.get(visitor, 0)
        if used >= MESSAGES_PER_VISITOR:
            return False
        visitor_messages[visitor] = used + 1
        return True


def ask_model(prompt: str) -> str:
    body = json.dumps({
        "model": MODEL,
        "max_tokens": DEMO_MAX_TOKENS if PUBLIC_DEMO else 2500,
        "thinking": {"type": "disabled"},
        "messages": [{"role": "user", "content": prompt}],
    }).encode()
    request = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=body,
        headers={"x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        answer = json.load(response)
    usage = answer.get("usage", {})
    add_cost(usage.get("input_tokens", 0) / 1e6 * PRICE_IN_PER_MTOK + usage.get("output_tokens", 0) / 1e6 * PRICE_OUT_PER_MTOK)
    return "".join(part.get("text", "") for part in answer.get("content", []) if part.get("type") == "text")


class Handler(BaseHTTPRequestHandler):
    server_version = "Flirttrainer"

    def log_message(self, *_):
        pass

    def visitor(self) -> str:
        address = self.headers.get("X-Forwarded-For", self.client_address[0]).split(",")[0].strip()
        return hashlib.sha256(f"{day_key()}{address}".encode()).hexdigest()

    def logged_in(self) -> bool:
        if PUBLIC_DEMO:
            return True
        for part in self.headers.get("Cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == COOKIE and hmac.compare_digest(value, TOKEN):
                return True
        return False

    def send(self, status: int, body: bytes, content_type: str, extra: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if not PUBLIC_DEMO:
            self.send_header("X-Robots-Tag", "noindex, nofollow")
        self.send_header("Cache-Control", "no-cache")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status: int, value) -> None:
        self.send(status, json.dumps(value, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def login_page(self, error: str = "") -> None:
        self.send(200, LOGIN_PAGE.replace("__FEHLER__", error).encode(), "text/html; charset=utf-8")

    def body(self) -> bytes:
        length = int(self.headers.get("Content-Length", "0"))
        return self.rfile.read(min(length, 2_000_000))

    def do_GET(self):
        path = urllib.parse.urlsplit(self.path).path
        if path == "/login" and not PUBLIC_DEMO:
            return self.login_page()
        if path not in PUBLIC and not self.logged_in():
            if path.startswith("/api/"):
                return self.send_json(401, {"fehler": "abgemeldet"})
            return self.send(302, b"", "text/plain", {"Location": "/login"})
        if path == "/api/stand":
            return self.send_json(200, {} if PUBLIC_DEMO else read_json(DATA / "stand.json", {}))
        if path == "/api/kosten":
            return self.send_json(200, {"monat": round(spent(month_key()), 4), "limit": MONTHLY_LIMIT_USD})
        file = (WEB / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
        if WEB.resolve() not in file.parents or not file.is_file():
            return self.send(404, b"Nicht gefunden", "text/plain; charset=utf-8")
        content_type = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        if file.suffix == ".webmanifest":
            content_type = "application/manifest+json"
        if content_type.startswith("text/") or content_type.endswith(("javascript", "json")):
            content_type += "; charset=utf-8"
        self.send(200, file.read_bytes(), content_type)

    def do_POST(self):
        path = urllib.parse.urlsplit(self.path).path
        if path == "/login" and not PUBLIC_DEMO:
            now = time.time()
            with lock:
                failed_logins[:] = [t for t in failed_logins if now - t < 3600]
                blocked = len(failed_logins) >= 10
            if blocked:
                return self.login_page("Zu viele Versuche. Bitte später nochmal.")
            password = urllib.parse.parse_qs(self.body().decode()).get("passwort", [""])[0]
            if not hmac.compare_digest(password, PASSWORD):
                with lock:
                    failed_logins.append(now)
                time.sleep(1)
                return self.login_page("Passwort falsch.")
            cookie = f"{COOKIE}={TOKEN}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax"
            return self.send(303, b"", "text/plain", {"Location": "/", "Set-Cookie": cookie})
        if not self.logged_in():
            return self.send_json(401, {"fehler": "abgemeldet"})
        if path == "/api/stand" and PUBLIC_DEMO:
            return self.send_json(200, {"ok": True})
        if path == "/api/stand":
            try:
                value = json.loads(self.body())
            except ValueError:
                return self.send_json(400, {"fehler": "ungültig"})
            with lock:
                write_json(DATA / "stand.json", value)
            return self.send_json(200, {"ok": True})
        if path == "/api/ki":
            if limit_reached():
                return self.send_json(402, {"fehler": "limit"})
            try:
                prompt = json.loads(self.body()).get("prompt", "")
            except ValueError:
                return self.send_json(400, {"fehler": "ungültig"})
            prompt_limit = DEMO_PROMPT_LIMIT if PUBLIC_DEMO else 30_000
            if not isinstance(prompt, str) or not prompt or len(prompt) > prompt_limit:
                return self.send_json(400, {"fehler": "ungültig"})
            if PUBLIC_DEMO and not count_visitor_message(self.visitor()):
                return self.send_json(402, {"fehler": "limit"})
            try:
                return self.send_json(200, {"text": ask_model(prompt)})
            except urllib.error.HTTPError as error:
                status = 429 if error.code in (429, 529) else 502
                return self.send_json(status, {"fehler": f"modell {error.code}"})
            except (urllib.error.URLError, TimeoutError):
                return self.send_json(502, {"fehler": "nicht erreichbar"})
        self.send_json(404, {"fehler": "unbekannt"})


if __name__ == "__main__":
    DATA.mkdir(parents=True, exist_ok=True)
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
