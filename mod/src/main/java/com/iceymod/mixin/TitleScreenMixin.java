package com.iceymod.mixin;

import com.iceymod.MenuPrefs;
import com.iceymod.screen.TitleCosmeticsButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The Cosmetics button on the Icey title screen. Minecraft's own menu, when that is chosen, stays as it is. */
@Mixin(TitleScreen.class)
public abstract class TitleScreenMixin extends Screen {
    protected TitleScreenMixin(Component title) {
        super(title);
    }

    @Inject(method = "init", at = @At("TAIL"), require = 0, expect = 0)
    private void iceymod$cosmetics(CallbackInfo ci) {
        if (MenuPrefs.isVanillaTitle()) return;
        try {
            Button crown = TitleCosmeticsButton.create(this);
            TitleCosmeticsButton.place(this, crown);
            addRenderableWidget(crown);
        } catch (Throwable t) {
            System.out.println("[IceyMod] no cosmetics button on the title screen: " + t);
        }
    }
}
