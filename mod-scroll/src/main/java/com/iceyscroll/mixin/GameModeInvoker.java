package com.iceyscroll.mixin;

import net.minecraft.client.multiplayer.MultiPlayerGameMode;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

@Mixin(MultiPlayerGameMode.class)
public interface GameModeInvoker {
    /** Tells the server the selected hotbar slot now, not on the next tick. */
    @Invoker("ensureHasSentCarriedItem")
    void iceyscroll$sendSelectedSlot();
}
