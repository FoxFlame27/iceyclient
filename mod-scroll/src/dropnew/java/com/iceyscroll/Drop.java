package com.iceyscroll;

import net.minecraft.client.Minecraft;

/** The drop key's action, as the game does it from 26.3 on. */
final class Drop {
    private Drop() {}

    static void one(Minecraft mc) {
        mc.gameMode.dropItem(mc.player, false);
    }
}
