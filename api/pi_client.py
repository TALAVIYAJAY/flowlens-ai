"""Pi Network Platform API v2 client for authentication and U2A payments."""

from __future__ import annotations

import os
from typing import Any

import httpx

PI_API_BASE = "https://api.minepi.com/v2"


def get_pi_api_key() -> str:
    """Return the configured Pi Developer Server API key."""
    return (os.getenv("PI_API_KEY") or os.getenv("PI_NETWORK_API_KEY") or "").strip()


async def verify_pi_access_token(access_token: str) -> dict[str, Any]:
    """Validate a Pi Browser user accessToken via GET /v2/me."""
    if not access_token or len(access_token.strip()) < 8:
        return {
            "ok": False,
            "error_code": "INVALID_ACCESS_TOKEN",
            "message": "A valid Pi accessToken is required.",
        }

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"{PI_API_BASE}/me",
            headers={"Authorization": f"Bearer {access_token.strip()}"},
        )

    if resp.status_code != 200:
        return {
            "ok": False,
            "error_code": "PI_AUTH_REJECTED",
            "message": f"Pi Platform /v2/me returned HTTP {resp.status_code}.",
        }

    data = resp.json()
    return {
        "ok": True,
        "uid": data.get("uid"),
        "username": data.get("username") or "Pioneer",
    }


async def approve_pi_payment(payment_id: str) -> dict[str, Any]:
    """Approve a User-to-App payment via POST /v2/payments/{payment_id}/approve."""
    api_key = get_pi_api_key()
    if not api_key:
        return {
            "ok": False,
            "error_code": "PI_API_KEY_NOT_CONFIGURED",
            "message": "PI_API_KEY is not configured yet in server environment.",
        }

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{PI_API_BASE}/payments/{payment_id}/approve",
            headers={"Authorization": f"Key {api_key}"},
        )

    if resp.status_code not in (200, 201):
        return {
            "ok": False,
            "error_code": "PI_PAYMENT_APPROVE_FAILED",
            "message": f"Pi /approve returned HTTP {resp.status_code}: {resp.text[:200]}",
        }

    return {"ok": True, "payment": resp.json()}


async def complete_pi_payment(payment_id: str, txid: str) -> dict[str, Any]:
    """Complete a signed U2A payment via POST /v2/payments/{payment_id}/complete."""
    api_key = get_pi_api_key()
    if not api_key:
        return {
            "ok": False,
            "error_code": "PI_API_KEY_NOT_CONFIGURED",
            "message": "PI_API_KEY is not configured yet in server environment.",
        }

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{PI_API_BASE}/payments/{payment_id}/complete",
            headers={"Authorization": f"Key {api_key}"},
            json={"txid": txid},
        )

    if resp.status_code not in (200, 201):
        return {
            "ok": False,
            "error_code": "PI_PAYMENT_COMPLETE_FAILED",
            "message": f"Pi /complete returned HTTP {resp.status_code}: {resp.text[:200]}",
        }

    return {"ok": True, "payment": resp.json()}
