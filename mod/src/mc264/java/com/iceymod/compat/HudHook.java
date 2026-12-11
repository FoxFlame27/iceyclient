package com.iceymod.compat;

import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElement;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;

/** 26.4: a HUD element draws from the extractor alone, which carries the frame's partial tick. */
public final class HudHook {
    private HudHook() {}
    public static void register(String id, HudRenderer r) {
        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath("iceymod", id), new HudElement() {
            @Override public void extractRenderState(GuiGraphicsExtractor g) { r.render(new Gfx(g), g.partialTicks()); }
        });
    }
}
