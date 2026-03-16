import { RECIPE_TOOL_MAP, SOCKET_NAME } from "./config.mjs";
import { InventoryManager } from "./inventory.mjs";

/**
 * Core crafting logic: recipe matching, roll execution, and result handling.
 */
export class CraftingEngine {

  /**
   * Find all recipes that match the given set of ingredient properties.
   * A recipe matches if every required property is present in the collected set.
   * Only returns recipes the user has OBSERVER+ permission on (known recipes).
   *
   * @param {Set<string>} collectedProperties - union of all properties from slotted ingredients
   * @returns {Item[]} matching recipe items
   */
  static findMatchingRecipes(collectedProperties) {
    return game.items.filter(item => {
      if (item.type !== "alchemy.alchemyRecipe") return false;
      if (!item.testUserPermission(game.user, "OBSERVER")) return false;
      const required = item.system.requiredProperties;
      if (required.size === 0) return false;
      for (const prop of required) {
        if (!collectedProperties.has(prop)) return false;
      }
      return true;
    });
  }

  /**
   * Execute a crafting attempt. Called by the user who initiates crafting.
   * If the user is a GM, executes locally. Otherwise, sends a socket request.
   *
   * @param {string} recipeUuid - UUID of the recipe item
   * @param {Array<{ingredientUuid: string, quantity: number}>} slottedIngredients - ingredients to consume
   * @param {Actor} actor - the actor performing the craft
   * @returns {Promise<object|null>} result if GM, null if sent via socket
   */
  static async executeCraft(recipeUuid, slottedIngredients, actor) {
    if (!actor) {
      ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoActor"));
      return null;
    }

    const recipe = await fromUuid(recipeUuid);
    if (!recipe) {
      ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoRecipe"));
      return null;
    }

    if (!recipe.testUserPermission(game.user, "OBSERVER")) {
      ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NotKnown"));
      return null;
    }

    // Roll the tool check locally so the player sees the roll dialog
    const toolKey = RECIPE_TOOL_MAP[recipe.system.recipeType];
    const rolls = await actor.rollToolCheck({ tool: toolKey });
    const roll = rolls?.[0];
    if (!roll) return null;
    const rollTotal = roll.total;

    if (game.user.isGM) {
      return CraftingEngine._performCraft(recipe, slottedIngredients, actor, rollTotal);
    } else {
      if (!InventoryManager._gmConnected()) {
        ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoGM"));
        return null;
      }
      game.socket.emit(SOCKET_NAME, {
        action: "craftRequest",
        recipeUuid,
        slottedIngredients,
        actorUuid: actor.uuid,
        requesterId: game.user.id,
        rollTotal
      });
      return null; // Result comes back via socket
    }
  }

  /**
   * GM-side handler for craft requests from players via socket.
   * @internal
   */
  static async executeCraftAsGM(recipeUuid, slottedIngredients, actorUuid, requesterId, rollTotal) {
    const recipe = await fromUuid(recipeUuid);
    const actor = await fromUuid(actorUuid);

    if (!recipe || !actor) {
      return { success: false, error: "Invalid recipe or actor." };
    }

    return CraftingEngine._performCraft(recipe, slottedIngredients, actor, rollTotal);
  }

  /**
   * Core crafting logic. Always runs on the GM client (or locally if user is GM).
   * @internal
   */
  static async _performCraft(recipe, slottedIngredients, actor, rollTotal) {
    // 1. Consume ingredients
    const removeSuccess = await InventoryManager._processRemoveMultiple(slottedIngredients);
    if (!removeSuccess) {
      return {
        success: false,
        error: game.i18n.localize("ALCHEMY.Error.InsufficientIngredients")
      };
    }

    const total = rollTotal;
    const dc = recipe.system.dc;

    // 4. Evaluate outcome
    if (total >= dc) {
      // Success — resolve output item
      let outputItemData = null;
      if (recipe.system.outputItemUuid) {
        const outputItem = await fromUuid(recipe.system.outputItemUuid);
        if (outputItem) {
          outputItemData = outputItem.toObject();
          // Strip the _id so it can be created fresh on an actor
          delete outputItemData._id;
        }
      }

      // Chat message for success
      const content = game.i18n.format("ALCHEMY.ChatSuccess", {
        actorName: actor.name,
        itemName: outputItemData?.name ?? recipe.name,
        total,
        dc
      });
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content
      });

      return {
        success: true,
        outputItemData,
        outputItemUuid: recipe.system.outputItemUuid,
        recipeName: recipe.name
      };
    } else {
      // Failure
      const content = game.i18n.format("ALCHEMY.ChatFailure", {
        actorName: actor.name,
        recipeName: recipe.name,
        total,
        dc
      });
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content
      });

      return { success: false, recipeName: recipe.name };
    }
  }

  /**
   * Handle a craft result received via socket (player-side).
   * Updates the crafting app UI.
   * @param {object} result
   */
  static handleCraftResult(result) {
    const app = foundry.applications.instances.get("alchemy-crafting");
    if (!app) return;

    if (result.success) {
      app.setCraftResult(result.outputItemData, result.outputItemUuid);
      ui.notifications.info(`Successfully crafted ${result.recipeName ?? "item"}!`);
    } else {
      app.clearCraftResult();
      if (result.error) {
        ui.notifications.error(result.error);
      } else {
        ui.notifications.warn(`Failed to craft ${result.recipeName ?? "item"}.`);
      }
    }
  }
}
