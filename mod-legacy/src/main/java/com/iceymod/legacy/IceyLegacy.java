package com.iceymod.legacy;

import net.fabricmc.api.ClientModInitializer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import org.lwjgl.input.Keyboard;

/**
 * Icey Client for Minecraft 1.8.9: a HUD (FPS, ping, coordinates, CPS,
 * keystrokes), "always sprint", and a screen on Y to switch them and drag
 * them around. No commands: everything is on that screen.
 */
public final class IceyLegacy implements ClientModInitializer {
    private static boolean menuKeyWasDown;

    @Override
    public void onInitializeClient() {
        Config.load();
    }

    /** End of every client tick. */
    public static void tick(MinecraftClient c) {
        boolean down = Keyboard.isKeyDown(Keyboard.KEY_Y);
        if (down && !menuKeyWasDown && c.currentScreen == null && c.player != null) {
            c.setScreen(new HudScreen());
        }
        menuKeyWasDown = down;

        if (Config.alwaysSprint && c.player != null && c.currentScreen == null) {
            KeyBinding.setKeyPressed(c.options.sprintKey.getCode(), true);
        }
    }
}
