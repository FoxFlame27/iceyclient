package com.iceymod.legacy.mixin;

import com.iceymod.legacy.Hud;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.hud.InGameHud;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(InGameHud.class)
public class InGameHudMixin {
    @Inject(method = "render(F)V", at = @At("TAIL"))
    private void icey$hud(float tickDelta, CallbackInfo ci) {
        Hud.render(MinecraftClient.getInstance());
    }
}
