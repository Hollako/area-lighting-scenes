const PRESET_DISPLAYS = [
  {value: "names", label: "Names only"},
  {value: "icons", label: "Icons only"},
  {value: "both", label: "Icons and names"},
];
const SUGGESTED_PRESET_ICONS = [
  "mdi:brightness-7", "mdi:brightness-6", "mdi:brightness-5", "mdi:weather-night",
  "mdi:lightbulb-off-outline", "mdi:lightbulb-on", "mdi:lightbulb-group-outline", "mdi:led-strip-variant",
  "mdi:television", "mdi:movie-open", "mdi:sofa-outline", "mdi:food-fork-drink",
  "mdi:weather-sunset", "mdi:desk-lamp", "mdi:star-outline", "mdi:palette-outline",
];

function matchesLightState(live, target) {
  if (!live || live.state !== target.state) return false;
  return Object.entries(target.attributes).every(([key, expected]) => {
    const current = live.attributes[key];
    if (key === "brightness" && typeof current === "number")
      return Math.abs(current - expected) <= 1;
    if (Array.isArray(expected))
      return Array.isArray(current) && expected.length === current.length &&
        expected.every((value, index) => value === current[index]);
    return current === expected;
  });
}

class AreaLightingScenesDashboard extends HTMLElement {
  set hass(hass) {
    this.homeAssistant = hass;
    if (!this.root) this.mount();
    this.updateLightStates();
    this.updateMatches();
  }

  connectedCallback() {
    this.timer = setInterval(() => this.refresh(), 5000);
  }

  disconnectedCallback() {
    clearInterval(this.timer);
  }

  mount() {
    this.innerHTML = `
      <style>
        area-lighting-scenes [hidden] { display: none !important; }
        area-lighting-scenes main { max-width: 900px; margin: 24px auto; padding: 0 18px 32px; }
        area-lighting-scenes-card > ha-card { height: 100%; overflow: auto; }
        area-lighting-scenes-card area-lighting-scenes main { margin: 0 auto; padding: 16px; }
        area-lighting-scenes h1 { margin: 0 0 20px; }
        area-lighting-scenes-card h1 { margin-bottom: 12px; text-align: center; font-size: 1.25rem; }
        area-lighting-scenes h2 { margin: 24px 0 10px; }
        area-lighting-scenes button, area-lighting-scenes input, area-lighting-scenes select {
          font: inherit; color: var(--primary-text-color); accent-color: var(--primary-color);
        }
        area-lighting-scenes button, area-lighting-scenes input[type=number], area-lighting-scenes input[type=text],
        area-lighting-scenes select {
          background: var(--card-background-color); border: 1px solid var(--divider-color);
          border-radius: 8px; padding: 8px 12px; min-height: 40px; box-sizing: border-box;
        }
        area-lighting-scenes button { cursor: pointer; }
        area-lighting-scenes button:disabled { opacity: .52; cursor: default; }
        area-lighting-scenes [data-toolbar] { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
        area-lighting-scenes [data-toolbar] input { width: 72px; }
        area-lighting-scenes [data-area-field] { display: flex; align-items: center; gap: 8px; }
        area-lighting-scenes:not([data-compact]) [data-slot] [aria-pressed=true] {
          border-color: var(--primary-color); color: var(--primary-color);
          box-shadow: inset 0 0 0 1px var(--primary-color); font-weight: 700;
        }
        area-lighting-scenes [data-preset-heading] {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
          margin: 20px 0 10px;
        }
        area-lighting-scenes [data-preset-heading] h2 { margin: 0; }
        area-lighting-scenes [data-save-tools] { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        area-lighting-scenes button[data-save-current] {
          color: var(--text-primary-color, white); background: var(--primary-color);
          border-color: var(--primary-color); font-weight: 700;
        }
        area-lighting-scenes [data-slots] {
          display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 142px), 1fr)); gap: 10px;
        }
        area-lighting-scenes [data-slot] {
          display: grid; gap: 7px; padding: 10px; border: 1px solid var(--divider-color);
          border-radius: 12px; background: var(--card-background-color);
        }
        area-lighting-scenes [data-recall] {
          font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 6px;
        }
        area-lighting-scenes [data-recall] ha-icon { flex: 0 0 auto; --mdc-icon-size: 20px; }
        area-lighting-scenes-card [data-slots] {
          grid-template-columns: repeat(auto-fit, minmax(min(100%, 92px), 1fr));
        }
        area-lighting-scenes-card [data-slot] { padding: 0; border: 0; }
        area-lighting-scenes-card [data-recall] {
          overflow-wrap: anywhere; touch-action: manipulation; user-select: none; -webkit-touch-callout: none;
        }
        area-lighting-scenes button[data-matches] {
          background: var(--primary-color); color: var(--text-primary-color, white);
          border-color: var(--primary-color);
        }
        area-lighting-scenes:not([data-compact]) [data-slot] button[data-matches][aria-pressed=true] {
          color: var(--text-primary-color, white);
          box-shadow: inset 0 0 0 1px var(--text-primary-color, white);
        }
        area-lighting-scenes [data-lights] { display: grid; }
        area-lighting-scenes [data-light] {
          display: flex; align-items: center; gap: 10px; padding: 8px 0;
          border-bottom: 1px solid var(--divider-color);
        }
        area-lighting-scenes [data-light] input { width: clamp(58px, 20vw, 150px); }
        area-lighting-scenes [data-light-name] {
          flex: 1; min-width: 0; overflow-wrap: anywhere; text-align: start; border: 0;
        }
        area-lighting-scenes [data-toggle] { min-width: 76px; }
        area-lighting-scenes [data-membership] { min-width: 94px; }
        area-lighting-scenes [data-membership][aria-pressed=true] {
          color: var(--primary-color); border-color: var(--primary-color); font-weight: 600;
        }
        area-lighting-scenes [data-status] { min-height: 1.5em; }
        area-lighting-scenes-card [data-status]:empty { display: none; }
        area-lighting-scenes dialog {
          width: min(440px, calc(100% - 56px)); max-height: 80vh; color: var(--primary-text-color);
          background: var(--card-background-color); border: 1px solid var(--divider-color); border-radius: 12px;
        }
        area-lighting-scenes dialog::backdrop { background: #0008; }
        area-lighting-scenes dialog label { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
        area-lighting-scenes [data-dialog-actions] { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
        area-lighting-scenes [data-icon-field] input { min-width: 0; flex: 1; }
        area-lighting-scenes [data-icon-choices] {
          display: grid; grid-template-columns: repeat(auto-fit, minmax(42px, 1fr)); gap: 6px;
        }
        area-lighting-scenes [data-icon-choices] button { padding: 6px; }
        area-lighting-scenes [data-icon-choices] [aria-pressed=true] {
          color: var(--primary-color); border-color: var(--primary-color);
        }
      </style>
      <ha-menu-button></ha-menu-button>
      <main>
        <h1>Area Lighting Scenes</h1>
        <div data-toolbar>
          <label data-area-field>Area <select data-areas></select></label>
          <label data-area-field>Preset display <select data-display></select></label>
          <form data-resize hidden>
            <label>Scene slots <input data-count type="number" min="1" max="16" required></label>
            <button type="submit">Apply</button>
          </form>
        </div>
        <p data-status role="status" aria-live="polite"></p>
        <section data-area-controls hidden>
          <div data-preset-heading>
            <h2>Scene presets</h2>
            <div data-save-tools>
              <span data-save-target></span>
              <button type="button" data-save-current disabled>Save current</button>
            </div>
          </div>
          <div data-slots></div>
          <div data-light-controls>
            <h2>Lights</h2>
            <div data-lights></div>
          </div>
        </section>
        <dialog data-rename aria-label="Edit preset">
          <form data-rename-form>
            <label>Preset name <input type="text" data-name required maxlength="40"></label>
            <label data-icon-field>Icon <ha-icon data-icon-preview aria-hidden="true"></ha-icon>
              <input type="text" data-preset-icon maxlength="80" spellcheck="false">
            </label>
            <div data-icon-choices role="group" aria-label="Suggested icons"></div>
            <div data-dialog-actions>
              <button type="button" data-icon-reset>Use default icon</button>
              <button type="button" data-rename-cancel>Cancel</button>
              <button type="submit">Apply</button>
            </div>
          </form>
        </dialog>
      </main>`;
    this.root = this.querySelector("main");
    this.querySelector("ha-menu-button").hass = this.homeAssistant;
    this.picker = this.querySelector("[data-areas]");
    this.picker.onchange = () => {
      this.selectedAreaId = this.picker.value;
      this.writeSelection("area", this.selectedAreaId);
      this.renderArea();
    };
    this.selectedSlots = new Map();
    this.selectedAreaId = this.readSelection("area");
    const displayPicker = this.querySelector("[data-display]");
    displayPicker.replaceChildren(...PRESET_DISPLAYS.map(mode => new Option(mode.label, mode.value)));
    const display = this.cardConfig ? this.cardConfig.display : this.readSelection("display");
    this.presetDisplay = PRESET_DISPLAYS.some(mode => mode.value === display) ? display : "names";
    displayPicker.value = this.presetDisplay;
    displayPicker.onchange = () => {
      this.presetDisplay = displayPicker.value;
      this.writeSelection("display", this.presetDisplay);
      this.renderArea();
    };
    this.saveButton = this.querySelector("[data-save-current]");
    this.saveButton.onclick = () => this.saveCurrent();
    this.status = this.querySelector("[data-status]");
    this.count = this.querySelector("[data-count]");
    if (this.cardConfig) {
      this.setAttribute("data-compact", "");
      this.querySelector("ha-menu-button").hidden = true;
      const title = this.cardConfig.title?.trim();
      const heading = this.querySelector("h1");
      heading.hidden = !title;
      if (title) heading.textContent = title;
      this.querySelector("[data-toolbar]").hidden = true;
      this.querySelector("[data-preset-heading]").remove();
      this.saveButton = undefined;
      this.querySelector("[data-light-controls]").hidden = true;
    }
    this.querySelector("[data-resize]").onsubmit = event => {
      event.preventDefault();
      this.resize();
    };
    this.renameDialog = this.querySelector("[data-rename]");
    this.querySelector("[data-rename-cancel]").onclick = () => this.renameDialog.close();
    this.refresh();
  }

  get area() {
    return this.areas?.find(area => area.id === (this.cardConfig?.area || this.selectedAreaId));
  }

  get selectedSlot() {
    const area = this.area;
    if (!area) return undefined;
    const number = this.selectedSlots.get(area.id) ?? Number(this.readSelection(`preset:${area.id}`));
    return area.slots.find(slot => slot.number === number);
  }

  readSelection(key) {
    try {
      return window.localStorage.getItem(`area-lighting-scenes:${this.homeAssistant.user.id}:${key}`);
    } catch {
      return null;
    }
  }

  writeSelection(key, value) {
    try {
      window.localStorage.setItem(`area-lighting-scenes:${this.homeAssistant.user.id}:${key}`, String(value));
    } catch {
      // Keep the current selection in memory if the browser blocks storage.
    }
  }

  async refresh() {
    if (!this.root || this.loading || this.busy) return;
    this.loading = true;
    try {
      const areas = await this.homeAssistant.callWS({type: "area_lighting_scenes/areas"});
      if (!this.busy) this.setAreas(areas);
    } catch (error) {
      this.status.textContent = error.message || "Could not load areas.";
    } finally {
      this.loading = false;
    }
  }

  setAreas(areas) {
    if (JSON.stringify(this.areas) === JSON.stringify(areas)) return;
    this.areas = areas;
    if (!areas.some(area => area.id === this.selectedAreaId))
      this.selectedAreaId = (areas.find(area => area.lights.length) || areas[0])?.id;
    if (!this.cardConfig) {
      this.picker.replaceChildren(...areas.map(area => new Option(area.name, area.id)));
      this.picker.value = this.selectedAreaId ?? "";
    }
    this.renderArea();
  }

  renderArea() {
    const area = this.area;
    this.querySelector("[data-area-controls]").hidden = !area;
    this.querySelector("[data-resize]").hidden = Boolean(this.cardConfig || !area || !this.homeAssistant.user.is_admin);
    if (!area) {
      this.status.textContent = this.cardConfig?.area ? "This area is unavailable." : "No areas with accessible lights.";
      this.updateSelection();
      return;
    }
    this.status.textContent = area.lights.length ? "" : "Assign lights to this area to use its presets.";
    this.count.value = area.count;
    this.querySelector("[data-slots]").replaceChildren(...area.slots.map(slot => {
      const card = document.createElement("div");
      card.dataset.slot = slot.number;
      const recall = document.createElement("button");
      recall.dataset.recall = "";
      recall.dataset.slotNumber = slot.number;
      if (this.presetDisplay !== "names") {
        const icon = document.createElement("ha-icon");
        icon.setAttribute("icon", slot.icon || "mdi:palette-outline");
        icon.setAttribute("aria-hidden", "true");
        recall.append(icon);
      }
      if (this.presetDisplay !== "icons") recall.append(slot.name);
      recall.title = slot.name;
      recall.disabled = !area.lights.length || (!slot.entity_id && !slot.can_save);
      const select = () => {
        if (this.busy) return;
        this.selectedSlots.set(area.id, slot.number);
        this.writeSelection(`preset:${area.id}`, slot.number);
        this.updateSelection();
        if (slot.entity_id && slot.members.length)
          this.run(() => this.homeAssistant.callService("scene", "turn_on", {entity_id: slot.entity_id}),
            this.cardConfig ? "" : `${slot.name} recalled.`);
        else this.status.textContent = "";
      };
      if (this.cardConfig) this.bindCardPreset(recall, area, slot, select);
      else recall.onclick = select;
      card.append(recall);
      if (!this.cardConfig) {
        const rename = document.createElement("button");
        rename.type = "button";
        rename.textContent = "Edit preset";
        rename.setAttribute("aria-label", `Edit ${slot.name}`);
        rename.disabled = !slot.can_rename;
        rename.onclick = () => this.editPreset(area, slot);
        card.append(rename);
      }
      return card;
    }));
    this.updateMatches();
    if (this.cardConfig) {
      this.updateSelection();
      return;
    }
    this.lightRows = area.lights.map(entity => {
      const row = document.createElement("div");
      row.dataset.light = "";
      const name = document.createElement("button");
      name.dataset.lightName = "";
      name.onclick = () => this.dispatchEvent(new CustomEvent("hass-more-info", {
        detail: {entityId: entity}, bubbles: true, composed: true,
      }));
      const brightness = document.createElement("input");
      brightness.type = "range";
      brightness.min = "1";
      brightness.max = "100";
      brightness.onchange = () => this.run(() => this.homeAssistant.callService("light", "turn_on", {
        entity_id: entity, brightness_pct: Number(brightness.value),
      }));
      const power = document.createElement("button");
      power.dataset.toggle = "";
      power.onclick = () => this.run(() => this.homeAssistant.callService("light", "toggle", {entity_id: entity}));
      const membership = document.createElement("button");
      membership.type = "button";
      membership.dataset.membership = "";
      membership.onclick = () => this.toggleMembership(entity);
      row.append(name, brightness, power, membership);
      return {row, name, brightness, power, membership, entity};
    });
    this.querySelector("[data-lights]").replaceChildren(...this.lightRows.map(light => light.row));
    this.updateLightStates();
    this.updateSelection();
  }

  bindCardPreset(button, area, slot, recall) {
    let start;
    let suppressClick = false;
    if (slot.can_save) {
      button.title = `${slot.name} · Tap to recall. Hold to save.`;
      button.setAttribute("aria-keyshortcuts", "Shift+Enter");
    }
    button.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary) return;
      start = {id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp};
      suppressClick = false;
    };
    const cancel = event => {
      if (start?.id !== event.pointerId) return;
      start = undefined;
      suppressClick = true;
    };
    button.onpointercancel = cancel;
    button.onpointerleave = cancel;
    button.onpointermove = event => {
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10)
        cancel(event);
    };
    button.onpointerup = event => {
      if (start?.id !== event.pointerId) return;
      const held = event.timeStamp - start.time >= 550;
      start = undefined;
      if (held) {
        suppressClick = true;
        this.savePreset(area, slot);
      }
    };
    button.oncontextmenu = event => { if (start) event.preventDefault(); };
    button.onkeydown = event => {
      if (!event.shiftKey || event.key !== "Enter" || !slot.can_save) return;
      event.preventDefault();
      if (!event.repeat) this.savePreset(area, slot);
    };
    button.onclick = event => {
      // Keyboard clicks have no pointer sequence and should still recall.
      if (!suppressClick || event.detail === 0) recall();
      suppressClick = false;
    };
  }

  updateMatches() {
    const area = this.area;
    if (!area) return;
    const slots = new Map(area.slots.map(slot => [slot.number, slot]));
    for (const button of this.querySelectorAll("[data-slot-number]")) {
      const slot = slots.get(Number(button.dataset.slotNumber));
      if (!slot) continue;
      const targets = Object.entries(slot.targets ?? {});
      const matches = targets.length > 0 && targets.every(([id, target]) =>
        matchesLightState(this.homeAssistant.states[id], target));
      button.toggleAttribute("data-matches", matches);
      const label = matches ? `${slot.name}, matches current lighting` : slot.name;
      if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
    }
  }

  updateSelection() {
    const area = this.area;
    const slot = this.selectedSlot;
    this.picker.disabled = Boolean(this.busy || !this.areas?.length);
    for (const button of this.querySelectorAll("[data-slot-number]"))
      button.setAttribute("aria-pressed", String(Number(button.dataset.slotNumber) === slot?.number));
    if (this.saveButton) {
      this.querySelector("[data-save-target]").textContent = slot
        ? `${area.name} · ${slot.name}`
        : "Select a preset to save";
      this.saveButton.disabled = Boolean(this.busy || !slot?.can_save);
      this.saveButton.title = slot ? `Save current lighting to ${area.name} · ${slot.name}` : "Select a preset to save";
    }
    for (const {entity, name, membership} of this.lightRows ?? []) {
      const included = slot?.members.includes(entity);
      const action = included ? "Exclude" : "Include";
      membership.textContent = slot ? (included ? "Included" : "Excluded") : "—";
      membership.disabled = Boolean(this.busy || !slot?.can_edit);
      membership.setAttribute("aria-pressed", String(Boolean(included)));
      membership.setAttribute("aria-label", slot ? `${action} ${name.textContent} in ${slot.name}` : "Select a preset first");
      membership.title = membership.getAttribute("aria-label");
    }
  }

  toggleMembership(entity) {
    const area = this.area;
    const slot = this.selectedSlot;
    if (this.busy || !slot?.can_edit) return;
    const included = !slot.members.includes(entity);
    const name = this.homeAssistant.states[entity]?.attributes.friendly_name || entity;
    this.run(() => this.homeAssistant.callWS({
      type: "area_lighting_scenes/members", area_id: area.id, slot: slot.number, light: entity, included,
    }), `${name} ${included ? "included in" : "excluded from"} ${slot.name}.`);
  }

  saveCurrent() {
    this.savePreset(this.area, this.selectedSlot);
  }

  savePreset(area, slot) {
    if (this.busy || !slot?.can_save) return;
    if (!window.confirm(`Save the current settings of the selected lights in ${area.name} to ${slot.name}?`)) return;
    this.run(() => this.homeAssistant.callWS({
      type: "area_lighting_scenes/save", area_id: area.id, slot: slot.number, confirm: true,
    }), this.cardConfig ? null : `${slot.name} saved.`);
  }

  updateLightStates() {
    for (const {entity, name, brightness, power} of this.lightRows ?? []) {
      const light = this.homeAssistant.states[entity];
      const label = light?.attributes.friendly_name || entity;
      const on = light?.state === "on";
      const available = on || light?.state === "off";
      if (name.textContent !== label) name.textContent = label;
      const powerLabel = available ? (on ? "On" : "Off") : "Unavailable";
      if (power.textContent !== powerLabel) power.textContent = powerLabel;
      power.disabled = !available;
      power.setAttribute("aria-label", `${label}, ${powerLabel}`);
      brightness.hidden = !light?.attributes.supported_color_modes?.some(mode => !["onoff", "unknown"].includes(mode));
      brightness.disabled = !available;
      brightness.setAttribute("aria-label", `${label} brightness`);
      if (document.activeElement !== brightness)
        brightness.value = Math.max(1, Math.round((light?.attributes.brightness ?? 255) * 100 / 255));
    }
  }

  editPreset(area, slot) {
    if (this.busy || this.renameDialog.open) return;
    const field = this.querySelector("[data-name]");
    field.value = slot.name;
    const iconField = this.querySelector("[data-preset-icon]");
    iconField.value = slot.icon_setting || "";
    iconField.placeholder = slot.default_icon || slot.icon;
    const preview = this.querySelector("[data-icon-preview]");
    const icons = this.querySelector("[data-icon-choices]");
    const updateIcon = () => {
      preview.setAttribute("icon", iconField.value || iconField.placeholder);
      for (const button of icons.querySelectorAll("button"))
        button.setAttribute("aria-pressed", String(button.dataset.icon === iconField.value));
    };
    icons.replaceChildren(...SUGGESTED_PRESET_ICONS.map(icon => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.icon = icon;
      button.title = icon;
      button.setAttribute("aria-label", icon);
      const graphic = document.createElement("ha-icon");
      graphic.setAttribute("icon", icon);
      graphic.setAttribute("aria-hidden", "true");
      button.append(graphic);
      button.onclick = () => { iconField.value = icon; updateIcon(); };
      return button;
    }));
    iconField.oninput = updateIcon;
    this.querySelector("[data-icon-reset]").onclick = () => { iconField.value = ""; updateIcon(); };
    updateIcon();
    const form = this.querySelector("[data-rename-form]");
    form.onsubmit = event => {
      event.preventDefault();
      const name = field.value.trim();
      const icon = iconField.value.trim();
      if (!name) {
        field.setCustomValidity("Enter a preset name.");
        field.reportValidity();
        field.setCustomValidity("");
        return;
      }
      if (icon && !/^[a-z0-9_-]+:[a-z0-9_-]+$/.test(icon)) {
        iconField.setCustomValidity("Enter an icon such as mdi:weather-night.");
        iconField.reportValidity();
        iconField.setCustomValidity("");
        return;
      }
      this.renameDialog.close();
      if (name !== slot.name || icon !== (slot.icon_setting || "")) this.run(() => this.homeAssistant.callWS({
        type: "area_lighting_scenes/rename", area_id: area.id, slot: slot.number, name, icon,
      }), `${name} updated.`);
    };
    this.renameDialog.showModal();
    field.select();
  }

  resize() {
    const area = this.area;
    if (!area || !this.count.reportValidity()) return;
    const count = this.count.valueAsNumber;
    if (count === area.count) return;
    if (count < area.count && !window.confirm(
      `Show only ${count} scene slots in ${area.name}? Hidden presets will be available when you increase the count again.`
    )) return;
    this.run(() => this.homeAssistant.callWS({
      type: "area_lighting_scenes/resize", area_id: area.id, count,
    }), `${count} scene slots available.`);
  }

  async run(action, message = "") {
    if (this.busy) return;
    this.busy = true;
    this.updateSelection();
    try {
      const result = await action();
      if (Array.isArray(result)) this.setAreas(result);
      if (result?.areas) this.setAreas(result.areas);
      const skipped = result?.skipped?.map(id => this.homeAssistant.states[id]?.attributes.friendly_name || id);
      this.status.textContent = message === null ? "" : skipped?.length
        ? `${message} Unavailable lights skipped: ${skipped.join(", ")}.`
        : message;
    } catch (error) {
      this.status.textContent = error.message || "Could not complete the action.";
    } finally {
      this.busy = false;
      this.updateSelection();
      this.refresh();
    }
  }
}

class AreaLightingScenesCard extends HTMLElement {
  static getConfigForm() {
    return {
      schema: [
        {name: "title", selector: {text: {}}},
        {name: "area", selector: {area: {}}},
        {name: "display", default: "names", selector: {select: {options: PRESET_DISPLAYS}}},
      ],
      computeLabel: field => ({title: "Title", area: "Area", display: "Preset display"})[field.name],
      computeHelper: field => field.name === "area" ? "Leave blank to show the first area with lights." : undefined,
    };
  }

  static getStubConfig() {
    return {type: "custom:area-lighting-scenes-card"};
  }

  setConfig(config) {
    if (config.area != null && typeof config.area !== "string")
      throw new Error("area must be a Home Assistant area ID");
    if (config.title != null && typeof config.title !== "string")
      throw new Error("title must be text");
    this.dashboard = document.createElement("area-lighting-scenes");
    this.dashboard.cardConfig = config;
    const card = document.createElement("ha-card");
    card.append(this.dashboard);
    this.replaceChildren(card);
    if (this.homeAssistant) this.dashboard.hass = this.homeAssistant;
  }

  set hass(hass) {
    this.homeAssistant = hass;
    if (this.dashboard) this.dashboard.hass = hass;
  }

  getCardSize() {
    return 4;
  }

  getGridOptions() {
    return {columns: 12, min_columns: 3, rows: 3, min_rows: 2};
  }
}

if (!customElements.get("area-lighting-scenes")) {
  customElements.define("area-lighting-scenes", AreaLightingScenesDashboard);
  customElements.define("area-lighting-scenes-card", AreaLightingScenesCard);
  (window.customCards ??= []).push({
    type: "area-lighting-scenes-card",
    name: "Area Lighting Scenes",
    description: "Recall and save lighting presets with the lights for each area.",
  });
}
