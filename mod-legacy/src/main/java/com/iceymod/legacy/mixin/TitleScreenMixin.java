package com.iceymod.legacy.mixin;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.TitleScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(TitleScreen.class)
public class TitleScreenMixin {
    @Inject(method = "render(IIF)V", at = @At("TAIL"))
    private void icey$label(int mouseX, int mouseY, float tickDelta, CallbackInfo ci) {
        MinecraftClient.getInstance().textRenderer.drawWithShadow("Icey Client  -  Y in game opens the HUD menu", 2, 2, 0xFFFFFFFF);
    }
}
