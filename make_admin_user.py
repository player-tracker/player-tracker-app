import json, os, urllib.request, urllib.error

BASE = "https://kukavjgvyysjcukxdiit.supabase.co"
KEY = "sb_publishable_cRF9ZsrnCVN75rpfWcImaQ_oQP3KyfA"
EMAIL = "admin@pt-test.local"
PASSWORD = "TestPassw0rd!2026"


def call(path, body, token=None):
    data = json.dumps(body).encode()
    r = urllib.request.Request(BASE + path, data=data, method="POST")
    r.add_header("apikey", KEY)
    r.add_header("Content-Type", "application/json")
    if token:
        r.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read().decode() or "null")
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


st, body = call("/auth/v1/signup", {"email": EMAIL, "password": PASSWORD})
if st not in (200, 201):
    st, body = call("/auth/v1/token?grant_type=password", {"email": EMAIL, "password": PASSWORD})
print("auth status", st)
uid = body.get("user", {}).get("id")
print("admin uid:", uid)
