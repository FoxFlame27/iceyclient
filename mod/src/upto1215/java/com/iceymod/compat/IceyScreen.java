package com.iceymod.compat;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/**
 * Up to 1.21.5: Screen.render draws the background itself (later the game
 * asks for it first, on its own). Here it is drawn first too, and once.
 */
public abstract class IceyScreen extends Screen {
    protected IceyScreen(Component title) { super(title); }
    private boolean drawn;

    @Override
    public final void render(GuiGraphics g, int mouseX, int mouseY, float delta) {
        drawn = false;
        renderBackground(g, mouseX, mouseY, delta);
        drawn = true;
        renderScreen(new Gfx(g), mouseX, mouseY, delta);
    }

    @Override
    public final void renderBackground(GuiGraphics g, int mouseX, int mouseY, float delta) {
        if (!drawn) renderScreenBackground(new Gfx(g), mouseX, mouseY, delta);
    }

    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) { superRender(g, mouseX, mouseY, delta); }
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) { superRenderBackground(g, mouseX, mouseY, delta); }
    protected final void superRender(Gfx g, int mouseX, int mouseY, float delta) { g.at(1f, 1f, () -> super.render(g.raw(), mouseX, mouseY, delta)); }
    protected final void superRenderBackground(Gfx g, int mouseX, int mouseY, float delta) { g.raw().flush(); g.at(0f, 1f, () -> super.renderBackground(g.raw(), mouseX, mouseY, delta)); }
    /** The game's own turning panorama (whatever pack is on), for menus opened outside a world. */
    protected final void panorama(Gfx g, float delta) {
        try { super.renderPanorama(g.raw(), delta); } catch (Throwable t) { g.fill(0, 0, this.width, this.height, 0xFF0B0F1A); }
        g.fill(0, 0, this.width, this.height, 0x400A0E18);
    }
}
