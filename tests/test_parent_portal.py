#!/usr/bin/env python3
"""The parent portal: one family, one child, nothing else.

Two academies, two families, and a teammate who is not anybody's child here.
The point of every check is that a parent reaches their own child's data and is
refused everything else - by the API and by the database, not by a hidden
button.

Run against the live development project:  python3 tests/test_parent_portal.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from api_harness import (  # noqa: E402
    Api, create, pending, rec, register_academy, schema_has, signup, summary,
)


# A parent normally also has a members row with role 'parent'. The development
# project is on the free plan (max one user) and plan changes need a platform
# admin it does not currently have, so these tests link the guardian directly.
# That is the mechanism the portal is scoped by anyway: player_guardians, not
# membership.


def main():
    with Api() as api:
        schema_ready = schema_has("billing_events")

        # ---------------- academy A: one family, one child, one teammate ----------------
        owner_a = register_academy(api, "pp-ownerA", "Parent Portal Academy A")
        aid_a = owner_a["aid"]

        team = create(owner_a["token"], "teams", {"academy_id": aid_a, "name": "U12 A", "age_group": "U12"})
        child = create(owner_a["token"], "players",
                       {"academy_id": aid_a, "team_id": team["id"], "name": "Child One", "jersey": 7})
        teammate = create(owner_a["token"], "players",
                          {"academy_id": aid_a, "team_id": team["id"], "name": "Teammate Two", "jersey": 8})

        parent1 = signup("pp-parent1")
        create(owner_a["token"], "player_guardians",
               {"player_id": child["id"], "user_id": parent1["uid"], "academy_id": aid_a, "relationship": "father"})

        session = create(owner_a["token"], "sessions",
                         {"academy_id": aid_a, "team_id": team["id"], "date": "2026-12-18",
                          "start_at": "17:00", "end_at": "18:30", "title": "Shooting", "kind": "training"})
        create(owner_a["token"], "session_parts",
               {"academy_id": aid_a, "session_id": session["id"], "name": "Warm up", "minutes": 15, "position": 0})
        create(owner_a["token"], "attendance",
               {"academy_id": aid_a, "session_id": session["id"], "player_id": child["id"], "status": "present"})
        create(owner_a["token"], "attendance",
               {"academy_id": aid_a, "session_id": session["id"], "player_id": teammate["id"], "status": "absent"})

        create(owner_a["token"], "evaluations",
               {"academy_id": aid_a, "player_id": child["id"], "team_id": team["id"], "date": "2026-12-18",
                "shooting": 4, "dribbling": 3, "note": "child eval"})
        create(owner_a["token"], "evaluations",
               {"academy_id": aid_a, "player_id": teammate["id"], "team_id": team["id"], "date": "2026-12-18",
                "shooting": 2, "note": "teammate eval"})

        game = create(owner_a["token"], "games",
                      {"academy_id": aid_a, "team_id": team["id"], "date": "2026-12-19",
                       "opponent": "Zamalek Juniors", "our_score": 61, "their_score": 55, "status": "final"})
        # the box score is a pro-plan table; the trial from POST /api/trial covers it
        create(owner_a["token"], "game_stats",
               {"academy_id": aid_a, "game_id": game["id"], "player_id": child["id"], "minutes": 24, "fgm": 5, "fga": 9})
        create(owner_a["token"], "game_stats",
               {"academy_id": aid_a, "game_id": game["id"], "player_id": teammate["id"], "minutes": 12, "fgm": 1, "fga": 4})

        inv_child = create(owner_a["token"], "invoices",
                           {"academy_id": aid_a, "player_id": child["id"], "month": "2026-12", "amount_piasters": 30000})
        create(owner_a["token"], "invoices",
               {"academy_id": aid_a, "player_id": teammate["id"], "month": "2026-12", "amount_piasters": 30000})
        create(owner_a["token"], "payments",
               {"academy_id": aid_a, "invoice_id": inv_child["id"], "date": "2026-12-05",
                "amount_piasters": 10000, "method": "cash", "reference": "receipt-1"})

        # ---------------- academy B: a different family, a different tenant ----------------
        owner_b = register_academy(api, "pp-ownerB", "Parent Portal Academy B")
        aid_b = owner_b["aid"]
        team_b = create(owner_b["token"], "teams", {"academy_id": aid_b, "name": "U14 B", "age_group": "U14"})
        child_b = create(owner_b["token"], "players",
                         {"academy_id": aid_b, "team_id": team_b["id"], "name": "Child B"})
        parent2 = signup("pp-parent2")
        create(owner_b["token"], "player_guardians",
               {"player_id": child_b["id"], "user_id": parent2["uid"], "academy_id": aid_b})
        inv_b = create(owner_b["token"], "invoices",
                       {"academy_id": aid_b, "player_id": child_b["id"], "month": "2026-12", "amount_piasters": 45000})

        pt = parent1["token"]

        # ---------------- the children list ----------------
        st, body = api.call("GET", "/api/parent/children", token=pt)
        kids = (body or {}).get("children", []) if isinstance(body, dict) else body
        rec("a parent lists exactly one child: their own",
            st == 200 and isinstance(body, dict) and body.get("count") == 1
            and [k["name"] for k in kids] == ["Child One"], (st, body))
        if schema_ready:
            rec("the child carries their team", kids and kids[0].get("team") and kids[0]["team"]["name"] == "U12 A", kids and kids[0].get("team"))
        else:
            pending("the child carries their team", "0006 is not applied yet, so the team row is not readable by a parent")

        # ---------------- one child, in full ----------------
        st, detail = api.call("GET", f"/api/parent/children/{child['id']}", token=pt)
        ok = st == 200 and detail and detail["child"]["id"] == child["id"]
        rec("the parent opens their own child", ok, (st, detail and detail.get("child")))

        att = detail.get("attendance", []) if detail else []
        rec("attendance holds only this child's row",
            len(att) == 1 and att[0]["status"] == "present", att)
        if schema_ready:
            rec("the attendance row carries the session it belongs to",
                att and att[0].get("date") == "2026-12-18" and att[0].get("title") == "Shooting", att)

        evals = detail.get("evaluations", []) if detail else []
        rec("evaluations hold only this child's", len(evals) == 1 and evals[0]["note"] == "child eval", evals)

        if schema_ready:
            trainings = detail.get("trainings", []) if detail else []
            rec("training shows the team's sessions with their parts",
                len(trainings) == 1 and trainings[0]["title"] == "Shooting"
                and trainings[0]["parts"] and trainings[0]["parts"][0]["minutes"] == 15, trainings)
            matches = detail.get("matches", []) if detail else []
            rec("matches show the team's games",
                len(matches) == 1 and matches[0]["opponent"] == "Zamalek Juniors"
                and matches[0]["our_score"] == 61 and matches[0]["their_score"] == 55, matches)
            rec("a match carries only this child's own box score line",
                matches and matches[0]["my_stats"] and matches[0]["my_stats"]["minutes"] == 24
                and matches[0]["my_stats"]["fgm"] == 5, matches and matches[0].get("my_stats"))
        else:
            pending("training and matches in the portal", "0006 is not applied yet: a parent cannot read sessions or games")

        # ---------------- refusals ----------------
        st, body = api.call("GET", f"/api/parent/children/{teammate['id']}", token=pt)
        rec("a teammate is refused with 404", st == 404, (st, body))

        st, body = api.call("GET", f"/api/parent/children/{child_b['id']}", token=pt)
        rec("another academy's child is refused with 404", st == 404, (st, body))

        st, body = api.call("GET", "/api/parent/children/not-a-uuid", token=pt)
        rec("a malformed child id is refused with 400", st == 400, (st, body))

        for method in ("POST", "PUT", "PATCH", "DELETE"):
            st, body = api.call(method, "/api/parent/children", token=pt, body={"name": "x"})
            rec(f"the parent portal refuses {method}", st == 405, (st, body))

        st, body = api.call("GET", f"/api/parent/children/{child['id']}/invoices", token=pt)
        rec("an undocumented parent route is 404, not data", st == 404, (st, body))

        st, body = api.call("GET", "/api/parent/academy", token=pt)
        rec("there is no route that takes an academy id", st == 404, (st, body))

        # ---------------- the family's money, and only that ----------------
        st, inv = api.call("GET", "/api/parent/invoices", token=pt)
        rows = (inv or {}).get("invoices", []) if isinstance(inv, dict) else []
        totals = (inv or {}).get("totals", {}) if isinstance(inv, dict) else {}
        rec("the family sees only its own invoice",
            st == 200 and len(rows) == 1 and rows[0]["player_id"] == child["id"], (st, rows))
        rec("the invoice balance is the server's integer arithmetic",
            totals.get("invoiced_piasters") == 30000 and totals.get("paid_piasters") == 10000
            and totals.get("balance_piasters") == 20000
            and all(isinstance(v, int) for v in totals.values()), totals)

        st, body = api.call("GET", "/api/parent/payments", token=pt)
        pays = (body or {}).get("payments", []) if isinstance(body, dict) else body
        rec("the family sees only its own payment",
            st == 200 and isinstance(body, dict) and body.get("count") == 1
            and pays[0]["invoice_id"] == inv_child["id"], (st, body))

        # ---------------- the generic resources stay closed too ----------------
        st, players = api.call("GET", "/api/players?select=id,name", token=pt)
        rec("the players resource returns only this parent's child",
            st == 200 and [p["name"] for p in players] == ["Child One"], (st, players))

        st, atts = api.call("GET", "/api/attendance?select=player_id,status", token=pt)
        rec("the attendance resource returns only this child's rows",
            st == 200 and len(atts) == 1 and atts[0]["player_id"] == child["id"], (st, atts))

        st, evs = api.call("GET", "/api/evaluations?select=player_id,note", token=pt)
        rec("the evaluations resource returns only this child's rows",
            st == 200 and len(evs) == 1 and evs[0]["note"] == "child eval", (st, evs))

        st, stats = api.call("GET", "/api/match_stats?select=player_id,minutes", token=pt)
        rec("the box score resource returns only this child's line",
            st == 200 and len(stats) == 1 and stats[0]["player_id"] == child["id"], (st, stats))

        st, invs = api.call("GET", "/api/invoices?select=player_id", token=pt)
        rec("the invoices resource returns only this family's invoice",
            st == 200 and [i["player_id"] for i in invs] == [child["id"]], (st, invs))

        st, members = api.call("GET", "/api/users?select=user_id,role", token=pt)
        rec("the members resource shows the parent nobody else in the academy",
            st == 200 and all(m["user_id"] == parent1["uid"] for m in members), (st, members))

        st, audit = api.call("GET", "/api/audit?select=id", token=pt)
        rec("the audit log is refused", st in (200, 403) and (st == 403 or audit == []), (st, audit))

        # ---------------- the parent cannot write anything ----------------
        st, body = api.call("PATCH", f"/api/players/{child['id']}", token=pt, body={"name": "Renamed"})
        st2, check = api.call("GET", f"/api/players?id=eq.{child['id']}&select=name", token=pt)
        rec("a parent cannot rename their own child",
            (st in (403, 404) or (st == 200 and body == [])) and check and check[0]["name"] == "Child One", (st, body, check))

        st, body = api.call("POST", "/api/payments", token=pt, body={
            "invoice_id": inv_child["id"], "date": "2026-12-20", "amount_piasters": 100, "method": "cash",
        })
        rec("a parent cannot record a payment", st in (401, 403), (st, body))

        # ---------------- the other family sees its own world only ----------------
        st, body = api.call("GET", "/api/parent/children", token=parent2["token"])
        kids2 = (body or {}).get("children", []) if isinstance(body, dict) else body
        rec("the second parent sees exactly their own child",
            st == 200 and [k["name"] for k in kids2] == ["Child B"], (st, body))
        st, inv2 = api.call("GET", "/api/parent/invoices", token=parent2["token"])
        rows2 = inv2.get("invoices", []) if isinstance(inv2, dict) else []
        rec("the second parent's invoices are theirs alone",
            st == 200 and len(rows2) == 1 and rows2[0]["player_id"] == child_b["id"], (st, rows2))
        st, body = api.call("GET", f"/api/parent/children/{child['id']}", token=parent2["token"])
        rec("the second parent cannot open the first family's child", st == 404, (st, body))

    return summary()


if __name__ == "__main__":
    sys.exit(main())
