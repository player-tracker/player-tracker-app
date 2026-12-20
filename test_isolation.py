#!/usr/bin/env python3
"""Tenant isolation, role scoping, plan limits and piaster money tests against the live Supabase project."""
import json, os, random, string, sys, urllib.request, urllib.error

BASE = os.environ.get("SUPA_URL", "https://kukavjgvyysjcukxdiit.supabase.co")
KEY = os.environ.get("SUPA_KEY", "sb_publishable_cRF9ZsrnCVN75rpfWcImaQ_oQP3KyfA")

results = []


def rec(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + ((" :: " + str(detail)[:300]) if detail else ""))


def req(method, path, token=None, body=None, prefer=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("apikey", KEY)
    r.add_header("Content-Type", "application/json")
    if token:
        r.add_header("Authorization", "Bearer " + token)
    if prefer:
        r.add_header("Prefer", prefer)
    try:
        with urllib.request.urlopen(r) as resp:
            raw = resp.read().decode()
            return resp.status, (json.loads(raw) if raw.strip() else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed


def signup(tag):
    email = f"{tag}-{''.join(random.choices(string.ascii_lowercase, k=8))}@pt-test.local"
    st, body = req("POST", "/auth/v1/signup", body={"email": email, "password": "TestPassw0rd!2026"})
    if st not in (200, 201) or not isinstance(body, dict) or "access_token" not in body:
        raise SystemExit(f"signup failed for {tag}: {st} {body}")
    return email, body["access_token"], body["user"]["id"]


def rest(table, token, method="GET", body=None, query="", prefer=None):
    return req(method, f"/rest/v1/{table}{query}", token=token, body=body, prefer=prefer)


def make_academy(token, uid, name):
    st, ac = rest("academies", token, "POST", {"name": name}, prefer="return=representation")
    assert st in (200, 201), (st, ac)
    aid = ac[0]["id"]
    st, m = rest("members", token, "POST", {"academy_id": aid, "user_id": uid, "role": "owner"}, prefer="return=representation")
    assert st in (200, 201), (st, m)
    return aid


emailA, tokA, uidA = signup("ownerA")
emailB, tokB, uidB = signup("ownerB")
emailC, tokC, uidC = signup("coachC")
emailP, tokP, uidP = signup("parentP")
rec("signup 4 users", True, f"{emailA} {emailB} {emailC} {emailP}")

aidA = make_academy(tokA, uidA, "Academy A")
aidB = make_academy(tokB, uidB, "Academy B")
rec("create two academies with owners", True, f"A={aidA} B={aidB}")

st, tA = rest("teams", tokA, "POST", {"academy_id": aidA, "name": "U12", "age_group": "U12"}, prefer="return=representation")
rec("A creates team", st in (200, 201), (st, tA))
teamA = tA[0]["id"]

st, pA = rest("players", tokA, "POST", {"academy_id": aidA, "team_id": teamA, "name": "Player A1"}, prefer="return=representation")
rec("A creates player", st in (200, 201), (st, pA))
playerA = pA[0]["id"]

st, tB = rest("teams", tokB, "POST", {"academy_id": aidB, "name": "U14", "age_group": "U14"}, prefer="return=representation")
rec("B creates team", st in (200, 201), (st, tB))

st, rows = rest("teams", tokB, query=f"?id=eq.{teamA}&select=id,name")
rec("B cannot read A's team by id", st == 200 and rows == [], (st, rows))

st, rows = rest("players", tokB, query=f"?id=eq.{playerA}&select=id,name")
rec("B cannot read A's player by id", st == 200 and rows == [], (st, rows))

st, rows = rest("teams", tokB, query=f"?academy_id=eq.{aidA}&select=id")
rec("B cannot list A's teams by academy_id", st == 200 and rows == [], (st, rows))

st, body = rest("players", tokB, "POST", {"academy_id": aidA, "team_id": teamA, "name": "Intruder"}, prefer="return=representation")
rec("B cannot insert a player into A's academy", st in (401, 403), (st, body))

st, body = rest("teams", tokB, "PATCH", {"name": "Hacked"}, query=f"?id=eq.{teamA}", prefer="return=representation")
rec("B cannot update A's team", st == 200 and body == [], (st, body))

st, body = rest("teams", tokB, "DELETE", query=f"?id=eq.{teamA}")
rec("B cannot delete A's team", st in (200, 204) and not body, (st, body))

st, rows = rest("teams", tokA, query="?select=id,name&order=name")
rec("A still sees own team intact", st == 200 and any(r["name"] == "U12" for r in rows), (st, rows))

st, body = rest("teams", tokA, "POST", {"academy_id": aidA, "name": "U16", "age_group": "U16"})
rec("Free plan blocks a second team", st >= 400 and "plan_limit_teams" in json.dumps(body), (st, body))

# ---- platform admin can change the plan; the owner cannot upgrade themselves from the browser
st, body = rest("academies", tokA, "PATCH", {"plan": "pro"}, query=f"?id=eq.{aidA}", prefer="return=representation")
rec("owner cannot self-upgrade the plan", (st == 403) or (st == 200 and body == []), (st, body))

ADMIN_EMAIL = os.environ.get("PT_ADMIN_EMAIL")
ADMIN_PASSWORD = os.environ.get("PT_ADMIN_PASSWORD")
if not (ADMIN_EMAIL and ADMIN_PASSWORD):
    # no admin credentials in this environment: use the product's own one-time Pro trial instead
    st, body = req("POST", "/rest/v1/rpc/start_trial", token=tokA, body={})
    rec("owner starts the one-time Pro trial", st in (200, 204), (st, body))
    st, body = req("POST", "/rest/v1/rpc/start_trial", token=tokA, body={})
    rec("trial cannot be started twice", st >= 400 and "trial_already_used" in json.dumps(body), (st, body))
    tokAdmin = None
else:
    st, admin = req("POST", "/auth/v1/token?grant_type=password", body={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert st == 200, (st, admin)
    tokAdmin = admin["access_token"]
    st, body = req("POST", "/rest/v1/rpc/admin_set_plan", token=tokAdmin, body={"p_academy": aidA, "p_plan": "pro"})
    rec("platform admin upgrades A to pro", st in (200, 204), (st, body))
    st, body = req("POST", "/rest/v1/rpc/admin_set_plan", token=tokA, body={"p_academy": aidA, "p_plan": "pro"})
    rec("owner cannot call admin_set_plan", st >= 400, (st, body))

st, m = rest("members", tokA, "POST", {"academy_id": aidA, "user_id": uidC, "role": "coach", "display_name": "Coach C"}, prefer="return=representation")
rec("A adds coach C", st in (200, 201), (st, m))
st, tc = rest("team_coaches", tokA, "POST", {"team_id": teamA, "user_id": uidC, "academy_id": aidA}, prefer="return=representation")
rec("A assigns coach C to team", st in (200, 201), (st, tc))
st, rows = rest("players", tokC, query="?select=id,name")
rec("Coach sees players of assigned team", st == 200 and len(rows) == 1 and rows[0]["name"] == "Player A1", (st, rows))
st, rows = rest("invoices", tokC, query="?select=id")
rec("Coach cannot see invoices", st == 200 and rows == [], (st, rows))

st, m = rest("members", tokA, "POST", {"academy_id": aidA, "user_id": uidP, "role": "parent"}, prefer="return=representation")
rec("A adds parent P", st in (200, 201), (st, m))
st, pg = rest("player_guardians", tokA, "POST", {"player_id": playerA, "user_id": uidP, "academy_id": aidA}, prefer="return=representation")
rec("A links parent to player", st in (200, 201), (st, pg))
st, rows = rest("players", tokP, query="?select=id,name")
rec("Parent sees only their child", st == 200 and [r["name"] for r in rows] == ["Player A1"], (st, rows))

st, inv = rest("invoices", tokA, "POST", {"academy_id": aidA, "player_id": playerA, "month": "2026-12", "amount_piasters": 35000}, prefer="return=representation")
rec("A creates a 350.00 EGP invoice", st in (200, 201) and inv[0]["amount_piasters"] == 35000, (st, inv))
inv_id = inv[0]["id"]
st, pay = rest("payments", tokA, "POST", {"academy_id": aidA, "invoice_id": inv_id, "date": "2026-12-20", "amount_piasters": 20000, "method": "cash"}, prefer="return=representation")
rec("partial payment 200.00 accepted", st in (200, 201), (st, pay))
st, body = rest("payments", tokA, "POST", {"academy_id": aidA, "invoice_id": inv_id, "date": "2026-12-20", "amount_piasters": 20000, "method": "cash"})
rec("overpayment rejected", st >= 400 and "payment_exceeds_invoice" in json.dumps(body), (st, body))
st, bal = rest("invoice_balances", tokA, query=f"?id=eq.{inv_id}&select=paid_piasters,balance_piasters")
rec("balance is 150.00 EGP in piasters", st == 200 and bal and bal[0]["paid_piasters"] == 20000 and bal[0]["balance_piasters"] == 15000, (st, bal))
st, body = rest("payments", tokB, "POST", {"academy_id": aidA, "invoice_id": inv_id, "date": "2026-12-20", "amount_piasters": 1000, "method": "cash"})
rec("B cannot pay A's invoice", st in (401, 403), (st, body))

st, exp = req("POST", "/rest/v1/rpc/export_academy", token=tokA, body={"aid": aidA})
ok = st == 200 and isinstance(exp, dict) and exp.get("format") == "player-tracker-export-v1" and len(exp.get("players", [])) == 1
rec("owner can export the whole academy", ok, (st, list(exp.keys()) if isinstance(exp, dict) else exp))
st, exp = req("POST", "/rest/v1/rpc/export_academy", token=tokB, body={"aid": aidA})
rec("B cannot export A's academy", st >= 400, (st, exp))

passed = sum(1 for _, ok, _ in results if ok)
print(f"\n{passed}/{len(results)} passed")
sys.exit(0 if passed == len(results) else 1)
