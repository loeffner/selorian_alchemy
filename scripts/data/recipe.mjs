import { ALCHEMY_PROPERTIES, RECIPE_TYPES } from "../config.mjs";

const { HTMLField, NumberField, SetField, StringField } = foundry.data.fields;

/**
 * Data model for alchemyRecipe items.
 */
export class AlchemyRecipeData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      recipeType: new StringField({
        required: true,
        initial: "alchemy",
        choices: RECIPE_TYPES
      }),
      requiredProperties: new SetField(
        new StringField({
          required: true,
          choices: ALCHEMY_PROPERTIES
        })
      ),
      dc: new NumberField({
        required: true,
        integer: true,
        min: 1,
        initial: 15
      }),
      description: new HTMLField(),
      outputItemUuid: new StringField()
    };
  }
}
