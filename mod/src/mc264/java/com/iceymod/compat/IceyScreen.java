package com.iceymod.compat;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** 26.x: Screen.render/renderBackground became extractRenderState/extractBackground. */
public abstract class IceyScreen extends Screen {
    protected IceyScreen(Component title) { super(title); }

    @Override
    public final void extractRenderState(GuiGraphicsExtractor g) {
        renderScreen(new Gfx(g), g.mouseX(), g.mouseY(), g.partialTicks());
    }

    @Override
    public final void extractBackground(GuiGraphicsExtractor g) {
        renderScreenBackground(new Gfx(g), g.mouseX(), g.mouseY(), g.partialTicks());
    }

    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) { superRender(g, mouseX, mouseY, delta); }
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) { superRenderBackground(g, mouseX, mouseY, delta); }
    protected final void superRender(Gfx g, int mouseX, int mouseY, float delta) { super.extractRenderState(g.raw()); }
    protected final void superRenderBackground(Gfx g, int mouseX, int mouseY, float delta) { super.extractBackground(g.raw()); }
    /** The game's own turning panorama (whatever pack is on), for menus opened outside a world. */
    protected final void panorama(Gfx g, float delta) {
        try { super.extractPanorama(g.raw()); } catch (Throwable t) { g.fill(0, 0, this.width, this.height, 0xFF0B0F1A); }
        g.fill(0, 0, this.width, this.height, 0x400A0E18);
    }
}
