# Area Lighting Scenes

Save and recall lighting presets for each Home Assistant area. The integration includes a sidebar dashboard and a dashboard card.

<!-- ha-marketplace:exclude-start -->
## Install from Marketplace

1. On Home Assistant 2026.11 or later, open **Settings → Marketplace → Add from link**.
2. Enter `Hollako/area-lighting-scenes` and select **Add**. Connect GitHub if prompted.
3. Open **Area Lighting Scenes**, select **Install**, and restart Home Assistant when prompted.

For a manual installation, copy `custom_components/area_lighting_scenes` into Home Assistant's `config/custom_components` directory and restart Home Assistant.
<!-- ha-marketplace:exclude-end -->

## Set up

In **Settings → Devices & services → Add integration**, select **Area Lighting Scenes**. Open the dashboard of the same name in the sidebar.

Each Home Assistant area starts with **High (100%)**, **Medium (70%)**, **Low (40%)**, **Night (20%)**, and **Off**. The defaults use the lights assigned to the area, including lights that inherit their device’s area. On/off lights turn on for every nonzero preset.

Select an area and a preset, then use the light controls to set the room. The highlighted preset is the target shown next to **Save current**. Click **Save current** and confirm. Home Assistant stores the result across restarts. The dashboard and native `scene.*` entities recall the same presets. Adding slots leaves the new slots empty until saved. Administrators can set each area to **1–16 slots**. Reducing the count hides the extra slots and keeps their saved states for later.

Dashboard users need control permission for the lights selected in the preset. Saving skips unavailable lights and keeps any settings already saved for them. At least one selected light must be available to save.

## Add a card to another Home Assistant dashboard

Edit the dashboard, choose **Add card**, and search for **Area Lighting Scenes**. Refresh Home Assistant if the card picker was open during installation. The integration registers the card automatically.

The card shows one area's presets. Tap a preset to recall it, or hold it and confirm to save the current lighting. With a keyboard, use **Shift+Enter** to open the save confirmation. Pick the **Area** and optional **Title** in the visual editor. Leaving the area blank uses the first area with lights. On a Sections dashboard, use **Layout** to resize the card and **Visibility** to choose when it appears.

Use **Preset display** in the card editor or the sidebar to show names, icons, or both. The card keeps its own setting. The sidebar remembers your choice in the browser.

The card and sidebar dashboard use the same saved presets and confirmation. Entities marked hidden in Home Assistant stay out of the interfaces and the lights controlled by presets.

The browser remembers the last selected preset in each area for the signed-in Home Assistant user. Refreshing restores its highlight without recalling it.

A filled preset button means the lights it would recall match the preset. For an edited preset, this includes lights with saved states. The sidebar also outlines the selected save target. Changing the lights from another Home Assistant card updates the match without changing the save target.

Select a preset to see which lights are included. Use the **Included** or **Excluded** button beside each light to change its membership in that preset. Existing saved settings for the other lights are kept. If you add an available light to a saved preset, its current settings become part of that preset.

Use **Edit preset** on the sidebar dashboard to change its name or icon. Pick a suggested icon or enter an icon such as `mdi:weather-night`. The card uses the same name and icon when its display mode includes them. The scene entity ID stays the same. The sidebar also holds the light controls, membership toggles, and slot count settings.
