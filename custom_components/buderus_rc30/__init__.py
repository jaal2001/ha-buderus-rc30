"""Buderus RC30 schedule through EMS-ESP with explicit, verified saves."""

from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_API_KEY, CONF_HOST, Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

from .api import EmsEspClient, EmsEspError
from .const import DOMAIN, FRONTEND_FILES
from .coordinator import Rc30Coordinator, async_take_validated_schedule
from .frontend import async_register_card
from .websocket import async_register_commands

PLATFORMS = [Platform.SENSOR]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
type Rc30ConfigEntry = ConfigEntry[Rc30Coordinator]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve and register the bundled card, once per integration setup."""
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(f"/{DOMAIN}/{name}", str(Path(__file__).parent / "www" / name), False)
            for name in FRONTEND_FILES
        ]
    )
    async_register_commands(hass)
    integration = await async_get_integration(hass, DOMAIN)
    await async_register_card(hass, str(integration.version))
    return True


async def async_setup_entry(hass: HomeAssistant, entry: Rc30ConfigEntry) -> bool:
    """Set up only after the first complete verified schedule is available."""
    client = EmsEspClient(
        async_get_clientsession(hass),
        entry.data[CONF_HOST],
        entry.data[CONF_API_KEY],
        schedule_program=entry.options.get("schedule_program", "own 1"),
    )
    coordinator = Rc30Coordinator(hass, entry, client)
    await coordinator.writer.async_initialize()
    validated = async_take_validated_schedule(hass, entry.data[CONF_HOST], entry.data[CONF_API_KEY])
    if validated is not None and validated.schedule_program == coordinator.schedule_program:
        await coordinator.async_accept_snapshot(validated)
    elif not await coordinator.async_initialize_cache():
        await coordinator.async_config_entry_first_refresh()
    if coordinator.needs_program_detection:
        try:
            await coordinator.async_detect_programs()
        except EmsEspError:
            # An unavailable identity endpoint must not prevent use of the cached own-one plan.
            pass
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: Rc30ConfigEntry) -> bool:
    """Unload platforms; the coordinator then removes its polling listener."""
    coordinator = entry.runtime_data
    unloaded = False
    try:
        await coordinator.async_prepare_unload()
        unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
        return unloaded
    finally:
        if not unloaded:
            coordinator.closing = False
