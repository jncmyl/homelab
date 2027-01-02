"""Button platform for HomeLab Docker stack restarts, updates, and host actions."""

from __future__ import annotations

from homeassistant.components.button import ButtonDeviceClass, ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import HomeLabDataUpdateCoordinator
from .sensor import _host_device, _stack_device


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up host and per-stack action buttons."""
    coordinator: HomeLabDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    entities: list[ButtonEntity] = [
        HomeLabHostActionButton(coordinator, "refresh", "Refresh Telemetry", "mdi:refresh"),
        HomeLabHostActionButton(coordinator, "snapshot", "Create Recovery Snapshot", "mdi:content-save-outline"),
    ]
    for stack in (coordinator.data or {}).get("stacks", []):
        slug = stack.get("slug")
        if not slug:
            continue
        entities.append(HomeLabStackActionButton(coordinator, slug, "restart", "Restart", ButtonDeviceClass.RESTART))
        entities.append(HomeLabStackActionButton(coordinator, slug, "update", "Pull & Update", ButtonDeviceClass.UPDATE))
    async_add_entities(entities)


class HomeLabHostActionButton(CoordinatorEntity[HomeLabDataUpdateCoordinator], ButtonEntity):
    """Host-level action button."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: HomeLabDataUpdateCoordinator,
        action: str,
        name: str,
        icon: str,
    ) -> None:
        super().__init__(coordinator)
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._action = action
        self._attr_unique_id = f"homelab_{hostname}_btn_{action}"
        self._attr_name = name
        self._attr_icon = icon
        self._attr_device_info = _host_device(coordinator.data or {})

    async def async_press(self) -> None:
        if self._action == "snapshot":
            await self.coordinator.client.async_create_snapshot("Home Assistant Button Snapshot")
        await self.coordinator.async_request_refresh()


class HomeLabStackActionButton(CoordinatorEntity[HomeLabDataUpdateCoordinator], ButtonEntity):
    """Per-stack restart or update button."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: HomeLabDataUpdateCoordinator,
        slug: str,
        action: str,
        name: str,
        device_class: ButtonDeviceClass,
    ) -> None:
        super().__init__(coordinator)
        self._slug = slug
        self._action = action
        stack = next(
            (s for s in (coordinator.data or {}).get("stacks", []) if s.get("slug") == slug),
            {"slug": slug, "name": slug},
        )
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._attr_unique_id = f"homelab_{hostname}_stack_{stack.get('entitySlug', slug)}_{action}"
        self._attr_name = name
        self._attr_device_class = device_class
        self._attr_device_info = _stack_device(coordinator.data or {}, stack)

    async def async_press(self) -> None:
        await self.coordinator.client.async_stack_action(self._slug, self._action)
        await self.coordinator.async_request_refresh()
