"""Async HTTP client for the HomeLab Docker Stacks bridge API."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

import aiohttp


class HomeLabApiError(Exception):
    """Raised when the HomeLab API returns an error or cannot be reached."""


class HomeLabAuthError(HomeLabApiError):
    """Raised when HomeLab rejects the Bearer token (401/403)."""


class HomeLabApiClient:
    """Thin async client talking to /api/ha/bridge/* on HomeLab."""

    def __init__(
        self,
        session: aiohttp.ClientSession,
        base_url: str,
        token: str,
    ) -> None:
        self._session = session
        self._base_url = base_url.rstrip("/")
        self._token = token.strip()

    @property
    def base_url(self) -> str:
        """Return normalized HomeLab base URL."""
        return self._base_url

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    async def _request(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        url = f"{self._base_url}{path}"
        timeout = aiohttp.ClientTimeout(total=15)
        try:
            async with self._session.request(
                method,
                url,
                headers=self._headers(),
                json=payload,
                timeout=timeout,
            ) as resp:
                if resp.status == 401:
                    raise HomeLabAuthError("Invalid HomeLab bridge token (401).")
                try:
                    data = await resp.json()
                except aiohttp.ContentTypeError as err:
                    raise HomeLabApiError(
                        f"Unexpected non-JSON response (HTTP {resp.status})."
                    ) from err
                if resp.status >= 400:
                    msg = data.get("error") if isinstance(data, dict) else None
                    raise HomeLabApiError(msg or f"HomeLab API error (HTTP {resp.status}).")
                return data if isinstance(data, dict) else {}
        except HomeLabApiError:
            raise
        except aiohttp.ClientError as err:
            raise HomeLabApiError(f"Connection error: {err}") from err
        except TimeoutError as err:
            raise HomeLabApiError("HomeLab API request timed out.") from err

    async def async_get_summary(self) -> dict[str, Any]:
        """Fetch full host telemetry, stacks, alerts, and power modes."""
        return await self._request("GET", "/api/ha/bridge/summary")

    async def async_stack_action(
        self,
        slug: str,
        action: str,
        force: bool = False,
    ) -> dict[str, Any]:
        """Run start/stop/restart/update on a Docker Compose stack."""
        safe_slug = quote(slug, safe="")
        return await self._request(
            "POST",
            f"/api/ha/bridge/stacks/{safe_slug}/action",
            {"action": action, "force": force},
        )

    async def async_container_action(self, name: str, action: str) -> dict[str, Any]:
        """Run start/stop/restart on a single container."""
        safe_name = quote(name, safe="")
        return await self._request(
            "POST",
            f"/api/ha/bridge/containers/{safe_name}/action",
            {"action": action},
        )

    async def async_set_mode(self, mode: str) -> dict[str, Any]:
        """Switch HomeLab Power/Scene Mode."""
        return await self._request("POST", "/api/ha/bridge/mode", {"mode": mode})

    async def async_create_snapshot(self, label: str = "Home Assistant Snapshot") -> dict[str, Any]:
        """Create a HomeLab recovery snapshot."""
        return await self._request("POST", "/api/ha/bridge/snapshot", {"label": label})
