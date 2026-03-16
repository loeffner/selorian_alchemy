import { ALCHEMY_PROPERTIES } from "../config.mjs";

const { HandlebarsApplicationMixin, DocumentSheetV2 } = foundry.applications.api;

/**
 * Item sheet for alchemyIngredient items.
 */
export class AlchemyIngredientSheet extends HandlebarsApplicationMixin(DocumentSheetV2) {

  static DEFAULT_OPTIONS = {
    classes: ["alchemy", "ingredient-sheet"],
    position: { width: 480, height: 400 },
    actions: {
      toggleProperty: AlchemyIngredientSheet.#onToggleProperty
    }
  };

  static PARTS = {
    body: {
      template: "modules/alchemy/templates/ingredient-sheet.hbs",
      scrollable: [".sheet-body"]
    }
  };

  get title() {
    return this.document.name;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const currentProps = this.document.system.properties;

    context.name = this.document.name;
    context.img = this.document.img;
    context.description = this.document.system.description;
    context.enrichedDescription = await TextEditor.enrichHTML(this.document.system.description, {
      relativeTo: this.document, async: true
    });

    context.properties = Object.entries(ALCHEMY_PROPERTIES).map(([key, label]) => ({
      key,
      label: game.i18n.localize(label),
      checked: currentProps.has(key)
    }));

    return context;
  }

  static #onToggleProperty(event, target) {
    const key = target.dataset.property;
    const current = new Set(this.document.system.properties);

    if (current.has(key)) {
      current.delete(key);
    } else if (current.size < 3) {
      current.add(key);
    } else {
      ui.notifications.warn("Ingredients can have at most 3 properties.");
      return;
    }
    // Collect pending form data so it's not lost on re-render
    const data = {};
    const form = this.element.querySelector("form");
    if (form) {
      const nameInput = form.querySelector('[name="name"]');
      if (nameInput) data.name = nameInput.value;
      const descInput = form.querySelector('[name="system.description"]');
      if (descInput) data["system.description"] = descInput.value;
    }
    data["system.properties"] = [...current];
    this.document.update(data);
  }

  async close(options) {
    if (this.element && this.isEditable) {
      const form = this.element.querySelector("form");
      if (form) {
        const data = {};
        const nameInput = form.querySelector('[name="name"]');
        if (nameInput) data.name = nameInput.value;
        const descInput = form.querySelector('[name="system.description"]');
        if (descInput) data["system.description"] = descInput.value;
        if (Object.keys(data).length > 0) await this.document.update(data);
      }
    }
    return super.close(options);
  }
}
