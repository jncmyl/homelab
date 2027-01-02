"""Config flow for HomeLab Docker Stacks."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import HomeLabApiClient, HomeLabApiError, HomeLabAuthError
from .const import (
    CONF_SCAN_INTERVAL,
    CONF_TOKEN,
    CONF_URL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    MAX_SCAN_INTERVAL,
    MIN_SCAN_INTERVAL,
)


class HomeLabConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a UI config flow for HomeLab Docker Stacks."""

    VERSION = 1

    async def async_step_user(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> FlowResult:
        errors: dict[str, str] = {}

        if user_input is not None:
            url = str(user_input[CONF_URL]).strip().rstrip("/")
            token = str(user_input[CONF_TOKEN]).strip()
            scan_interval = int(user_input.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL))

            session = async_get_clientsession(self.hass)
            client = HomeLabApiClient(session, url, token)
            try:
                summary = await client.async_get_summary()
            except HomeLabAuthError:
                errors["base"] = "invalid_auth"
            except HomeLabApiError:
                errors["base"] = "cannot_connect"
            else:
                hostname = str(summary.get("host", {}).get("hostname") or "homelab")
                await self.async_set_unique_id(f"homelab_{hostname}_{url}")
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=f"HomeLab ({hostname})",
                    data={
                        CONF_URL: url,
                        CONF_TOKEN: token,
                    },
                    options={
                        CONF_SCAN_INTERVAL: scan_interval,
                    },
                )

        schema = vol.Schema(
            {
                vol.Required(CONF_URL, default="http://192.168.1.10:8080"): str,
                vol.Required(CONF_TOKEN): str,
                vol.Optional(CONF_SCAN_INTERVAL, default=DEFAULT_SCAN_INTERVAL): vol.All(
                    vol.Coerce(int), vol.Range(min=MIN_SCAN_INTERVAL, max=MAX_SCAN_INTERVAL)
                ),
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> HomeLabOptionsFlowHandler:
        return HomeLabOptionsFlowHandler(config_entry)


class HomeLabOptionsFlowHandler(config_entries.OptionsFlow):
    """Handle polling interval options."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._entry = config_entry

    async def async_step_init(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> FlowResult:
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)

        current = int(self._entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL))
        schema = vol.Schema(
            {
                vol.Optional(CONF_SCAN_INTERVAL, default=current): vol.All(
                    vol.Coerce(int), vol.Range(min=MIN_SCAN_INTERVAL, max=MAX_SCAN_INTERVAL)
                )
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)
