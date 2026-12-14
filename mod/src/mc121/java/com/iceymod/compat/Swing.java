package com.iceymod.compat;

import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.InteractionHand;

/** The arm swing the game does while a block is being broken. */
public final class Swing {
    private Swing() {}
    public static void mining(LocalPlayer p) { p.swing(InteractionHand.MAIN_HAND); }
}
