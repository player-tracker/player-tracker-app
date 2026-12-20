#!/usr/bin/env python3
"""Billing: integer piasters, partial payments, the checkout stub and webhook idempotency.

Run against the live development project:  python3 tests/test_billing.py
Every money check goes through the real API into Postgres, with the database
triggers and row level security in force.
"""
import hashlib
import hmac as hmaclib
import json
import os
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from api_harness import (  # noqa: E402
    PLATFORM_ADMIN_EMAIL, Api, create, pending, rec, register_academy, rest, rpc,
    schema_has, signup, summary,
)

# Paymob's documented concatenation order for the Transaction Processed (POST)
# callback. The database computes the same string; this list is the test's own
# copy so a drift between the two shows up as a failure.
HMAC_FIELDS = [
    ("amount_cents",), ("created_at",), ("currency",), ("error_occured",),
    ("has_parent_transaction",), ("id",), ("integration_id",), ("is_3d_secure",),
    ("is_auth",), ("is_capture",), ("is_refunded",), ("is_standalone_payment",),
    ("is_voided",), ("order", "id"), ("owner",), ("pending",),
    ("source_data", "pan"), ("source_data", "sub_type"), ("source_data", "type"),
    ("success",),
]

HMAC_SECRET = "test-hmac-secret-0001"


def part(value):
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def canonical(obj):
    out = ""
    for path in HMAC_FIELDS:
        cur = obj
        for key in path:
            cur = cur.get(key) if isinstance(cur, dict) else None
        out += part(cur)
    return out


def sign(obj, secret=HMAC_SECRET):
    return hmaclib.new(secret.encode(), canonical(obj).encode(), hashlib.sha512).hexdigest()


def event(amount_piasters, checkout_id, txn_id, success=True, pending_=False):
    return {
        "type": "TRANSACTION",
        "obj": {
            "id": txn_id,
            "pending": pending_,
            "amount_cents": amount_piasters,
            "success": success,
            "is_auth": False,
            "is_capture": False,
            "is_standalone_payment": True,
            "is_voided": False,
            "is_refunded": False,
            "is_3d_secure": True,
            "integration_id": 4097558,
            "has_parent_transaction": False,
            "created_at": "2026-12-20T10:00:00.000000",
            "currency": "EGP",
            "error_occured": False,
            "owner": None,
            "order": {"id": 217503754, "merchant_order_id": checkout_id},
            "source_data": {"pan": "2346", "type": "card", "sub_type": "MasterCard"},
        },
    }


def secret_configured(api):
    """The signing secret is platform-admin only. Until one is set the webhook
    answers 503, and its end-to-end checks cannot run."""
    probe = event(1000, "00000000-0000-4000-8000-000000000000", 1)
    st, _ = api.call("POST", "/api/billing/webhook?provider=paymob&hmac=deadbeef", body=probe)
    return st != 503


def payment_count(api, token, invoice_id):
    st, rows = rest("GET", "payments", token, query=f"?invoice_id=eq.{invoice_id}&select=id")
    return len(rows) if st in (200, 206) and isinstance(rows, list) else -1


def balance(api, token, invoice_id):
    st, body = api.call("GET", f"/api/invoice_balances?id=eq.{invoice_id}&select=amount_piasters,paid_piasters,balance_piasters", token=token)
    assert st == 200, (st, body)
    return body[0] if body else None


def main():
    with Api() as api:
        st, _ = api.call("GET", "/api/health")
        rec("api is up", st == 200, st)

        owner = register_academy(api, "bill-owner", "Billing Academy")
        aid = owner["aid"]
        team = create(owner["token"], "teams", {"academy_id": aid, "name": "U12", "age_group": "U12"})
        player = create(owner["token"], "players", {"academy_id": aid, "team_id": team["id"], "name": "Billing Child"})

        inv = create(owner["token"], "invoices",
                     {"academy_id": aid, "player_id": player["id"], "month": "2026-12", "amount_piasters": 35000})

        # ---- integer piasters, read from the server ----
        b = balance(api, owner["token"], inv["id"])
        ok = b and b["amount_piasters"] == 35000 and b["paid_piasters"] == 0 and b["balance_piasters"] == 35000
        rec("invoice_balances returns 350.00 EGP as 35000 piasters, all integers",
            ok and all(isinstance(b[k], int) for k in b), b)

        # ---- partial payments ----
        st, body = api.call("POST", "/api/payments", token=owner["token"], body={
            "invoice_id": inv["id"], "date": "2026-12-20", "amount_piasters": 20000,
            "method": "cash", "reference": "",
        })
        rec("partial payment of 200.00 accepted", st in (200, 201), (st, body))

        b = balance(api, owner["token"], inv["id"])
        rec("after the partial: paid 20000, balance 15000",
            b and b["paid_piasters"] == 20000 and b["balance_piasters"] == 15000, b)

        st, body = api.call("POST", "/api/payments", token=owner["token"], body={
            "invoice_id": inv["id"], "date": "2026-12-20", "amount_piasters": 20000, "method": "cash",
        })
        rec("a payment larger than the balance is refused with payment_exceeds_invoice",
            st == 400 and isinstance(body, dict) and body.get("error") == "payment_exceeds_invoice", (st, body))
        rec("the refused payment was not recorded", payment_count(api, owner["token"], inv["id"]) == 1)

        # ---- no floats, no currency strings ----
        st, body = api.call("POST", "/api/payments", token=owner["token"], body={
            "invoice_id": inv["id"], "date": "2026-12-20", "amount_piasters": 350.5, "method": "cash",
        })
        rec("a fractional amount (350.5) is refused, never rounded", st >= 400, (st, body))

        st, body = api.call("POST", "/api/payments", token=owner["token"], body={
            "invoice_id": inv["id"], "date": "2026-12-20", "amount_piasters": "350.00 EGP", "method": "cash",
        })
        rec("a currency string as an amount is refused", st >= 400, (st, body))

        st, body = api.call("POST", "/api/invoices", token=owner["token"], body={
            "player_id": player["id"], "month": "2026-11", "amount_piasters": 100.25,
        })
        rec("a fractional invoice amount is refused", st >= 400, (st, body))

        # ---- settle it ----
        st, body = api.call("POST", "/api/payments", token=owner["token"], body={
            "invoice_id": inv["id"], "date": "2026-12-20", "amount_piasters": 15000, "method": "transfer",
        })
        rec("the remaining 150.00 settles the invoice", st in (200, 201), (st, body))
        b = balance(api, owner["token"], inv["id"])
        rec("settled invoice has balance 0", b and b["balance_piasters"] == 0, b)

        # ---- checkout stub ----
        st, body = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": inv["id"]})
        rec("checkout on a settled invoice is refused with invoice_settled",
            st == 400 and isinstance(body, dict) and body.get("error") == "invoice_settled", (st, body))

        inv2 = create(owner["token"], "invoices",
                      {"academy_id": aid, "player_id": player["id"], "month": "2027-01", "amount_piasters": 10000})
        first = None
        if not schema_has("checkout_sessions"):
            st, body = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": inv2["id"]})
            rec("checkout says the billing tables are missing instead of pretending",
                st == 503 and isinstance(body, dict) and body.get("error") == "billing_not_configured", (st, body))
            pending("checkout stub opens for the live balance, provider stub, no redirect, live false",
                    "0006_billing_and_parent_portal.sql is not applied to the development project yet")
            pending("a second checkout for the same amount reuses the open intent", "0006 not applied")
        else:
            st, first = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": inv2["id"]})
            ok = (st == 201 and isinstance(first, dict) and first.get("amount_piasters") == 10000
                  and first.get("provider") == "stub" and first.get("live") is False
                  and first.get("redirect_url") is None)
            rec("checkout stub opens for the live balance, provider stub, no redirect, live false", ok, (st, first))

            st, again = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": inv2["id"]})
            rec("a second checkout for the same amount reuses the open intent",
                st == 200 and isinstance(again, dict) and again.get("checkout_id") == first.get("checkout_id")
                and again.get("reused") is True, (st, again))

        st, body = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": "not-a-uuid"})
        rec("checkout rejects a malformed invoice id", st == 400, (st, body))

        # ---- webhook ----
        if not schema_has("billing_events"):
            pending("webhook idempotency (duplicate, parallel, bad signature, amount mismatch)",
                    "0006_billing_and_parent_portal.sql is not applied to the development project yet")
        else:
            st, body = rpc("billing_set_secret", {"p_provider": "paymob", "p_secret": HMAC_SECRET}, token=owner["token"])
            rec("an academy owner cannot set the signing secret", st >= 400, (st, body))

            if not secret_configured(api):
                pending("the webhook end to end: signed event, replay, two parallel deliveries, bad signature, amount mismatch",
                        f"no signing secret is configured; {PLATFORM_ADMIN_EMAIL} must run billing_set_secret('paymob', <secret>) once")
            else:
                checkout_id = first["checkout_id"]
                ev = event(10000, checkout_id, 9001)
                st, body = api.call("POST", f"/api/billing/webhook?provider=paymob&hmac={sign(ev)}", body=ev)
                rec("a signed payment event is applied", st == 200 and body.get("status") == "applied", (st, body))
                rec("the webhook created exactly one payment", payment_count(api, owner["token"], inv2["id"]) == 1)
                b = balance(api, owner["token"], inv2["id"])
                rec("the invoice is settled by the provider payment", b and b["balance_piasters"] == 0, b)

                st, body = api.call("POST", f"/api/billing/webhook?provider=paymob&hmac={sign(ev)}", body=ev)
                rec("a replayed event is a duplicate, not an error",
                    st == 200 and body.get("status") == "duplicate" and body.get("duplicate") is True, (st, body))
                rec("a replayed event records no second payment", payment_count(api, owner["token"], inv2["id"]) == 1)

                # two deliveries of the same new event at the same moment
                inv3 = create(owner["token"], "invoices",
                              {"academy_id": aid, "player_id": player["id"], "month": "2027-02", "amount_piasters": 7000})
                st, co3 = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": inv3["id"]})
                ev3 = event(7000, co3["checkout_id"], 9002)
                path = f"/api/billing/webhook?provider=paymob&hmac={sign(ev3)}"
                out = {}

                def deliver(tag):
                    out[tag] = api.call("POST", path, body=ev3)

                threads = [threading.Thread(target=deliver, args=(f"t{i}",)) for i in range(2)]
                for t in threads:
                    t.start()
                for t in threads:
                    t.join()
                statuses = sorted(str(o[1].get("status")) for o in out.values() if isinstance(o[1], dict))
                rec("two simultaneous deliveries both get a 200", all(o[0] == 200 for o in out.values()), out)
                rec("two simultaneous deliveries produce exactly one applied and one duplicate",
                    statuses == ["applied", "duplicate"], statuses)
                rec("two simultaneous deliveries record exactly one payment",
                    payment_count(api, owner["token"], inv3["id"]) == 1)

                # a bad signature must not record anything
                inv4 = create(owner["token"], "invoices",
                              {"academy_id": aid, "player_id": player["id"], "month": "2027-03", "amount_piasters": 5000})
                st, co4 = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": inv4["id"]})
                ev4 = event(5000, co4["checkout_id"], 9003)
                st, body = api.call("POST", f"/api/billing/webhook?provider=paymob&hmac={sign(ev4, 'wrong-secret')}", body=ev4)
                rec("a wrong signature is refused with 401", st == 401 and body.get("error") == "invalid_signature", (st, body))
                rec("a forged event records no payment", payment_count(api, owner["token"], inv4["id"]) == 0)

                st, body = api.call("POST", "/api/billing/webhook?provider=paymob", body=ev4)
                rec("a delivery with no signature is refused", st == 401, (st, body))

                # amount that does not match the checkout
                ev5 = event(9999, co4["checkout_id"], 9004)
                st, body = api.call("POST", f"/api/billing/webhook?provider=paymob&hmac={sign(ev5)}", body=ev5)
                rec("an amount that does not match the checkout is refused as amount_mismatch",
                    st == 200 and body.get("status") == "amount_mismatch", (st, body))
                rec("a mismatched amount records no payment", payment_count(api, owner["token"], inv4["id"]) == 0)

                # an event for a checkout that does not exist
                ev6 = event(5000, "00000000-0000-4000-8000-000000000000", 9005)
                st, body = api.call("POST", f"/api/billing/webhook?provider=paymob&hmac={sign(ev6)}", body=ev6)
                rec("an event for an unknown checkout is recorded as unmatched, not applied",
                    st == 200 and body.get("status") == "unmatched", (st, body))

                # a failed payment event never creates a payment
                inv5 = create(owner["token"], "invoices",
                              {"academy_id": aid, "player_id": player["id"], "month": "2027-04", "amount_piasters": 4000})
                st, co5 = api.call("POST", "/api/billing/checkout", token=owner["token"], body={"invoice_id": inv5["id"]})
                ev7 = event(4000, co5["checkout_id"], 9006, success=False)
                st, body = api.call("POST", f"/api/billing/webhook?provider=paymob&hmac={sign(ev7)}", body=ev7)
                rec("a failed payment event is recorded but creates no payment",
                    st == 200 and body.get("status") == "ignored" and payment_count(api, owner["token"], inv5["id"]) == 0, (st, body))

                st, body = api.call("POST", "/api/billing/webhook?provider=stripe&hmac=x", body=ev7)
                rec("an unknown provider is refused", st == 400, (st, body))

                # an owner can read the event log for their academy, and it is theirs only
                st, body = api.call("GET", "/api/billing/events?select=id,status,type&limit=50", token=owner["token"])
                rec("the academy owner can read their own billing event log", st == 200 and isinstance(body, list) and len(body) > 0, st)
                other = register_academy(api, "bill-other", "Other Billing Academy")
                st, body = api.call("GET", "/api/billing/events?select=id&limit=50", token=other["token"])
                rec("another academy sees none of those events", st == 200 and body == [], (st, body))

    return summary()


if __name__ == "__main__":
    sys.exit(main())
