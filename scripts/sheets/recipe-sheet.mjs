import { ALCHEMY_PROPERTIES, RECIPE_TYPES } from "../config.mjs";

const { HandlebarsApplicationMixin, DocumentSheetV2 } = foundry.applications.api;

/**
 * Item sheet for alchemyRecipe items.
 * Provides a GUI for creating/editing recipes with a drop target for the output item.
 */
export class AlchemyRecipeSheet extends HandlebarsApplicationMixin(DocumentSheetV2) {

  static DEFAULT_OPTIONS = {
    classes: ["alchemy", "recipe-sheet"],
    position: { width: 520, height: 560 },
    actions: {
      toggleProperty: AlchemyRecipeSheet.#onToggleProperty,
      clearOutput: AlchemyRecipeSheet.#onClearOutput
    }
  };

  static PARTS = {
    body: {
      template: "modules/alchemy/templates/recipe-sheet.hbs",
      scrollable: [".sheet-body"]
    }
  };

  get title() {
    return this.document.name;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const sys = this.document.system;

    context.name = this.document.name;
    context.img = this.document.img;
    context.description = sys.description;
    context.enrichedDescription = await TextEditor.enrichHTML(sys.description, {
      relativeTo: this.document, async: true
    });
    context.dc = sys.dc;
    context.outputItemUuid = sys.outputItemUuid;

    // Recipe type dropdown
    context.recipeTypes = Object.entries(RECIPE_TYPES).map(([key, label]) => ({
      key,
      label: game.i18n.localize(label),
      selected: sys.recipeType === key
    }));

    // Required properties toggles
    const currentProps = sys.requiredProperties;
    context.properties = Object.entries(ALCHEMY_PROPERTIES).map(([key, label]) => ({
      key,
      label: game.i18n.localize(label),
      checked: currentProps.has(key)
    }));

    // Resolve output item for preview
    context.outputItem = null;
    if (sys.outputItemUuid) {
      try {
        const item = await fromUuid(sys.outputItemUuid);
        if (item) {
          context.outputItem = { name: item.name, img: item.img, uuid: sys.outputItemUuid };
        }
      } catch (e) {
        // UUID no longer valid
      }
    }

    return context;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    // Set up drop handling for output item with native events
    const dropTarget = this.element.querySelector(".output-drop-target");
    if (dropTarget) {
      dropTarget.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "link";
      });
      dropTarget.addEventListener("drop", (e) => this.#onOutputDrop(e));
    }
  }

  async #onOutputDrop(event) {
    event.preventDefault();
    if (!this.isEditable) return;

    let data;
    try {
      data = JSON.parse(event.dataTransfer.getData("text/plain"));
    } catch {
      return;
    }
    if (data.type !== "Item" || !data.uuid) return;

    const formData = this.#collectFormData();
    formData["system.outputItemUuid"] = data.uuid;
    await this.document.update(formData);
  }

  static #onToggleProperty(event, target) {
    const key = target.dataset.property;
    const current = new Set(this.document.system.requiredProperties);

    if (current.has(key)) {
      current.delete(key);
    } else if (current.size < 3) {
      current.add(key);
    } else {
      ui.notifications.warn("Recipes can require at most 3 properties.");
      return;
    }
    const formData = this.#collectFormData();
    formData["system.requiredProperties"] = [...current];
    this.document.update(formData);
  }

  static #onClearOutput(event, target) {
    const formData = this.#collectFormData();
    formData["system.outputItemUuid"] = "";
    this.document.update(formData);
  }

  /** Read current form field values so they aren't lost on re-render. */
  #collectFormData() {
    const data = {};
    const form = this.element.querySelector("form");
    if (!form) return data;
    const nameInput = form.querySelector('[name="name"]');
    if (nameInput) data.name = nameInput.value;
    const typeSelect = form.querySelector('[name="system.recipeType"]');
    if (typeSelect) data["system.recipeType"] = typeSelect.value;
    const dcInput = form.querySelector('[name="system.dc"]');
    if (dcInput) data["system.dc"] = Number(dcInput.value);
    const descInput = form.querySelector('[name="system.description"]');
    if (descInput) data["system.description"] = descInput.value;
    return data;
  }

  async close(options) {
    if (this.element && this.isEditable) {
      const formData = this.#collectFormData();
      if (Object.keys(formData).length > 0) {
        await this.document.update(formData);
      }
    }
    return super.close(options);
  }
}
