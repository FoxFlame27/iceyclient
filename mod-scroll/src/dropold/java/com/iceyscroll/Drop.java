package com.iceyscroll;

import net.minecraft.client.Minecraft;
import net.minecraft.world.InteractionHand;

/** The drop key's action, as the game does it up to 26.2. */
final class Drop {
    private Drop() {}

    static void one(Minecraft mc) {
        if (mc.player.drop(false)) mc.player.swing(InteractionHand.MAIN_HAND);
    }
}
