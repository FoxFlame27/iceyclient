package com.iceymod.compat;

import net.minecraft.client.Minecraft;

/** The game's own menu blur, as Screen.renderBlurredBackground does it up to 1.21.1. */
final class Blur {
    private Blur() {}
    static void run(Minecraft mc) {
        mc.gameRenderer.processBlurEffect(mc.getTimer().getRealtimeDeltaTicks());
        mc.getMainRenderTarget().bindWrite(false);
    }
}
