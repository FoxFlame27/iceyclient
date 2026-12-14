package com.iceymod.mixin;

import com.iceymod.network.TabBadge;
import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Adds the Icey logo after the names of Icey Client players in the TAB list (see TabBadge). */
@Mixin(PlayerTabOverlay.class)
public abstract class TabNameBadgeMixin {
    @Inject(method = "getNameForDisplay", at = @At("RETURN"), cancellable = true, require = 0, expect = 0)
    private void iceymod$badge(PlayerInfo info, CallbackInfoReturnable<Component> cir) {
        try {
            Component c = TabBadge.decorate(info, cir.getReturnValue());
            if (c != null) cir.setReturnValue(c);
        } catch (Throwable ignored) {}
    }
}
