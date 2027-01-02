"""DataUpdateCoordinator for HomeLab Docker Stacks."""

from __future__ import annotations

from datetime import timedelta
import logging
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import HomeLabApiClient, HomeLabApiError, HomeLabAuthError
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)


class HomeLabDataUpdateCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Coordinator polling /api/ha/bridge/summary."""

    def __init__(
        self,
        hass: HomeAssistant,
        client: HomeLabApiClient,
        scan_interval: int,
    ) -> None:
        self.client = client
        super().__init__(
            hass,
            _LOGGER,
            name=DOMAIN,
            update_interval=timedelta(seconds=scan_interval),
        )

    async def _async_update_data(self) -> dict[str, Any]:
        try:
            return await self.client.async_get_summary()
        except HomeLabAuthError as err:
            raise ConfigEntryAuthFailed(str(err)) from err
        except HomeLabApiError as err:
            raise UpdateFailed(str(err)) from err
