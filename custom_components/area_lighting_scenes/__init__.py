"""Standalone Home Assistant area lighting scenes and dashboard."""
from pathlib import Path

import voluptuous as vol

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform
from homeassistant.exceptions import HomeAssistantError

from .manager import DOMAIN, MAX_SLOTS, SceneManager

PANEL_URL = "area-lighting-scenes"
SCRIPT = f"/{DOMAIN}/dashboard.js"
MODULE_URL = f"{SCRIPT}?v=13"
PLATFORMS = [Platform.SCENE]


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/areas"})
@websocket_api.async_response
async def list_areas(hass, connection, msg):
    if (manager := hass.data.get(DOMAIN)) is None:
        connection.send_error(msg["id"], "not_ready", "Area Lighting Scenes is starting")
        return
    connection.send_result(msg["id"], manager.list_areas(connection.user))


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/save",
    vol.Required("area_id"): vol.All(str, vol.Length(min=1, max=120)),
    vol.Required("slot"): vol.All(int, vol.Range(min=1, max=MAX_SLOTS)),
    vol.Required("confirm"): vol.All(bool, vol.In([True])),
})
@websocket_api.async_response
async def save(hass, connection, msg):
    if (manager := hass.data.get(DOMAIN)) is None:
        connection.send_error(msg["id"], "not_ready", "Area Lighting Scenes is starting")
        return
    try:
        skipped = await manager.save(connection.user, msg["area_id"], msg["slot"])
    except HomeAssistantError as error:
        connection.send_error(msg["id"], "cannot_save", str(error))
        return
    manager.refresh_entities()
    connection.send_result(msg["id"], {"areas": manager.list_areas(connection.user), "skipped": skipped})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/resize",
    vol.Required("area_id"): vol.All(str, vol.Length(min=1, max=120)),
    vol.Required("count"): vol.All(int, vol.Range(min=1, max=MAX_SLOTS)),
})
@websocket_api.require_admin
@websocket_api.async_response
async def resize(hass, connection, msg):
    if (manager := hass.data.get(DOMAIN)) is None:
        connection.send_error(msg["id"], "not_ready", "Area Lighting Scenes is starting")
        return
    try:
        await manager.resize(msg["area_id"], msg["count"])
    except HomeAssistantError as error:
        connection.send_error(msg["id"], "cannot_resize", str(error))
        return
    manager.refresh_entities()
    connection.send_result(msg["id"], manager.list_areas(connection.user))


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/members",
    vol.Required("area_id"): vol.All(str, vol.Length(min=1, max=120)),
    vol.Required("slot"): vol.All(int, vol.Range(min=1, max=MAX_SLOTS)),
    vol.Required("light"): vol.Match(r"^light\.[a-z0-9_]+\Z"),
    vol.Required("included"): bool,
})
@websocket_api.async_response
async def set_members(hass, connection, msg):
    if (manager := hass.data.get(DOMAIN)) is None:
        connection.send_error(msg["id"], "not_ready", "Area Lighting Scenes is starting")
        return
    try:
        await manager.set_members(connection.user, msg["area_id"], msg["slot"], msg["light"], msg["included"])
    except HomeAssistantError as error:
        connection.send_error(msg["id"], "cannot_update_lights", str(error))
        return
    connection.send_result(msg["id"], manager.list_areas(connection.user))

@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/rename",
    vol.Required("area_id"): vol.All(str, vol.Length(min=1, max=120)),
    vol.Required("slot"): vol.All(int, vol.Range(min=1, max=MAX_SLOTS)),
    vol.Required("name"): vol.All(str, vol.Strip, vol.Length(min=1, max=40)),
    vol.Optional("icon"): vol.All(str, vol.Strip, vol.Length(max=80),
                                  vol.Match(r"^(?:[a-z0-9_-]+:[a-z0-9_-]+)?\Z")),
})
@websocket_api.async_response
async def rename(hass, connection, msg):
    if (manager := hass.data.get(DOMAIN)) is None:
        connection.send_error(msg["id"], "not_ready", "Area Lighting Scenes is starting")
        return
    try:
        await manager.edit_preset(connection.user, msg["area_id"], msg["slot"], msg["name"], msg.get("icon"))
    except HomeAssistantError as error:
        connection.send_error(msg["id"], "cannot_edit_preset", str(error))
        return
    manager.refresh_entities()
    connection.send_result(msg["id"], manager.list_areas(connection.user))


async def async_setup(hass, config):
    await hass.http.async_register_static_paths([
        StaticPathConfig(SCRIPT, str(Path(__file__).with_name("dashboard.js")), False)
    ])
    for handler in (list_areas, save, resize, set_members, rename):
        websocket_api.async_register_command(hass, handler)
    return True


async def async_setup_entry(hass, entry):
    manager = entry.runtime_data = SceneManager(hass)
    manager.settings = await manager.store.async_load() or {}
    hass.data[DOMAIN] = manager
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await panel_custom.async_register_panel(
        hass, PANEL_URL, PANEL_URL, sidebar_title="Area Lighting Scenes",
        sidebar_icon="mdi:lightbulb-group-outline", module_url=MODULE_URL, require_admin=False,
    )
    frontend.add_extra_js_url(hass, MODULE_URL)
    return True


async def async_unload_entry(hass, entry):
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    frontend.async_remove_panel(hass, PANEL_URL)
    frontend.remove_extra_js_url(hass, MODULE_URL)
    hass.data.pop(DOMAIN, None)
    return True
