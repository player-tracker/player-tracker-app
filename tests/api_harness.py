"""Shared harness for the billing and parent-portal tests.

Starts the real API service (server.js) against the development Supabase
project, exactly as a client would use it, and gives the tests plain HTTP
helpers. No mocks: every check below goes through the API into Postgres with
row level security in force.
"""
import json
import os
import random
import socket
import string
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUPA_URL = os.environ.get("SUPA_URL", "https://kukavjgvyysjcukxdiit.supabase.co")
SUPA_KEY = os.environ.get("SUPA_KEY", "sb_publishable_cRF9ZsrnCVN75rpfWcImaQ_oQP3KyfA")
PASSWORD = "TestPassw0rd!2026"
PLATFORM_ADMIN_EMAIL = "platform-admin@pt-test.local"  # password is in the vault, not here

results = []


def rec(name, ok, detail=""):
    results.append((name, ok, detail))
    tag = "PASS " if ok else "FAIL "
    print(tag + name + ((" :: " + str(detail)[:300]) if detail else ""))
    return ok


def pending(name, why):
    results.append((name, None, why))
    print("PEND " + name + " :: " + why)


def summary():
    passed = sum(1 for _, ok, _ in results if ok is True)
    failed = sum(1 for _, ok, _ in results if ok is False)
    skipped = sum(1 for _, ok, _ in results if ok is None)
    print(f"\n{passed} passed, {failed} failed, {skipped} pending, {len(results)} total")
    return 0 if failed == 0 else 1


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


class Api:
    """Runs server.js on a free port and talks to it over HTTP."""

    def __init__(self):
        self.port = free_port()
        self.proc = None
        self.env = {
            **os.environ,
            "PORT": str(self.port),
            "SUPA_URL": SUPA_URL,
            "SUPA_KEY": SUPA_KEY,
            "BILLING_PROVIDER": "stub",
        }

    def start(self):
        self.proc = subprocess.Popen(
            ["node", "api/server.js"], cwd=ROOT, env=self.env,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        )
        for _ in range(60):
            try:
                st, _ = self.call("GET", "/api/health")
                if st == 200:
                    return self
            except Exception:
                pass
            time.sleep(0.2)
        out = b""
        if self.proc and self.proc.poll() is not None and self.proc.stdout:
            out = self.proc.stdout.read() or b""
        raise SystemExit("api did not start: " + out.decode("utf-8", "replace")[:800])

    def stop(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()

    def call(self, method, path, token=None, body=None):
        url = f"http://127.0.0.1:{self.port}{path}"
        return _http(method, url, token=token, body=body)

    def __enter__(self):
        return self.start()

    def __exit__(self, *exc):
        self.stop()


def _http(method, url, token=None, body=None, extra_headers=None, apikey=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("Content-Type", "application/json")
    if apikey:
        r.add_header("apikey", apikey)
    if token:
        r.add_header("Authorization", "Bearer " + token)
    for k, v in (extra_headers or {}).items():
        r.add_header(k, v)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            raw = resp.read().decode()
            return resp.status, (json.loads(raw) if raw.strip() else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, (json.loads(raw) if raw.strip() else None)
        except Exception:
            return e.code, raw


def rest(method, table, token=None, body=None, query="", prefer=None, apikey=None):
    """Direct PostgREST, used only to set up data the way the app would."""
    url = f"{SUPA_URL}/rest/v1/{table}{query}"
    headers = {"apikey": apikey or SUPA_KEY}
    if prefer:
        headers["Prefer"] = prefer
    return _http(method, url, token=token, body=body, extra_headers=headers, apikey=apikey or SUPA_KEY)


def rpc(fn, body, token=None, apikey=None):
    url = f"{SUPA_URL}/rest/v1/rpc/{fn}"
    return _http("POST", url, token=token, body=body, apikey=apikey or SUPA_KEY)


def signup(tag):
    email = f"{tag}-{''.join(random.choices(string.ascii_lowercase, k=10))}@pt-test.local"
    st, body = _http(
        "POST", f"{SUPA_URL}/auth/v1/signup",
        body={"email": email, "password": PASSWORD}, apikey=SUPA_KEY,
    )
    if st not in (200, 201) or not isinstance(body, dict) or "access_token" not in body:
        raise SystemExit(f"signup failed for {tag}: {st} {body}")
    return {"email": email, "token": body["access_token"], "uid": body["user"]["id"]}


def signin(email, password=PASSWORD):
    st, body = _http(
        "POST", f"{SUPA_URL}/auth/v1/token?grant_type=password",
        body={"email": email, "password": password}, apikey=SUPA_KEY,
    )
    if st != 200:
        raise SystemExit(f"signin failed for {email}: {st} {body}")
    return body["access_token"]


def make_academy(owner, name):
    st, ac = rest("POST", "academies", owner["token"], {"name": name}, prefer="return=representation")
    if st not in (200, 201):
        raise SystemExit(f"academy create failed: {st} {ac}")
    aid = ac[0]["id"]
    st, m = rest("POST", "members", owner["token"],
                 {"academy_id": aid, "user_id": owner["uid"], "role": "owner"},
                 prefer="return=representation")
    if st not in (200, 201):
        raise SystemExit(f"membership create failed: {st} {m}")
    return aid


def register_academy(api, tag, name, trial=True):
    """Create an owner the way the product does: POST /api/register, then the
    self-service trial, so the academy really has the paid features under test."""
    email = f"{tag}-{''.join(random.choices(string.ascii_lowercase, k=10))}@pt-test.local"
    st, body = api.call("POST", "/api/register", body={"academy": name, "email": email, "password": PASSWORD})
    if st not in (200, 201) or not isinstance(body, dict) or "token" not in body:
        raise SystemExit(f"register failed for {tag}: {st} {body}")
    token = body["token"]
    st, user = _http("GET", f"{SUPA_URL}/auth/v1/user", token=token, apikey=SUPA_KEY)
    if st != 200:
        raise SystemExit(f"user lookup failed: {st} {user}")
    if trial:
        # the product's own self-service trial, not a direct function call
        st, res = api.call("POST", "/api/trial", token=token)
        if st not in (200, 201, 204):
            raise SystemExit(f"POST /api/trial failed: {st} {res}")
    return {"email": email, "token": token, "uid": user["id"], "aid": body["academy_id"]}


def create(token, table, body, query=""):
    st, rows = rest("POST", table, token, body, query=query, prefer="return=representation")
    if st not in (200, 201):
        raise SystemExit(f"{table} create failed: {st} {rows}")
    return rows[0]


def schema_has(table):
    """True when the migration that adds this table has been applied."""
    st, body = rest("GET", table, None, query="?select=*&limit=1")
    if st in (200, 206):
        return True
    msg = json.dumps(body) if not isinstance(body, str) else body
    return not ("PGRST205" in msg or "does not exist" in msg or "schema cache" in msg)
