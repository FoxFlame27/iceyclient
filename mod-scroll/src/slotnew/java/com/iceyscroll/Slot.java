package com.iceyscroll;

import net.minecraft.world.entity.player.Inventory;

/** Which hotbar slot is held. */
final class Slot {
    private Slot() {}
    static void select(Inventory inv, int slot) { inv.setSelectedSlot(slot); }
}
