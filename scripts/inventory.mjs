import { MODULE_ID, SOCKET_NAME } from "./config.mjs";

/**
 * Manages the shared ingredient inventory stored as a world setting.
 * Players send mutations via sockets; the GM client processes them.
 */
export class InventoryManager {

  /** @returns {Array<{ingredientUuid: string, quantity: number}>} */
  static getInventory() {
    return foundry.utils.deepClone(game.settings.get(MODULE_ID, "sharedInventory"));
  }

  /**
   * Get the quantity of a specific ingredient.
   * @param {string} ingredientUuid
   * @returns {number}
   */
  static getQuantity(ingredientUuid) {
    const inv = game.settings.get(MODULE_ID, "sharedInventory");
    const entry = inv.find(e => e.ingredientUuid === ingredientUuid);
    return entry ? entry.quantity : 0;
  }

  /**
   * Request adding ingredients. Players go through socket, GM writes directly.
   * @param {string} ingredientUuid
   * @param {number} quantity
   */
  static async addIngredient(ingredientUuid, quantity) {
    if (quantity <= 0) return;
    const payload = { action: "addIngredient", ingredientUuid, quantity, requesterId: game.user.id };
    if (game.user.isGM) {
      await InventoryManager._processAdd(ingredientUuid, quantity);
    } else {
      if (!InventoryManager._gmConnected()) {
        ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoGM"));
        return;
      }
      game.socket.emit(SOCKET_NAME, payload);
    }
  }

  /**
   * Request removing ingredients. Players go through socket, GM writes directly.
   * @param {string} ingredientUuid
   * @param {number} quantity
   */
  static async removeIngredient(ingredientUuid, quantity) {
    if (quantity <= 0) return;
    const payload = { action: "removeIngredient", ingredientUuid, quantity, requesterId: game.user.id };
    if (game.user.isGM) {
      return InventoryManager._processRemove(ingredientUuid, quantity);
    } else {
      if (!InventoryManager._gmConnected()) {
        ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoGM"));
        return false;
      }
      game.socket.emit(SOCKET_NAME, payload);
      return true; // Optimistic — GM will validate
    }
  }

  /**
   * Remove multiple ingredients at once (for crafting).
   * @param {Array<{ingredientUuid: string, quantity: number}>} items
   * @returns {boolean} success
   */
  static async removeMultiple(items) {
    if (game.user.isGM) {
      return InventoryManager._processRemoveMultiple(items);
    } else {
      if (!InventoryManager._gmConnected()) {
        ui.notifications.error(game.i18n.localize("ALCHEMY.Error.NoGM"));
        return false;
      }
      game.socket.emit(SOCKET_NAME, {
        action: "removeMultiple",
        items,
        requesterId: game.user.id
      });
      return true;
    }
  }

  // --- Internal GM-side processors ---

  /** @internal */
  static async _processAdd(ingredientUuid, quantity) {
    const inv = game.settings.get(MODULE_ID, "sharedInventory");
    const entry = inv.find(e => e.ingredientUuid === ingredientUuid);
    if (entry) {
      entry.quantity += quantity;
    } else {
      inv.push({ ingredientUuid, quantity });
    }
    await game.settings.set(MODULE_ID, "sharedInventory", inv);
  }

  /** @internal @returns {boolean} */
  static async _processRemove(ingredientUuid, quantity) {
    const inv = game.settings.get(MODULE_ID, "sharedInventory");
    const entry = inv.find(e => e.ingredientUuid === ingredientUuid);
    if (!entry || entry.quantity < quantity) {
      return false;
    }
    entry.quantity -= quantity;
    if (entry.quantity <= 0) {
      const idx = inv.indexOf(entry);
      inv.splice(idx, 1);
    }
    await game.settings.set(MODULE_ID, "sharedInventory", inv);
    return true;
  }

  /** @internal @returns {boolean} */
  static async _processRemoveMultiple(items) {
    const inv = game.settings.get(MODULE_ID, "sharedInventory");

    // Validate all items first
    for (const { ingredientUuid, quantity } of items) {
      const entry = inv.find(e => e.ingredientUuid === ingredientUuid);
      if (!entry || entry.quantity < quantity) {
        return false;
      }
    }

    // Apply removals
    for (const { ingredientUuid, quantity } of items) {
      const entry = inv.find(e => e.ingredientUuid === ingredientUuid);
      entry.quantity -= quantity;
    }

    // Clean up zero-quantity entries
    const cleaned = inv.filter(e => e.quantity > 0);
    await game.settings.set(MODULE_ID, "sharedInventory", cleaned);
    return true;
  }

  /** Check if any GM user is currently connected. */
  static _gmConnected() {
    return game.users.some(u => u.isGM && u.active);
  }
}
