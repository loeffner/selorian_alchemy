import { SOCKET_NAME } from "./config.mjs";
import { InventoryManager } from "./inventory.mjs";
import { CraftingEngine } from "./crafting.mjs";

/**
 * Register and handle socket messages for the alchemy module.
 * All mutations are processed by the GM client only.
 */
export function registerSocketHandler() {
  game.socket.on(SOCKET_NAME, async (data) => {
    // GM processes mutation requests
    if (game.user.isGM) {
      await _handleGMMessage(data);
    }
    // All clients handle broadcast results
    _handleBroadcast(data);
  });
}

/** GM-only: process inventory and crafting mutations. */
async function _handleGMMessage(data) {
  switch (data.action) {
    case "addIngredient": {
      await InventoryManager._processAdd(data.ingredientUuid, data.quantity);
      break;
    }

    case "removeIngredient": {
      const success = await InventoryManager._processRemove(data.ingredientUuid, data.quantity);
      if (!success) {
        game.socket.emit(SOCKET_NAME, {
          action: "error",
          targetUserId: data.requesterId,
          message: game.i18n.localize("ALCHEMY.Error.InsufficientIngredients")
        });
      }
      break;
    }

    case "removeMultiple": {
      const success = await InventoryManager._processRemoveMultiple(data.items);
      if (!success) {
        game.socket.emit(SOCKET_NAME, {
          action: "error",
          targetUserId: data.requesterId,
          message: game.i18n.localize("ALCHEMY.Error.InsufficientIngredients")
        });
      }
      break;
    }

    case "craftRequest": {
      try {
        const result = await CraftingEngine.executeCraftAsGM(
          data.recipeUuid,
          data.slottedIngredients,
          data.actorUuid,
          data.requesterId,
          data.rollTotal
        );
        // Broadcast result to all clients so the requester can update UI
        game.socket.emit(SOCKET_NAME, {
          action: "craftResult",
          targetUserId: data.requesterId,
          ...result
        });
      } catch (err) {
        console.error("Alchemy | craftRequest failed on GM side:", err);
        game.socket.emit(SOCKET_NAME, {
          action: "craftResult",
          targetUserId: data.requesterId,
          success: false,
          error: err.message
        });
      }
      break;
    }
  }
}

/** All clients: handle broadcast messages directed at this user. */
function _handleBroadcast(data) {
  if (data.action === "error" && data.targetUserId === game.user.id) {
    ui.notifications.error(data.message);
  }

  if (data.action === "craftResult" && data.targetUserId === game.user.id) {
    CraftingEngine.handleCraftResult(data);
  }
}
