package com.iceymod.mixin;

import com.iceymod.hud.modules.AutoBreakModule;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Auto Break breaks blocks itself. The game's own "attack button held"
 * code runs every tick and stops any breaking when the button is not
 * held (or the window is not in front); while the module is at work,
 * that code is skipped.
 */
@Mixin(Minecraft.class)
public abstract class MinecraftAutoBreakMixin {
    @Inject(method = "continueAttack", at = @At("HEAD"), cancellable = true, require = 0, expect = 0)
    private void iceymod$autoBreak(boolean held, CallbackInfo ci) {
        try {
            AutoBreakModule.hookSeen();
            if (AutoBreakModule.driving()) ci.cancel();
        } catch (Throwable ignored) {}
    }
}
