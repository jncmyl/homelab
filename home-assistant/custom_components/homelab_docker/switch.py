"""Switch platform for controlling HomeLab Docker Compose stacks."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import HomeLabDataUpdateCoordinator
from .sensor import _stack_device


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up per-stack control switches."""
    coordinator: HomeLabDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    entities = [
        HomeLabStackSwitch(coordinator, stack["slug"])
        for stack in (coordinator.data or {}).get("stacks", [])
        if stack.get("slug")
    ]
    async_add_entities(entities)


class HomeLabStackSwitch(CoordinatorEntity[HomeLabDataUpdateCoordinator], SwitchEntity):
    """Switch to start or stop a Docker Compose stack."""

    _attr_has_entity_name = True
    _attr_icon = "mdi:docker"

    def __init__(self, coordinator: HomeLabDataUpdateCoordinator, slug: str) -> None:
        super().__init__(coordinator)
        self._slug = slug
        stack = self._find_stack() or {"slug": slug, "name": slug}
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._attr_unique_id = f"homelab_{hostname}_stack_{stack.get('entitySlug', slug)}_switch"
        self._attr_name = stack.get("name", slug)
        self._attr_device_info = _stack_device(coordinator.data or {}, stack)

    def _find_stack(self) -> dict[str, Any] | None:
        for stack in (self.coordinator.data or {}).get("stacks", []):
            if stack.get("slug") == self._slug:
                return stack
        return None

    @property
    def is_on(self) -> bool:
        stack = self._find_stack()
        return bool(stack and int(stack.get("runningCount", 0)) > 0)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        stack = self._find_stack() or {}
        return {
            "slug": self._slug,
            "state": stack.get("state", "unknown"),
            "protected": bool(stack.get("protected", False)),
            "web_url": stack.get("webUrl", ""),
            "category": stack.get("category", ""),
            "ports": stack.get("ports", []),
        }

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.client.async_stack_action(self._slug, "start")
        await self.coordinator.async_request_refresh()

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.client.async_stack_action(self._slug, "stop")
        await self.coordinator.async_request_refresh()
