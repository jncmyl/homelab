"""Select platform for HomeLab Power & Scene Modes."""

from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import HomeLabDataUpdateCoordinator
from .sensor import _host_device


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up HomeLab Power Mode selector."""
    coordinator: HomeLabDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([HomeLabPowerModeSelect(coordinator)])


class HomeLabPowerModeSelect(CoordinatorEntity[HomeLabDataUpdateCoordinator], SelectEntity):
    """SelectEntity switching HomeLab between normal, eco, away, movie, and ai_boost modes."""

    _attr_has_entity_name = True
    _attr_name = "Power Mode"
    _attr_icon = "mdi:tune-variant"

    def __init__(self, coordinator: HomeLabDataUpdateCoordinator) -> None:
        super().__init__(coordinator)
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._attr_unique_id = f"homelab_{hostname}_power_mode"
        self._attr_device_info = _host_device(coordinator.data or {})

    @property
    def options(self) -> list[str]:
        modes = (self.coordinator.data or {}).get("modes", [])
        ids = [str(m.get("id")) for m in modes if isinstance(m, dict) and m.get("id")]
        return ids or ["normal", "eco", "away", "movie", "ai_boost"]

    @property
    def current_option(self) -> str | None:
        active = str((self.coordinator.data or {}).get("activeMode") or "normal")
        return active if active in self.options else self.options[0]

    async def async_select_option(self, option: str) -> None:
        await self.coordinator.client.async_set_mode(option)
        await self.coordinator.async_request_refresh()
