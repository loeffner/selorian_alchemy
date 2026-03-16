import { MODULE_ID, MAX_SLOTS, ALCHEMY_PROPERTIES, RECIPE_TYPES, RECIPE_TOOL_MAP } from "../config.mjs";
import { InventoryManager } from "../inventory.mjs";
import { CraftingEngine } from "../crafting.mjs";

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

/**
 * Main three-column crafting UI.
 * Left: recipes, Center: crafting area + output, Right: ingredient inventory.
 */
export class AlchemyCraftingApp extends HandlebarsApplicationMixin(ApplicationV2) {

  /** Ingredient slots (up to MAX_SLOTS). Each is { ingredientUuid, name, properties } or null. */
  #slots = new Array(MAX_SLOTS).fill(null);

  /** Currently selected recipe UUID. */
  #selectedRecipeUuid = null;

  /** Crafted output item data (for drag-out). */
  #outputItemData = null;

  /** Crafted output item UUID (for drag). */
  #outputItemUuid = null;

  /** Cache of resolved ingredient items. */
  #ingredientCache = new Map();

  /** Active recipe type filter (null = all). */
  #recipeTypeFilter = null;

  /** Active inventory property filters (show items matching ANY). */
  #inventoryPropertyFilters = new Set();

  /** Inventory sort mode: "name" or "property". */
  #inventorySort = "name";

  static DEFAULT_OPTIONS = {
    id: "alchemy-crafting",
    classes: ["alchemy", "crafting-station"],
    window: {
      title: "ALCHEMY.CraftingStation",
      icon: "fa-solid fa-flask-vial",
      resizable: true
    },
    position: { width: 900, height: 740 },
    actions: {
      craft: AlchemyCraftingApp.#onCraft,
      clearSlots: AlchemyCraftingApp.#onClearSlots,
      selectRecipe: AlchemyCraftingApp.#onSelectRecipe,
      removeSlot: AlchemyCraftingApp.#onRemoveSlot,
      addToInventory: AlchemyCraftingApp.#onAddToInventory,
      adjustQuantity: AlchemyCraftingApp.#onAdjustQuantity
    }
  };

  static PARTS = {
    recipes: {
      template: "modules/alchemy/templates/partials/recipe-list.hbs",
      scrollable: [".recipe-list"]
    },
    crafting: {
      template: "modules/alchemy/templates/partials/crafting-area.hbs"
    },
    inventory: {
      template: "modules/alchemy/templates/partials/inventory-panel.hbs",
      scrollable: [".inventory-list"]
    }
  };

  // --- Context preparation ---

  async _prepareContext(options) {
    return {
      isGM: game.user.isGM,
      actor: game.user.character
    };
  }

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);

    switch (partId) {
      case "recipes":
        context.recipes = await this.#prepareRecipesContext();
        context.recipeTypeTabs = this.#prepareRecipeTypeTabs();
        break;
      case "crafting":
        context.slots = await this.#prepareSlotsContext();
        context.matchingRecipes = this.#getMatchingRecipes();
        context.selectedRecipeUuid = this.#selectedRecipeUuid;
        context.canCraft = !!this.#selectedRecipeUuid && this.#slots.some(s => s !== null);
        context.outputItem = this.#outputItemData ? {
          name: this.#outputItemData.name,
          img: this.#outputItemData.img,
          hasOutput: true
        } : null;
        if (this.#selectedRecipeUuid) {
          const recipe = await fromUuid(this.#selectedRecipeUuid);
          if (recipe?.system?.description) {
            context.selectedRecipeDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
              recipe.system.description, { relativeTo: recipe, async: true }
            );
          }
        }
        break;
      case "inventory":
        context.inventory = await this.#prepareInventoryContext();
        context.propertyFilters = this.#preparePropertyFilters(context.inventory);
        context.inventorySort = this.#inventorySort;
        context.sortIcon = this.#inventorySort === "name" ? "fa-arrow-down-a-z" : "fa-tags";
        break;
    }

    return context;
  }

  async #prepareRecipesContext() {
    const recipes = [];
    for (const item of game.items) {
      if (item.type !== "alchemy.alchemyRecipe") continue;
      if (!item.visible) continue;

      // Apply type filter
      if (this.#recipeTypeFilter) {
        const known = item.testUserPermission(game.user, "OBSERVER");
        if (!known || item.system.recipeType !== this.#recipeTypeFilter) continue;
      }

      const known = item.testUserPermission(game.user, "OBSERVER");
      const entry = {
        uuid: item.uuid,
        name: item.name,
        img: item.img,
        known
      };

      if (known) {
        entry.recipeType = game.i18n.localize(RECIPE_TYPES[item.system.recipeType] ?? "");
        entry.dc = item.system.dc;
        entry.requiredProperties = [...item.system.requiredProperties].map(p =>
          game.i18n.localize(ALCHEMY_PROPERTIES[p] ?? p)
        );
        entry.description = await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, {
          relativeTo: item, async: true
        });
        entry.toolName = this.#getToolName(item.system.recipeType);
      }

      recipes.push(entry);
    }
    // Known first, then unknown
    recipes.sort((a, b) => (b.known ? 1 : 0) - (a.known ? 1 : 0) || a.name.localeCompare(b.name));
    return recipes;
  }

  #prepareRecipeTypeTabs() {
    const tabs = [{ key: null, label: game.i18n.localize("ALCHEMY.FilterAll"), active: this.#recipeTypeFilter === null }];
    for (const [key, labelKey] of Object.entries(RECIPE_TYPES)) {
      tabs.push({ key, label: game.i18n.localize(labelKey), active: this.#recipeTypeFilter === key });
    }
    return tabs;
  }

  async #prepareSlotsContext() {
    const slots = [];
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slotData = this.#slots[i];
      if (slotData) {
        slots.push({
          index: i,
          filled: true,
          name: slotData.name,
          properties: slotData.properties.map(p => game.i18n.localize(ALCHEMY_PROPERTIES[p] ?? p)),
          ingredientUuid: slotData.ingredientUuid
        });
      } else {
        slots.push({ index: i, filled: false });
      }
    }
    return slots;
  }

  #getMatchingRecipes() {
    const filledSlots = this.#slots.filter(s => s !== null);
    if (filledSlots.length === 0) return [];

    const collectedProperties = new Set();
    for (const slot of filledSlots) {
      for (const p of slot.properties) {
        collectedProperties.add(p);
      }
    }

    return CraftingEngine.findMatchingRecipes(collectedProperties).map(recipe => ({
      uuid: recipe.uuid,
      name: recipe.name,
      img: recipe.img,
      dc: recipe.system.dc,
      recipeType: game.i18n.localize(RECIPE_TYPES[recipe.system.recipeType] ?? ""),
      selected: recipe.uuid === this.#selectedRecipeUuid
    }));
  }

  async #prepareInventoryContext() {
    const inventory = InventoryManager.getInventory();
    const entries = [];

    // Count how many of each ingredient are currently in slots
    const slottedCounts = new Map();
    for (const slot of this.#slots) {
      if (!slot) continue;
      slottedCounts.set(slot.ingredientUuid, (slottedCounts.get(slot.ingredientUuid) || 0) + 1);
    }

    for (const entry of inventory) {
      let item = this.#ingredientCache.get(entry.ingredientUuid);
      if (!item) {
        try {
          item = await fromUuid(entry.ingredientUuid);
          if (item) this.#ingredientCache.set(entry.ingredientUuid, item);
        } catch {
          continue;
        }
      }
      if (!item) continue;

      const rawProps = [...(item.system.properties ?? [])];
      const slotted = slottedCounts.get(entry.ingredientUuid) || 0;
      const row = {
        ingredientUuid: entry.ingredientUuid,
        name: item.name,
        img: item.img,
        properties: rawProps.map(p => game.i18n.localize(ALCHEMY_PROPERTIES[p] ?? p)),
        rawProperties: rawProps,
        quantity: entry.quantity,
        available: entry.quantity - slotted,
        isGM: game.user.isGM
      };

      // Apply property filter: show if ANY active filter matches
      if (this.#inventoryPropertyFilters.size > 0) {
        const match = rawProps.some(p => this.#inventoryPropertyFilters.has(p));
        if (!match) {
          row.hidden = true;
        }
      }

      entries.push(row);
    }

    // Sort entries
    if (this.#inventorySort === "property") {
      entries.sort((a, b) => {
        const maxLen = Math.max(a.rawProperties.length, b.rawProperties.length);
        for (let i = 0; i < maxLen; i++) {
          const pA = a.rawProperties[i] ?? "";
          const pB = b.rawProperties[i] ?? "";
          const cmp = pA.localeCompare(pB);
          if (cmp !== 0) return cmp;
        }
        return a.name.localeCompare(b.name);
      });
    } else {
      entries.sort((a, b) => a.name.localeCompare(b.name));
    }

    return entries;
  }

  #preparePropertyFilters(inventory) {
    // Collect all properties present in the full (unfiltered) inventory
    const present = new Set();
    for (const row of inventory) {
      for (const p of row.rawProperties) present.add(p);
    }
    const filters = [];
    for (const [key, labelKey] of Object.entries(ALCHEMY_PROPERTIES)) {
      if (!present.has(key)) continue;
      filters.push({
        key,
        label: game.i18n.localize(labelKey),
        active: this.#inventoryPropertyFilters.has(key)
      });
    }
    return filters;
  }

  #getToolName(recipeType) {
    const toolKey = RECIPE_TOOL_MAP[recipeType];
    if (!toolKey) return "";
    const toolConfig = CONFIG.DND5E?.tools?.[toolKey];
    return toolConfig ? (toolConfig.label ?? toolKey) : toolKey;
  }

  // --- Render lifecycle ---

  _onRender(context, options) {
    super._onRender(context, options);

    // Set up ResizeObserver for scroll constraints (once)
    if (!this._resizeObserver) {
      this._resizeObserver = new ResizeObserver(() => this.#updateListHeights());
      const wc = this.element.querySelector(".window-content");
      if (wc) this._resizeObserver.observe(wc);
    }
    // Recalculate after every render
    this.#updateListHeights();

    // Use event delegation on the root element (persists across PART re-renders).
    // Only bind once since this.element is stable.
    if (this._eventsDelegated) return;
    this._eventsDelegated = true;

    // Drag start (inventory rows + output item)
    this.element.addEventListener("dragstart", (e) => {
      const row = e.target.closest(".inventory-row[draggable]");
      if (row) {
        e.dataTransfer.setData("text/plain", JSON.stringify({
          type: "AlchemyIngredient",
          uuid: row.dataset.ingredientUuid
        }));
        return;
      }
      const output = e.target.closest(".output-item[draggable]");
      if (output && this.#outputItemUuid) {
        e.dataTransfer.setData("text/plain", JSON.stringify({
          type: "Item",
          uuid: this.#outputItemUuid
        }));
      }
    });

    // Drag over / leave for slot visual feedback
    this.element.addEventListener("dragover", (e) => {
      const slot = e.target.closest(".ingredient-slot");
      if (slot) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        slot.classList.add("dragover");
      }
    });

    this.element.addEventListener("dragleave", (e) => {
      const slot = e.target.closest(".ingredient-slot");
      if (slot) slot.classList.remove("dragover");
    });

    // Drop on ingredient slots
    this.element.addEventListener("drop", (e) => {
      const slot = e.target.closest(".ingredient-slot");
      if (slot) {
        slot.classList.remove("dragover");
        this.#handleSlotDrop(e, slot);
      }
    });

    // Click on known recipe entries to auto-fill slots
    this.element.addEventListener("click", (e) => {
      // Recipe type tab click
      const tab = e.target.closest(".recipe-type-tab");
      if (tab) {
        e.preventDefault();
        const key = tab.dataset.typeKey || null;
        this.#recipeTypeFilter = key;
        this.render({ parts: ["recipes"] });
        return;
      }

      // Inventory property filter click
      const filter = e.target.closest(".inventory-filter-tag");
      if (filter) {
        e.preventDefault();
        const key = filter.dataset.propertyKey;
        if (this.#inventoryPropertyFilters.has(key)) {
          this.#inventoryPropertyFilters.delete(key);
        } else {
          this.#inventoryPropertyFilters.add(key);
        }
        this.render({ parts: ["inventory"] });
        return;
      }

      // Inventory sort toggle
      const sortBtn = e.target.closest(".inventory-sort-btn");
      if (sortBtn) {
        e.preventDefault();
        this.#inventorySort = this.#inventorySort === "name" ? "property" : "name";
        this.render({ parts: ["inventory"] });
        return;
      }

      const entry = e.target.closest(".recipe-entry.known");
      if (entry) {
        e.preventDefault();
        this.#handleRecipeClick(entry);
      }
    });
  }

  /**
   * Measure actual DOM positions and constrain scroll lists so they
   * fill exactly the remaining space in their column.
   */
  #updateListHeights() {
    requestAnimationFrame(() => {
      const wc = this.element?.querySelector(".window-content");
      if (!wc) return;

      const wcStyle = getComputedStyle(wc);
      const wcBottom = wc.getBoundingClientRect().bottom
        - parseFloat(wcStyle.paddingBottom || 0);

      const constrain = (listEl) => {
        if (!listEl) return;
        const top = listEl.getBoundingClientRect().top;
        const remaining = Math.floor(wcBottom - top);
        if (remaining > 50) {
          listEl.style.maxHeight = `${remaining}px`;
          listEl.style.overflowY = "auto";
        }
      };

      constrain(this.element.querySelector(".recipe-list"));
      constrain(this.element.querySelector(".inventory-list"));
    });
  }

  // --- Drag & Drop ---

  async #handleSlotDrop(event, slotElement) {
    event.preventDefault();

    let data;
    try {
      data = JSON.parse(event.dataTransfer.getData("text/plain"));
    } catch {
      return;
    }

    const slotIndex = Number(slotElement.dataset.slotIndex);
    if (Number.isNaN(slotIndex) || slotIndex < 0 || slotIndex >= MAX_SLOTS) return;

    // Determine the ingredient UUID — accept both internal drags and sidebar item drops
    let ingredientUuid;
    if (data.type === "AlchemyIngredient") {
      ingredientUuid = data.uuid;
    } else if (data.type === "Item") {
      ingredientUuid = data.uuid;
    } else {
      return;
    }

    if (!ingredientUuid) return;

    // Resolve the ingredient
    const item = await fromUuid(ingredientUuid);
    if (!item || item.type !== "alchemy.alchemyIngredient") {
      ui.notifications.warn(game.i18n.localize("ALCHEMY.Error.InvalidIngredient"));
      return;
    }

    // Check if slot is already occupied
    if (this.#slots[slotIndex] !== null) {
      ui.notifications.warn(game.i18n.localize("ALCHEMY.Error.SlotsFull"));
      return;
    }

    // Check available quantity (total - already slotted)
    const totalQty = InventoryManager.getQuantity(ingredientUuid);
    const slottedCount = this.#slots.filter(s => s?.ingredientUuid === ingredientUuid).length;
    if (slottedCount >= totalQty) {
      ui.notifications.warn(game.i18n.localize("ALCHEMY.Error.InsufficientIngredients"));
      return;
    }

    // Place the ingredient
    this.#slots[slotIndex] = {
      ingredientUuid,
      name: item.name,
      properties: [...(item.system.properties ?? [])]
    };

    // Clear the selected recipe since slots changed
    this.#selectedRecipeUuid = null;

    this.render({ parts: ["crafting", "inventory"] });
  }

  // --- Actions ---

  static async #onCraft(event, target) {
    const actor = game.user.character;
    if (!actor) {
      ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoActor"));
      return;
    }

    if (!this.#selectedRecipeUuid) {
      ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoRecipe"));
      return;
    }

    // Build the list of ingredients to consume (aggregate by UUID)
    const consumption = new Map();
    for (const slot of this.#slots) {
      if (!slot) continue;
      consumption.set(slot.ingredientUuid, (consumption.get(slot.ingredientUuid) || 0) + 1);
    }
    const slottedIngredients = [...consumption.entries()].map(([ingredientUuid, quantity]) => ({
      ingredientUuid, quantity
    }));

    if (slottedIngredients.length === 0) {
      ui.notifications.warn(game.i18n.localize("ALCHEMY.Error.InsufficientIngredients"));
      return;
    }

    // Execute crafting
    const result = await CraftingEngine.executeCraft(
      this.#selectedRecipeUuid,
      slottedIngredients,
      actor
    );

    // If GM, we get the result directly. If player, result comes via socket.
    if (result) {
      if (result.success) {
        this.setCraftResult(result.outputItemData, result.outputItemUuid);
      } else {
        this.clearCraftResult();
        if (result.error) ui.notifications.error(result.error);
      }
    }

    // Clear slots after crafting
    this.#slots.fill(null);
    this.#selectedRecipeUuid = null;
    this.render({ parts: ["crafting", "inventory"] });
  }

  static #onClearSlots(event, target) {
    this.#slots.fill(null);
    this.#selectedRecipeUuid = null;
    this.#outputItemData = null;
    this.#outputItemUuid = null;
    this.render({ parts: ["crafting", "inventory"] });
  }

  static #onSelectRecipe(event, target) {
    const uuid = target.dataset.recipeUuid;
    this.#selectedRecipeUuid = uuid || null;
    this.render({ parts: ["crafting"] });
  }

  /**
   * Auto-fill ingredient slots when clicking a known recipe in the recipe list.
   * Selects the fewest ingredients that cover all required properties,
   * preferring ingredients with higher inventory quantity as tiebreaker.
   */
  async #handleRecipeClick(entry) {
    const uuid = entry.dataset.uuid;
    if (!uuid) return;

    const recipe = await fromUuid(uuid);
    if (!recipe || recipe.type !== "alchemy.alchemyRecipe") return;
    if (!recipe.testUserPermission(game.user, "OBSERVER")) return;

    const requiredProperties = new Set(recipe.system.requiredProperties);
    if (requiredProperties.size === 0) return;

    // Build candidate list from inventory
    const inventory = InventoryManager.getInventory();
    const candidates = [];

    for (const inv of inventory) {
      if (inv.quantity < 1) continue;
      let item = this.#ingredientCache.get(inv.ingredientUuid);
      if (!item) {
        try {
          item = await fromUuid(inv.ingredientUuid);
          if (item) this.#ingredientCache.set(inv.ingredientUuid, item);
        } catch { continue; }
      }
      if (!item) continue;

      const props = new Set(item.system.properties ?? []);
      // Only consider ingredients that contribute at least one required property
      const relevant = new Set([...props].filter(p => requiredProperties.has(p)));
      if (relevant.size === 0) continue;

      candidates.push({
        ingredientUuid: inv.ingredientUuid,
        name: item.name,
        properties: [...(item.system.properties ?? [])],
        relevant,
        quantity: inv.quantity
      });
    }

    const selection = this.#findOptimalIngredients(requiredProperties, candidates);
    if (!selection) {
      ui.notifications.warn(game.i18n.localize("ALCHEMY.Error.NoIngredientMatch"));
      return;
    }

    // Fill slots
    this.#slots.fill(null);
    for (let i = 0; i < selection.length; i++) {
      this.#slots[i] = {
        ingredientUuid: selection[i].ingredientUuid,
        name: selection[i].name,
        properties: selection[i].properties
      };
    }

    this.#selectedRecipeUuid = uuid;
    this.#outputItemData = null;
    this.#outputItemUuid = null;
    this.render({ parts: ["crafting", "inventory"] });
  }

  /**
   * Find the minimum set of ingredients (up to MAX_SLOTS) whose properties
   * cover all requiredProperties. Among equal-size solutions, prefer the one
   * whose ingredients have the highest total inventory quantity.
   */
  #findOptimalIngredients(requiredProperties, candidates) {
    const n = candidates.length;
    let bestSelection = null;
    let bestScore = -1;
    let bestSize = MAX_SLOTS + 1;

    const tryCombo = (indices) => {
      const size = indices.length;
      if (bestSelection && size > bestSize) return;

      // Check quantity constraints (same ingredient used multiple times)
      const usageCounts = new Map();
      for (const idx of indices) {
        const count = (usageCounts.get(idx) || 0) + 1;
        usageCounts.set(idx, count);
        if (count > candidates[idx].quantity) return;
      }

      // Check property coverage
      const covered = new Set();
      for (const idx of indices) {
        for (const p of candidates[idx].relevant) covered.add(p);
      }
      for (const p of requiredProperties) {
        if (!covered.has(p)) return;
      }

      // Score: prefer highest total quantity (more abundant ingredients)
      const score = indices.reduce((sum, idx) => sum + candidates[idx].quantity, 0);
      if (size < bestSize || (size === bestSize && score > bestScore)) {
        bestSize = size;
        bestScore = score;
        bestSelection = indices.map(idx => candidates[idx]);
      }
    };

    // Size 1
    for (let i = 0; i < n; i++) tryCombo([i]);
    if (bestSelection) return bestSelection;

    // Size 2
    for (let i = 0; i < n; i++)
      for (let j = i; j < n; j++) tryCombo([i, j]);
    if (bestSelection) return bestSelection;

    // Size 3
    for (let i = 0; i < n; i++)
      for (let j = i; j < n; j++)
        for (let k = j; k < n; k++) tryCombo([i, j, k]);

    return bestSelection;
  }

  static #onRemoveSlot(event, target) {
    const index = Number(target.dataset.slotIndex);
    if (Number.isNaN(index) || index < 0 || index >= MAX_SLOTS) return;
    this.#slots[index] = null;
    this.#selectedRecipeUuid = null;
    this.render({ parts: ["crafting", "inventory"] });
  }

  static async #onAddToInventory(event, target) {
    // Show all available alchemyIngredient items in a dialog with search
    const ingredients = game.items.filter(i => i.type === "alchemy.alchemyIngredient");
    if (ingredients.length === 0) {
      ui.notifications.warn("No alchemy ingredients defined. Create ingredient items first.");
      return;
    }

    // Build and show a manual dialog since DialogV2's render callback is unreliable
    const result = await new Promise(resolve => {
      const dialog = document.createElement("dialog");
      dialog.classList.add("alchemy-add-dialog");
      dialog.innerHTML = `
        <div class="alchemy-add-dialog-inner">
          <h3>${game.i18n.localize("ALCHEMY.AddIngredient")}</h3>
          <input class="alchemy-add-search" type="text" placeholder="${game.i18n.localize("ALCHEMY.SearchPlaceholder")}" style="width:100%;padding:4px 8px;box-sizing:border-box;margin-bottom:6px;" />
          <div class="alchemy-add-list" style="max-height:250px;overflow-y:scroll;border:1px solid #666;border-radius:4px;">
            ${ingredients.map(i =>
              `<div class="alchemy-add-row" data-uuid="${i.uuid}" style="display:flex;flex-direction:row;align-items:center;gap:6px;padding:4px 8px;cursor:pointer;font-size:12px;"><img src="${i.img}" width="24" height="24" style="border:none;flex-shrink:0;" /><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${i.name}</span></div>`
            ).join("")}
          </div>
          <div style="display:flex;flex-direction:row;align-items:center;gap:8px;margin-top:8px;">
            <label style="font-size:12px;font-weight:bold;flex-shrink:0;">${game.i18n.localize("ALCHEMY.Quantity")}</label>
            <input class="alchemy-add-qty" type="number" value="1" min="1" step="1" style="width:60px;" />
            <button type="button" class="alchemy-add-confirm" style="display:inline-block;width:auto;flex:0 0 auto;padding:4px 10px;cursor:pointer;font-size:12px;margin-left:auto;">${game.i18n.localize("ALCHEMY.AddIngredient")}</button>
            <button type="button" class="alchemy-add-cancel" style="display:inline-block;width:auto;flex:0 0 auto;padding:4px 10px;cursor:pointer;font-size:12px;">${game.i18n.localize("ALCHEMY.Close")}</button>
          </div>
        </div>`;
      document.body.appendChild(dialog);
      dialog.showModal();

      const searchInput = dialog.querySelector(".alchemy-add-search");
      const rows = dialog.querySelectorAll(".alchemy-add-row");
      const qtyInput = dialog.querySelector(".alchemy-add-qty");
      let selectedUuid = ingredients[0]?.uuid ?? null;

      // Select first row
      if (rows.length > 0) rows[0].classList.add("selected");

      // Search filtering
      searchInput.addEventListener("input", () => {
        const term = searchInput.value.toLowerCase();
        for (const row of rows) {
          const name = row.querySelector("span")?.textContent?.toLowerCase() ?? "";
          row.style.display = name.includes(term) ? "" : "none";
        }
      });

      // Prevent Enter from closing
      searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") e.preventDefault();
      });

      // Row selection
      for (const row of rows) {
        row.addEventListener("click", () => {
          for (const r of rows) r.classList.remove("selected");
          row.classList.add("selected");
          selectedUuid = row.dataset.uuid;
        });
      }

      // Confirm — add ingredient but keep dialog open
      dialog.querySelector(".alchemy-add-confirm").addEventListener("click", async () => {
        if (!selectedUuid) return;
        const qty = Math.floor(Number(qtyInput.value));
        if (!qty || qty < 1) return;
        await InventoryManager.addIngredient(selectedUuid, qty);
        qtyInput.value = "1";
      });

      // Close button
      dialog.querySelector(".alchemy-add-cancel").addEventListener("click", () => {
        dialog.close();
        dialog.remove();
        resolve(null);
      });

      // Handle Escape / backdrop click
      dialog.addEventListener("cancel", () => {
        dialog.remove();
        resolve(null);
      });
    });
  }

  static async #onAdjustQuantity(event, target) {
    const uuid = target.dataset.ingredientUuid;
    const delta = Number(target.dataset.delta);
    if (!uuid || Number.isNaN(delta)) return;

    if (delta > 0) {
      await InventoryManager.addIngredient(uuid, delta);
    } else if (delta < 0) {
      await InventoryManager.removeIngredient(uuid, Math.abs(delta));
    }
  }

  // --- Public API for socket results ---

  setCraftResult(itemData, itemUuid) {
    this.#outputItemData = itemData;
    this.#outputItemUuid = itemUuid;
    this.render({ parts: ["crafting"] });
  }

  clearCraftResult() {
    this.#outputItemData = null;
    this.#outputItemUuid = null;
    this.render({ parts: ["crafting"] });
  }
}
