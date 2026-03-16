/**
 * Alchemy module constants and configuration.
 */

/** The set of allowed ingredient properties. */
export const ALCHEMY_PROPERTIES = Object.freeze({
  acid: "ALCHEMY.Property.Acid",
  air: "ALCHEMY.Property.Air",
  arcane: "ALCHEMY.Property.Arcane",
  cold: "ALCHEMY.Property.Cold",
  earth: "ALCHEMY.Property.Earth",
  fire: "ALCHEMY.Property.Fire",
  flora: "ALCHEMY.Property.Flora",
  lightning: "ALCHEMY.Property.Lightning",
  poison: "ALCHEMY.Property.Poison",
  psychic: "ALCHEMY.Property.Psychic",
  stealth: "ALCHEMY.Property.Stealth",
  strength: "ALCHEMY.Property.Strength",
  unholy: "ALCHEMY.Property.Unholy",
  vitality: "ALCHEMY.Property.Vitality",
  water: "ALCHEMY.Property.Water"
});

/** Recipe type choices. */
export const RECIPE_TYPES = Object.freeze({
  herbalism: "ALCHEMY.RecipeType.Herbalism",
  alchemy: "ALCHEMY.RecipeType.Alchemy",
  poison: "ALCHEMY.RecipeType.Poison"
});

/** Map recipe type → dnd5e tool key for rollToolCheck(). */
export const RECIPE_TOOL_MAP = Object.freeze({
  herbalism: "herb",
  alchemy: "alchemist",
  poison: "pois"
});

/** Maximum number of ingredient slots in the crafting area. */
export const MAX_SLOTS = 3;

/** Module ID constant. */
export const MODULE_ID = "alchemy";

/** Socket namespace. */
export const SOCKET_NAME = `module.${MODULE_ID}`;
