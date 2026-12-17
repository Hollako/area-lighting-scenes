"""Expose area presets as native Home Assistant scene entities."""
from homeassistant.components.scene import Scene
from homeassistant.core import callback

from .manager import LEVELS, slot_icon


async def async_setup_entry(hass, entry, async_add_entities):
    manager = entry.runtime_data

    @callback
    def refresh(_event=None):
        new_entities = []
        areas = {area.id: area for area in manager.areas.async_list_areas()}
        for area in areas.values():
            for slot in range(1, manager.count(area.id) + 1):
                if slot > len(LEVELS) and str(slot) not in manager.snapshots(area.id):
                    continue
                key = (area.id, slot)
                if key not in manager.entities:
                    scene = manager.entities[key] = AreaScene(manager, area, slot)
                    new_entities.append(scene)
        for (area_id, slot), scene in manager.entities.items():
            area = areas.get(area_id)
            scene._attr_available = area is not None and slot <= manager.count(area_id)
            if area:
                scene._attr_name = f"{area.name} Lighting {manager.name(area_id, slot)}"
                scene._attr_icon = manager.icon(area_id, slot) or slot_icon(slot)
            if scene.entity_id and scene.hass:
                registered = manager.registry.async_get(scene.entity_id)
                if registered and (registered.original_name != scene.name or registered.original_icon != scene.icon):
                    manager.registry.async_update_entity(scene.entity_id, original_name=scene.name, original_icon=scene.icon)
                scene.async_write_ha_state()
        if new_entities:
            async_add_entities(new_entities)

    manager.refresh_entities = refresh
    entry.async_on_unload(hass.bus.async_listen("area_registry_updated", refresh))
    refresh()


class AreaScene(Scene):
    _attr_should_poll = False

    def __init__(self, manager, area, slot):
        self.manager = manager
        self.area_id = area.id
        self.slot = slot
        self._attr_name = f"{area.name} Lighting {manager.name(area.id, slot)}"
        self._attr_unique_id = f"{area.id}:{slot}"
        self._attr_icon = manager.icon(area.id, slot) or slot_icon(slot)

    @property
    def name(self):
        return self._attr_name

    @property
    def icon(self):
        return self._attr_icon

    async def async_activate(self, **kwargs):
        await self.manager.activate(self.area_id, self.slot, self._context)
