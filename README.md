### This project is purely vibe-coded. Please use at your own risk.

# Alchemy Crafting System

A Foundry VTT v13 module for **dnd5e 4.0+** that adds an alchemy crafting system with shared ingredient inventory, recipe matching, and tool check rolls.

![alt text](screenshot.png)

## Features

- **Three-column crafting station** — recipes (left), crafting area (center), shared ingredient inventory (right)
- **Shared inventory** — world-scoped ingredient pool accessible to all players; Players cann add or remove their loot themselves, or GMs can manage it centrally
- **Recipe matching** — drag ingredients into slots; the system automatically finds recipes whose required properties are covered
- **Auto-fill** — click a known recipe to automatically select ingredients from inventory
- **Crafting rolls** — uses dnd5e's native `rollToolCheck()` against the recipe DC (Herbalism Kit, Alchemist's Supplies, or Poisoner's Kit)
- **Recipe knowledge** — players only see recipes they have OBSERVER permission on; unknown recipes appear as "???"
- **Filtering** — recipe type tabs (All / Herbalism / Alchemy / Poison) and inventory property tag filters
- **Socket relay** — non-GM players send crafting requests via socket; an active GM client processes them

## Item Types

| Type                   | Description                                                                     |
| ---------------------- | ------------------------------------------------------------------------------- |
| **Alchemy Ingredient** | Has a set of properties (from 15 available) and a description                   |
| **Alchemy Recipe**     | Defines required properties, DC, recipe type, description, and output item UUID |

### Ingredient Properties

Acid, Air, Arcane, Cold, Earth, Fire, Flora, Lightning, Poison, Psychic, Stealth, Strength, Unholy, Vitality, Water

### Recipe Types → Tool Checks

| Recipe Type | Tool                               |
| ----------- | ---------------------------------- |
| Herbalism   | Herbalism Kit (`herb`)             |
| Alchemy     | Alchemist's Supplies (`alchemist`) |
| Poison      | Poisoner's Kit (`pois`)            |

## Setup

1. Install the module in Foundry VTT v13
2. Enable it in your dnd5e world
3. Create **Alchemy Ingredient** and **Alchemy Recipe** items via the Items sidebar
4. Set recipe permissions to control which players know which recipes
5. Open the crafting station via the flask icon in the scene controls (token layer)

## Requirements

- Foundry VTT v13+
- dnd5e system v4.0+
- An active GM client is required for non-GM players to craft
