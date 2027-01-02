"""Sensor platform for HomeLab Docker Stacks."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import PERCENTAGE, UnitOfInformation, UnitOfTemperature
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import HomeLabDataUpdateCoordinator


def _host_device(data: dict[str, Any]) -> DeviceInfo:
    host = data.get("host", {})
    hostname = host.get("hostname", "homelab")
    return DeviceInfo(
        identifiers={(DOMAIN, f"host_{hostname}")},
        name=f"HomeLab ({hostname})",
        manufacturer="HomeLab",
        model="Personal Cloud & Docker Host",
        sw_version=host.get("version", "1.7.0"),
    )


def _stack_device(data: dict[str, Any], stack: dict[str, Any]) -> DeviceInfo:
    host = data.get("host", {})
    hostname = host.get("hostname", "homelab")
    slug = stack.get("entitySlug") or stack.get("slug", "stack")
    return DeviceInfo(
        identifiers={(DOMAIN, f"stack_{hostname}_{slug}")},
        name=f"{stack.get('name', slug)} Stack",
        manufacturer="HomeLab Docker",
        model=stack.get("category", "Docker Stack"),
        via_device=(DOMAIN, f"host_{hostname}"),
    )


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up HomeLab host and per-stack sensors."""
    coordinator: HomeLabDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    data = coordinator.data or {}
    entities: list[SensorEntity] = [
        HomeLabHostSensor(coordinator, "cpu_percent", "CPU Usage", ("host", "cpuPercent"), PERCENTAGE, None, SensorStateClass.MEASUREMENT, "mdi:cpu-64-bit"),
        HomeLabHostSensor(coordinator, "cpu_temp", "CPU Temperature", ("host", "cpuTempC"), UnitOfTemperature.CELSIUS, SensorDeviceClass.TEMPERATURE, SensorStateClass.MEASUREMENT, "mdi:thermometer"),
        HomeLabHostSensor(coordinator, "memory_percent", "Memory Usage", ("host", "memoryPercent"), PERCENTAGE, None, SensorStateClass.MEASUREMENT, "mdi:memory"),
        HomeLabHostSensor(coordinator, "disk_percent", "Disk Usage", ("host", "diskPercent"), PERCENTAGE, None, SensorStateClass.MEASUREMENT, "mdi:harddisk"),
        HomeLabHostSensor(coordinator, "docker_disk_gb", "Docker Disk Usage", ("host", "dockerDiskGb"), UnitOfInformation.GIGABYTES, None, SensorStateClass.MEASUREMENT, "mdi:database"),
        HomeLabHostSensor(coordinator, "running_stacks", "Running Stacks", ("counts", "runningStacks"), "stacks", None, SensorStateClass.MEASUREMENT, "mdi:layers"),
        HomeLabHostSensor(coordinator, "stopped_stacks", "Stopped Stacks", ("counts", "stoppedStacks"), "stacks", None, SensorStateClass.MEASUREMENT, "mdi:layers-off"),
        HomeLabHostSensor(coordinator, "running_containers", "Running Containers", ("counts", "runningContainers"), "containers", None, SensorStateClass.MEASUREMENT, "mdi:docker"),
        HomeLabHostSensor(coordinator, "active_alerts", "Active Alerts", ("alerts", "alertCount"), "alerts", None, SensorStateClass.MEASUREMENT, "mdi:alert-circle-outline"),
    ]

    for stack in data.get("stacks", []):
        slug = stack.get("slug")
        if not slug:
            continue
        entities.extend(
            [
                HomeLabStackSensor(coordinator, slug, "status", "Status", "state", None, None, "mdi:docker"),
                HomeLabStackSensor(coordinator, slug, "containers", "Running Containers", "runningCount", "containers", SensorStateClass.MEASUREMENT, "mdi:cube-outline"),
                HomeLabStackSensor(coordinator, slug, "cpu", "CPU", "cpuPct", PERCENTAGE, SensorStateClass.MEASUREMENT, "mdi:cpu-64-bit"),
                HomeLabStackSensor(coordinator, slug, "memory", "Memory", "memoryMb", UnitOfInformation.MEGABYTES, SensorStateClass.MEASUREMENT, "mdi:memory"),
            ]
        )

    async_add_entities(entities)


class HomeLabHostSensor(CoordinatorEntity[HomeLabDataUpdateCoordinator], SensorEntity):
    """Host-level telemetry sensor."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: HomeLabDataUpdateCoordinator,
        key: str,
        name: str,
        path: tuple[str, str],
        unit: str | None,
        device_class: SensorDeviceClass | None,
        state_class: SensorStateClass | None,
        icon: str,
    ) -> None:
        super().__init__(coordinator)
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._path = path
        self._attr_unique_id = f"homelab_{hostname}_{key}"
        self._attr_name = name
        self._attr_native_unit_of_measurement = unit
        self._attr_device_class = device_class
        self._attr_state_class = state_class
        self._attr_icon = icon
        self._attr_device_info = _host_device(coordinator.data or {})

    @property
    def native_value(self) -> Any:
        section = (self.coordinator.data or {}).get(self._path[0], {})
        if isinstance(section, dict):
            return section.get(self._path[1])
        return None


class HomeLabStackSensor(CoordinatorEntity[HomeLabDataUpdateCoordinator], SensorEntity):
    """Per-Docker-stack sensor."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: HomeLabDataUpdateCoordinator,
        slug: str,
        key: str,
        name: str,
        field: str,
        unit: str | None,
        state_class: SensorStateClass | None,
        icon: str,
    ) -> None:
        super().__init__(coordinator)
        self._slug = slug
        self._field = field
        stack = self._find_stack() or {"slug": slug, "name": slug}
        hostname = (coordinator.data or {}).get("host", {}).get("hostname", "homelab")
        self._attr_unique_id = f"homelab_{hostname}_stack_{stack.get('entitySlug', slug)}_{key}"
        self._attr_name = name
        self._attr_native_unit_of_measurement = unit
        self._attr_state_class = state_class
        self._attr_icon = icon
        self._attr_device_info = _stack_device(coordinator.data or {}, stack)

    def _find_stack(self) -> dict[str, Any] | None:
        for stack in (self.coordinator.data or {}).get("stacks", []):
            if stack.get("slug") == self._slug:
                return stack
        return None

    @property
    def native_value(self) -> Any:
        stack = self._find_stack()
        return stack.get(self._field) if stack else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        stack = self._find_stack()
        if not stack or self._field != "runningCount":
            return {}
        return {
            "total_containers": stack.get("totalCount", 0),
            "unhealthy_count": stack.get("unhealthyCount", 0),
            "ports": stack.get("ports", []),
            "web_url": stack.get("webUrl", ""),
            "category": stack.get("category", ""),
            "protected": stack.get("protected", False),
            "containers": [
                {
                    "name": c.get("name"),
                    "state": c.get("state"),
                    "health": c.get("health"),
                    "webPort": c.get("webPort"),
                }
                for c in stack.get("containers", [])
            ],
        }
