"""Binary sensor platform for HomeLab Docker Stacks."""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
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
    """Set up HomeLab host and per-stack binary sensors."""
    coordinator: HomeLabDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    data = coordinator.data or {}
    entities: list[BinarySensorEntity] = [
        HomeLabHostBinarySensor(coordinator, "problem", "Health Problem", BinarySensorDeviceClass.PROBLEM),
        HomeLabHostBinarySensor(coordinator, "array_online", "Storage Array Online", BinarySensorDeviceClass.CONNECTIVITY),
        HomeLabHostBinarySensor(coordinator, "safe_mode", "Safe Mode", BinarySensorDeviceClass.LOCK),
    ]
    for stack in data.get("stacks", []):
        slug = stack.get("slug")
        if not slug:
            continue
        entities.append(HomeLabStackBinarySensor(coordinator, slug, "running", "Running", BinarySensorDeviceClass.RUNNING))
        entities.append(HomeLabStackBinarySensor(coordinator, slug, "problem", "Problem", BinarySensorDeviceClass.PROBLEM))
    async_add_entities(entities)


class HomeLabHostBinarySensor(CoordinatorEntity[HomeLabDataUpdateCoordinator], BinarySensorEntity):
    """Host-level binary sensor."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: HomeLabDataUpdateCoordinator,
        key: str,
        name: str,
        device_class: BinarySensorDeviceClass,
    ) -> None:
        super().__init__(coordinator)
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._key = key
        self._attr_unique_id = f"homelab_{hostname}_{key}"
        self._attr_name = name
        self._attr_device_class = device_class
        self._attr_device_info = _host_device(coordinator.data or {})

    @property
    def is_on(self) -> bool:
        data = self.coordinator.data or {}
        if self._key == "problem":
            return int(data.get("alerts", {}).get("alertCount", 0)) > 0
        if self._key == "array_online":
            return data.get("host", {}).get("arrayStatus") == "started"
        if self._key == "safe_mode":
            return bool(data.get("host", {}).get("safeMode", True))
        return False


class HomeLabStackBinarySensor(CoordinatorEntity[HomeLabDataUpdateCoordinator], BinarySensorEntity):
    """Per-stack binary sensor."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: HomeLabDataUpdateCoordinator,
        slug: str,
        key: str,
        name: str,
        device_class: BinarySensorDeviceClass,
    ) -> None:
        super().__init__(coordinator)
        self._slug = slug
        self._key = key
        stack = self._find_stack() or {"slug": slug, "name": slug}
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._attr_unique_id = f"homelab_{hostname}_stack_{stack.get('entitySlug', slug)}_{key}"
        self._attr_name = name
        self._attr_device_class = device_class
        self._attr_device_info = _stack_device(coordinator.data or {}, stack)

    def _find_stack(self) -> dict[str, Any] | None:
        for stack in (self.coordinator.data or {}).get("stacks", []):
            if stack.get("slug") == self._slug:
                return stack
        return None

    @property
    def is_on(self) -> bool:
        stack = self._find_stack()
        if not stack:
            return False
        if self._key == "running":
            return int(stack.get("runningCount", 0)) > 0
        if self._key == "problem":
            return int(stack.get("unhealthyCount", 0)) > 0 or stack.get("state") == "degraded"
        return False
