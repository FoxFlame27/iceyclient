package com.iceymod.compat;

import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.InteractionHand;

/** The arm swing the game does while a block is being broken (26.3 on: with the item's own animation). */
public final class Swing {
    private Swing() {}
    public static void mining(LocalPlayer p) {
        p.swing(InteractionHand.MAIN_HAND, p.getItemInHand(InteractionHand.MAIN_HAND).getAttackAnimation(), false);
        p.connection.send(net.minecraft.network.protocol.game.ServerboundPunchPacket.INSTANCE);
    }
}
