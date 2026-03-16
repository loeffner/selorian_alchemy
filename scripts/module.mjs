import { MODULE_ID } from "./config.mjs";
import { AlchemyIngredientData } from "./data/ingredient.mjs";
import { AlchemyRecipeData } from "./data/recipe.mjs";
import { AlchemyIngredientSheet } from "./sheets/ingredient-sheet.mjs";
import { AlchemyRecipeSheet } from "./sheets/recipe-sheet.mjs";
import { AlchemyCraftingApp } from "./apps/crafting-app.mjs";
import { registerSocketHandler } from "./socket.mjs";

/* ----------------------------------------
   Init Hook — register DataModels, sheets, settings
   ---------------------------------------- */
Hooks.once("init", () => {

  // Register custom data models for the two item sub-types
  Object.assign(CONFIG.Item.dataModels, {
    "alchemy.alchemyIngredient": AlchemyIngredientData,
    "alchemy.alchemyRecipe": AlchemyRecipeData
  });

  // Register custom item sheets
  DocumentSheetConfig.registerSheet(Item, MODULE_ID, AlchemyIngredientSheet, {
    types: ["alchemy.alchemyIngredient"],
    makeDefault: true,
    label: "ALCHEMY.Sheet.Ingredient"
  });

  DocumentSheetConfig.registerSheet(Item, MODULE_ID, AlchemyRecipeSheet, {
    types: ["alchemy.alchemyRecipe"],
    makeDefault: true,
    label: "ALCHEMY.Sheet.Recipe"
  });

  // Register the shared inventory world setting
  game.settings.register(MODULE_ID, "sharedInventory", {
    name: "Shared Alchemy Inventory",
    hint: "Stores the shared ingredient inventory for all players.",
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange: () => {
      // Re-render the inventory panel of any open crafting app
      const app = foundry.applications.instances.get("alchemy-crafting");
      if (app) app.render({ parts: ["inventory"] });
    }
  });
});

/* ----------------------------------------
   Ready Hook — register sockets, scene button
   ---------------------------------------- */
Hooks.once("ready", () => {
  registerSocketHandler();
});

/* ----------------------------------------
   Scene Controls — add crafting station button
   ---------------------------------------- */
Hooks.on("getSceneControlButtons", (controls) => {
  const tokenControls = controls.tokens;
  if (!tokenControls) return;

  tokenControls.tools.alchemyCrafting = {
    name: "alchemyCrafting",
    title: "ALCHEMY.OpenCraftingStation",
    icon: "fa-solid fa-flask-vial",
    button: true,
    visible: true,
    onChange: () => {
      const existing = foundry.applications.instances.get("alchemy-crafting");
      if (existing) existing.close();
      else new AlchemyCraftingApp().render({ force: true });
    }
  };
});
