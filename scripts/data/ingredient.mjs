import { ALCHEMY_PROPERTIES } from "../config.mjs";

const { HTMLField, SetField, StringField } = foundry.data.fields;

/**
 * Data model for alchemyIngredient items.
 */
export class AlchemyIngredientData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      description: new HTMLField(),
      properties: new SetField(
        new StringField({
          required: true,
          choices: ALCHEMY_PROPERTIES
        })
      )
    };
  }
}
