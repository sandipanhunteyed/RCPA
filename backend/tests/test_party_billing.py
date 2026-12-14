from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _login() -> dict[str, str]:
    res = client.post("/api/auth/login", json={"email": "admin@rcpa.local", "password": "admin123"})
    res.raise_for_status()
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_party_bill_statement_7d_15d_monthly():
    headers = _login()
    for params in [
        "cycle=7d&anchor_date=2026-07-29",
        "cycle=15d&anchor_date=2026-07-29",
        "cycle=monthly&month=2026-07",
    ]:
        res = client.get(f"/api/party-bills/statement?{params}", headers=headers)
        res.raise_for_status()
        data = res.json()
        assert isinstance(data, list)
        if data:
            first = data[0]
            assert "bill_number" in first
            assert "period_from" in first
            assert "period_to" in first
            assert "items" in first
            assert first["orders_count"] >= 1


def test_party_bill_statement_rejects_invalid_date_range():
    headers = _login()
    res = client.get("/api/party-bills/statement?date_from=2026-07-30&date_to=2026-07-01", headers=headers)
    assert res.status_code == 422


def test_party_bill_stock_validation_and_order_sync():
    headers = _login()
    target_month = "2026-12"
    res = client.get(f"/api/party-bills/statement?cycle=monthly&month={target_month}", headers=headers)
    res.raise_for_status()
    bills = res.json()
    if not bills:
        target_month = "2026-07"
        res = client.get(f"/api/party-bills/statement?cycle=monthly&month={target_month}", headers=headers)
        res.raise_for_status()
        bills = res.json()
    assert bills, "Expected at least one party bill in seed data"

    bill = next((b for b in bills if b.get("items")), bills[0])
    retailer_id = bill["retailer_id"]
    p_from = bill["period_from"]
    p_to = bill["period_to"]

    # 1) Create a 0-stock statement for this party -> enforce_stock=true must fail with 422
    zero_items = [
        {
            "product_id": it["product_id"],
            "item_description": it["item_description"],
            "pack_size": it.get("pack_size"),
            "unit_rate": it["unit_rate"],
            "opening_stock": 0,
            "purchases": 0,
        }
        for it in bill["items"]
    ]
    s0 = client.post(
        "/api/stock-statements",
        headers=headers,
        json={
            "retailer_id": retailer_id,
            "party_name": bill["retailer_name"],
            "period_from": p_from,
            "period_to": p_to,
            "items": zero_items,
        },
    )
    s0.raise_for_status()

    blocked = client.get(
        f"/api/party-bills/statement?cycle=monthly&month={target_month}&retailer_id={retailer_id}&enforce_stock=true",
        headers=headers,
    )
    assert blocked.status_code == 422

    # 2) Create a stocked statement, sync orders, and verify enforce_stock=true passes
    stocked_items = [
        {
            "product_id": it["product_id"],
            "item_description": it["item_description"],
            "pack_size": it.get("pack_size"),
            "unit_rate": it["unit_rate"],
            "opening_stock": 1000,
            "purchases": 500,
        }
        for it in bill["items"]
    ]
    s1 = client.post(
        "/api/stock-statements",
        headers=headers,
        json={
            "retailer_id": retailer_id,
            "party_name": bill["retailer_name"],
            "period_from": p_from,
            "period_to": p_to,
            "items": stocked_items,
        },
    )
    s1.raise_for_status()
    stmt_id = s1.json()["id"]

    synced = client.post(f"/api/stock-statements/{stmt_id}/sync-orders", headers=headers)
    synced.raise_for_status()
    synced_data = synced.json()
    assert len(synced_data["items"]) == len(stocked_items)
    assert float(synced_data["items"][0]["sales"]) >= 0

    ok = client.get(
        f"/api/party-bills/statement?cycle=monthly&month={target_month}&retailer_id={retailer_id}&enforce_stock=true",
        headers=headers,
    )
    ok.raise_for_status()
    ok_bills = ok.json()
    assert ok_bills
    assert ok_bills[0]["stock_warnings"] == []
    for it in ok_bills[0]["items"]:
        assert it["stock_status"] == "in_stock"
