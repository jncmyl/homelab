"""The HomeLab Docker Stacks integration."""

from __future__ import annotations

import logging

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import HomeLabApiClient
from .const import (
    CONF_SCAN_INTERVAL,
    CONF_TOKEN,
    CONF_URL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    PLATFORMS,
    SERVICE_CONTAINER_ACTION,
    SERVICE_CREATE_SNAPSHOT,
    SERVICE_SET_POWER_MODE,
    SERVICE_STACK_ACTION,
)
from .coordinator import HomeLabDataUpdateCoordinator

_LOGGER = logging.getLogger(__name__)


def _first_coordinator(hass: HomeAssistant) -> HomeLabDataUpdateCoordinator | None:
    domain_data = hass.data.get(DOMAIN, {})
    for value in domain_data.values():
        if isinstance(value, HomeLabDataUpdateCoordinator):
            return value
    return None


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up HomeLab Docker Stacks from a config entry."""
    hass.data.setdefault(DOMAIN, {})
    session = async_get_clientsession(hass)
    client = HomeLabApiClient(
        session=session,
        base_url=entry.data[CONF_URL],
        token=entry.data[CONF_TOKEN],
    )
    scan_interval = int(entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL))
    coordinator = HomeLabDataUpdateCoordinator(hass, client, scan_interval)
    await coordinator.async_config_entry_first_refresh()

    hass.data[DOMAIN][entry.entry_id] = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))

    if not hass.services.has_service(DOMAIN, SERVICE_STACK_ACTION):
        async def _handle_stack_action(call: ServiceCall) -> None:
            coord = _first_coordinator(hass)
            if not coord:
                return
            await coord.client.async_stack_action(
                slug=call.data["slug"],
                action=call.data["action"],
                force=bool(call.data.get("force", False)),
            )
            await coord.async_request_refresh()

        async def _handle_container_action(call: ServiceCall) -> None:
            coord = _first_coordinator(hass)
            if not coord:
                return
            await coord.client.async_container_action(
                name=call.data["name"],
                action=call.data["action"],
            )
            await coord.async_request_refresh()

        async def _handle_set_power_mode(call: ServiceCall) -> None:
            coord = _first_coordinator(hass)
            if not coord:
                return
            await coord.client.async_set_mode(call.data["mode"])
            await coord.async_request_refresh()

        async def _handle_create_snapshot(call: ServiceCall) -> None:
            coord = _first_coordinator(hass)
            if not coord:
                return
            await coord.client.async_create_snapshot(
                label=call.data.get("label", "Home Assistant Snapshot")
            )
            await coord.async_request_refresh()

        hass.services.async_register(
            DOMAIN,
            SERVICE_STACK_ACTION,
            _handle_stack_action,
            schema=vol.Schema(
                {
                    vol.Required("slug"): cv.string,
                    vol.Required("action"): vol.In(["start", "stop", "restart", "update"]),
                    vol.Optional("force", default=False): cv.boolean,
                }
            ),
        )
        hass.services.async_register(
            DOMAIN,
            SERVICE_CONTAINER_ACTION,
            _handle_container_action,
            schema=vol.Schema(
                {
                    vol.Required("name"): cv.string,
                    vol.Required("action"): vol.In(["start", "stop", "restart"]),
                }
            ),
        )
        hass.services.async_register(
            DOMAIN,
            SERVICE_SET_POWER_MODE,
            _handle_set_power_mode,
            schema=vol.Schema({vol.Required("mode"): cv.string}),
        )
        hass.services.async_register(
            DOMAIN,
            SERVICE_CREATE_SNAPSHOT,
            _handle_create_snapshot,
            schema=vol.Schema({vol.Optional("label", default="Home Assistant Snapshot"): cv.string}),
        )

    return True


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry."""
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        hass.data[DOMAIN].pop(entry.entry_id, None)
        if not hass.data[DOMAIN]:
            for svc in (
                SERVICE_STACK_ACTION,
                SERVICE_CONTAINER_ACTION,
                SERVICE_SET_POWER_MODE,
                SERVICE_CREATE_SNAPSHOT,
            ):
                if hass.services.has_service(DOMAIN, svc):
                    hass.services.async_remove(DOMAIN, svc)
    return unload_ok
