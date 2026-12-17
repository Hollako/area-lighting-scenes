"""Manage per-area presets independently of dashboards and hardware."""
import asyncio

from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.core import State
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import area_registry, device_registry, entity_registry
from homeassistant.helpers.state import async_reproduce_state
from homeassistant.helpers.storage import Store

DOMAIN = "area_lighting_scenes"
LEVELS = (100, 70, 40, 20, 0)
DEFAULT_NAMES = ("High", "Medium", "Low", "Night", "Off")
DEFAULT_ICONS = ("mdi:brightness-7", "mdi:brightness-6", "mdi:brightness-5", "mdi:weather-night", "mdi:lightbulb-off-outline")
MAX_SLOTS = 16
COLOR_ATTRIBUTES = {
    "color_temp": "color_temp_kelvin",
    "hs": "hs_color",
    "rgb": "rgb_color",
    "rgbw": "rgbw_color",
    "rgbww": "rgbww_color",
    "xy": "xy_color",
}


def slot_name(slot):
    if slot > len(DEFAULT_NAMES):
        return f"Scene {slot}"
    return DEFAULT_NAMES[slot - 1]

def slot_icon(slot):
    return DEFAULT_ICONS[slot - 1] if slot <= len(DEFAULT_ICONS) else "mdi:palette-outline"


def capture_light(state):
    if state.state == "off":
        return {"state": "off", "attributes": {}}
    mode = state.attributes.get("color_mode")
    attributes = {}
    for key in ("color_mode", "brightness", "effect", COLOR_ATTRIBUTES.get(mode)):
        if key and (value := state.attributes.get(key)) is not None:
            attributes[key] = list(value) if isinstance(value, tuple) else value
    return {"state": "on", "attributes": attributes}

def matches_light(state, target):
    if state is None or state.state != target["state"]:
        return False
    for key, expected in target["attributes"].items():
        current = state.attributes.get(key)
        if key == "brightness" and isinstance(current, (int, float)):
            if abs(current - expected) <= 1:
                continue
        if isinstance(current, tuple):
            current = list(current)
        if current != expected:
            return False
    return True


class SceneManager:
    def __init__(self, hass):
        self.hass = hass
        self.areas = area_registry.async_get(hass)
        self.devices = device_registry.async_get(hass)
        self.registry = entity_registry.async_get(hass)
        self.store = Store(hass, 1, DOMAIN, atomic_writes=True)
        self.settings = {}
        self.lock = asyncio.Lock()
        self.entities = {}

    def count(self, area_id):
        return self.settings.get(area_id, {}).get("count", len(LEVELS))

    def snapshots(self, area_id):
        return self.settings.get(area_id, {}).get("snapshots", {})

    def name(self, area_id, slot):
        return self.settings.get(area_id, {}).get("names", {}).get(str(slot), slot_name(slot))

    def icon(self, area_id, slot):
        return self.settings.get(area_id, {}).get("icons", {}).get(str(slot))

    def lights_by_area(self):
        result = {area.id: [] for area in self.areas.async_list_areas()}
        for entry in self.registry.entities.values():
            if entry.domain != "light" or entry.disabled or entry.hidden_by:
                continue
            area_id = entry.area_id
            if not area_id and entry.device_id:
                device = self.devices.async_get(entry.device_id)
                area_id = device.area_id if device else None
            if area_id in result:
                result[area_id].append(entry)
        return result

    def selected_lights(self, area_id, slot, entries):
        choices = self.settings.get(area_id, {}).get("members", {}).get(str(slot))
        return entries if choices is None else [entry for entry in entries if entry.id in choices]

    def target_states(self, area_id, slot, entries):
        stored = self.snapshots(area_id).get(str(slot))
        if stored is not None:
            return {entry.entity_id: stored[entry.id] for entry in entries if entry.id in stored}
        if slot > len(LEVELS):
            return {}
        level = LEVELS[slot - 1]
        targets = {}
        for entry in entries:
            live = self.hass.states.get(entry.entity_id)
            modes = set(live.attributes.get("supported_color_modes") or ()) if live else set()
            attributes = {"brightness": round(level * 255 / 100)} if level and modes - {"onoff", "unknown"} else {}
            targets[entry.entity_id] = {"state": "on" if level else "off", "attributes": attributes}
        return targets

    def panel_presets(self, area_id):
        """List presets for an area explicitly assigned to a trusted panel."""
        entries = self.lights_by_area().get(area_id)
        if not entries:
            return {}
        result = {}
        for slot in range(1, self.count(area_id) + 1):
            entity_id = self.registry.async_get_entity_id("scene", DOMAIN, f"{area_id}:{slot}")
            scene = self.registry.async_get(entity_id) if entity_id else None
            if scene and (scene.hidden_by or scene.disabled):
                continue
            selected = self.selected_lights(area_id, slot, entries)
            targets = self.target_states(area_id, slot, selected)
            result[slot] = {
                "name": self.name(area_id, slot), "entity_id": entity_id,
                "icon": self.icon(area_id, slot) or (scene.icon if scene else None) or slot_icon(slot),
                "can_recall": bool(targets),
                "can_save": bool(selected),
                "matched": bool(targets) and all(matches_light(self.hass.states.get(id_), target)
                                                 for id_, target in targets.items()),
            }
        return result

    def list_areas(self, user):
        membership = self.lights_by_area()
        result = []
        for area in sorted(self.areas.async_list_areas(), key=lambda item: item.name.casefold()):
            entries = membership[area.id]
            lights = [item.entity_id for item in entries if not item.hidden_by
                      and user.permissions.check_entity(item.entity_id, POLICY_READ)]
            can_edit = bool(entries) and all(user.permissions.check_entity(item.entity_id, POLICY_CONTROL)
                                             for item in entries)
            slots = []
            for slot in range(1, self.count(area.id) + 1):
                scene_id = self.registry.async_get_entity_id("scene", DOMAIN, f"{area.id}:{slot}")
                scene = self.registry.async_get(scene_id) if scene_id else None
                if scene and scene.hidden_by:
                    continue
                can_control_scene = not scene_id or user.permissions.check_entity(scene_id, POLICY_CONTROL)
                if scene_id and not user.permissions.check_entity(scene_id, POLICY_READ):
                    scene_id = None
                selected = self.selected_lights(area.id, slot, entries)
                can_save = bool(selected) and all(user.permissions.check_entity(item.entity_id, POLICY_CONTROL)
                                                  for item in selected)
                targets = {}
                if scene_id and all(item.entity_id in lights for item in selected):
                    targets = self.target_states(area.id, slot, selected)
                slots.append({
                    "number": slot, "name": self.name(area.id, slot),
                    "icon": self.icon(area.id, slot) or (scene.icon if scene else None) or slot_icon(slot),
                    "icon_setting": self.icon(area.id, slot),
                    "default_icon": (scene.icon if scene else None) or slot_icon(slot),
                    "saved": str(slot) in self.snapshots(area.id), "entity_id": scene_id,
                    "can_save": can_save and can_control_scene,
                    "can_edit": can_edit and can_control_scene,
                    "can_rename": (user.is_admin or can_edit) and can_control_scene,
                    "members": [item.entity_id for item in selected if item.entity_id in lights],
                    "targets": targets,
                })
            if user.is_admin or lights:
                result.append({"id": area.id, "name": area.name, "lights": lights,
                               "slots": slots, "count": self.count(area.id)})
        return result

    async def update_area(self, area_id, **changes):
        updated = {**self.settings, area_id: {**self.settings.get(area_id, {}), **changes}}
        await self.store.async_save(updated)
        self.settings = updated

    def require_area(self, area_id):
        if self.areas.async_get_area(area_id) is None:
            raise ServiceValidationError("This area no longer exists")

    def require_slot_access(self, user, area_id, slot):
        self.require_area(area_id)
        if slot > self.count(area_id):
            raise ServiceValidationError("This slot is no longer visible")
        scene_id = self.registry.async_get_entity_id("scene", DOMAIN, f"{area_id}:{slot}")
        if scene_id and not user.permissions.check_entity(scene_id, POLICY_CONTROL):
            raise Unauthorized(user_id=user.id, entity_id=scene_id)

    def capture(self, entry):
        state = self.hass.states.get(entry.entity_id)
        if state is None or state.state not in ("on", "off"):
            return None
        return capture_light(state)

    async def save(self, user, area_id, slot):
        return await self._save(area_id, slot, user)

    async def save_from_panel(self, area_id, slot):
        """Save a selected preset from a confirmed, area-bound panel command."""
        return await self._save(area_id, slot)

    async def _save(self, area_id, slot, user=None):
        async with self.lock:
            if user is None:
                self.require_area(area_id)
                if not self.panel_presets(area_id).get(slot, {}).get("can_save"):
                    raise ServiceValidationError("This preset is no longer available to save")
            else:
                self.require_slot_access(user, area_id, slot)
            entries = self.selected_lights(area_id, slot, self.lights_by_area()[area_id])
            if not entries:
                raise ServiceValidationError("Assign lights to this area before saving")
            snapshot = {}
            skipped = []
            key = str(slot)
            snapshots = self.snapshots(area_id)
            previous = snapshots.get(key, {})
            for entry in entries:
                if user is not None and not user.permissions.check_entity(entry.entity_id, POLICY_CONTROL):
                    raise Unauthorized(user_id=user.id, entity_id=entry.entity_id)
                if (current := self.capture(entry)) is not None:
                    snapshot[entry.id] = current
                else:
                    skipped.append(entry.entity_id)
                    if entry.id in previous:
                        snapshot[entry.id] = previous[entry.id]
            if len(skipped) == len(entries):
                raise ServiceValidationError("No selected lights are available. Scene was not saved.")
            await self.update_area(area_id, snapshots={**snapshots, key: snapshot})
            return skipped

    async def set_members(self, user, area_id, slot, entity_id, included):
        async with self.lock:
            self.require_slot_access(user, area_id, slot)
            entries = self.lights_by_area()[area_id]
            for entry in entries:
                if not user.permissions.check_entity(entry.entity_id, POLICY_CONTROL):
                    raise Unauthorized(user_id=user.id, entity_id=entry.entity_id)
            target = next((entry for entry in entries if entry.entity_id == entity_id), None)
            if target is None:
                raise ServiceValidationError("This light is no longer available in the area")
            selection = {entry.id for entry in self.selected_lights(area_id, slot, entries)}
            if included == (target.id in selection):
                return
            key = str(slot)
            if included:
                selection.add(target.id)
            else:
                selection.discard(target.id)
            members = self.settings.get(area_id, {}).get("members", {})
            changes = {"members": {**members, key: sorted(selection)}}
            snapshots = self.snapshots(area_id)
            if key in snapshots:
                after = dict(snapshots[key])
                if not included:
                    after.pop(target.id, None)
                elif (current := self.capture(target)) is not None:
                    after[target.id] = current
                changes["snapshots"] = {**snapshots, key: after}
            await self.update_area(area_id, **changes)

    async def resize(self, area_id, count):
        async with self.lock:
            self.require_area(area_id)
            await self.update_area(area_id, count=count)

    async def edit_preset(self, user, area_id, slot, name, icon):
        async with self.lock:
            self.require_slot_access(user, area_id, slot)
            if not user.is_admin:
                entries = self.lights_by_area()[area_id]
                if not entries or any(not user.permissions.check_entity(entry.entity_id, POLICY_CONTROL)
                                      for entry in entries):
                    raise Unauthorized(user_id=user.id)
            names = dict(self.settings.get(area_id, {}).get("names", {}))
            names[str(slot)] = name
            changes = {"names": names}
            if icon is not None:
                icons = dict(self.settings.get(area_id, {}).get("icons", {}))
                if icon:
                    icons[str(slot)] = icon
                else:
                    icons.pop(str(slot), None)
                changes["icons"] = icons
            await self.update_area(area_id, **changes)

    async def activate(self, area_id, slot, context):
        self.require_area(area_id)
        if slot > self.count(area_id):
            raise ServiceValidationError("This slot is hidden")
        entries = self.selected_lights(area_id, slot, self.lights_by_area()[area_id])
        if str(slot) not in self.snapshots(area_id) and slot > len(LEVELS):
            raise ServiceValidationError("Save lighting into this slot before recalling it")
        desired = [State(entity_id, target["state"], target["attributes"])
                   for entity_id, target in self.target_states(area_id, slot, entries).items()]
        if not desired:
            raise ServiceValidationError("There are no saved lights in this area")
        if context and context.user_id:
            user = await self.hass.auth.async_get_user(context.user_id)
            for state in desired:
                if not user or not user.permissions.check_entity(state.entity_id, POLICY_CONTROL):
                    raise Unauthorized(context=context, entity_id=state.entity_id)
        await async_reproduce_state(self.hass, desired, context=context)
