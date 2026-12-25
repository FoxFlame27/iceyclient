package com.iceymod.compat;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import com.mojang.blaze3d.systems.RenderSystem;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;
import org.joml.Matrix3x2fStack;
import org.joml.Matrix4f;

/**
 * Up to 1.21.5 the game draws its 2D things into a scene with depth: what is
 * nearer wins, not what is drawn later. Shared code relies on later = on top
 * (1.21.6 and up), so everything here is drawn a little nearer than the last.
 */
public final class Gfx {
    private static GuiGraphics frame;         // the game makes a new one for every frame
    private static float z;
    private final GuiGraphics g;
    private final Matrix3x2fStack pose = new Matrix3x2fStack(32);
    public Gfx(GuiGraphics g) {
        this.g = g;
        if (frame != g) { frame = g; z = 0f; }
    }
    public GuiGraphics raw() { return g; }

    /** Runs a drawing with our transform on the game's own stack, then moves `thick` nearer. */
    void at(float thick, float squash, Runnable draw) {
        g.pose().pushPose();
        try {
            g.pose().mulPose(new Matrix4f(pose.m00, pose.m01, 0f, 0f, pose.m10, pose.m11, 0f, 0f, 0f, 0f, squash, 0f, pose.m20, pose.m21, z, 1f));
            draw.run();
        } finally { g.pose().popPose(); }
        z += thick;
    }
    /** Up to 1.21.1 a picture takes its colour from the state of the renderer, and is see-through only if told so. */
    private void tinted(Runnable draw, int argb) {
        RenderSystem.enableBlend();
        RenderSystem.defaultBlendFunc();
        if (argb != -1) g.setColor((argb >> 16 & 255) / 255f, (argb >> 8 & 255) / 255f, (argb & 255) / 255f, (argb >>> 24) / 255f);
        try { at(0f, 1f, draw); } finally {
            if (argb != -1) g.setColor(1f, 1f, 1f, 1f);
            RenderSystem.disableBlend();
        }
    }
    // The shadow of a text lies 0.03 behind the text itself.
    private static final float TEXT = 0.04f;

    public void fill(int x1, int y1, int x2, int y2, int color) { at(0f, 1f, () -> g.fill(x1, y1, x2, y2, color)); }
    public void drawString(Font f, String s, int x, int y, int color) { at(TEXT, 1f, () -> g.drawString(f, s, x, y, color)); }
    public void drawString(Font f, String s, int x, int y, int color, boolean shadow) { at(TEXT, 1f, () -> g.drawString(f, s, x, y, color, shadow)); }
    public void drawString(Font f, Component c, int x, int y, int color) { at(TEXT, 1f, () -> g.drawString(f, c, x, y, color)); }
    public void drawString(Font f, Component c, int x, int y, int color, boolean shadow) { at(TEXT, 1f, () -> g.drawString(f, c, x, y, color, shadow)); }
    public void drawCenteredString(Font f, String s, int x, int y, int color) { at(TEXT, 1f, () -> g.drawCenteredString(f, s, x, y, color)); }
    public void drawCenteredString(Font f, Component c, int x, int y, int color) { at(TEXT, 1f, () -> g.drawCenteredString(f, c, x, y, color)); }
    public void blit(Identifier tex, int x, int y, float u, float v, int w, int h, int texW, int texH) {
        tinted(() -> g.blit(tex, x, y, u, v, w, h, texW, texH), -1);
    }
    /** The same, multiplied by an ARGB colour (shade a face, fade a picture). */
    public void blit(Identifier tex, int x, int y, float u, float v, int w, int h, int texW, int texH, int argb) {
        tinted(() -> g.blit(tex, x, y, u, v, w, h, texW, texH), argb);
    }
    /** The same with the picture's left and right swapped (the back of a flat sheet; the game leaves out faces that are turned round). */
    public void blitMirrored(Identifier tex, int x, int y, float u, float v, int w, int h, int texW, int texH, int argb) {
        tinted(() -> g.blit(tex, x, y, w, h, u + w, v, -w, h, texW, texH), argb);
    }
    /** Draws a vanilla widget (a text field) through whatever transform is on the pose stack. */
    public void drawWidget(net.minecraft.client.gui.components.Renderable w, int mouseX, int mouseY, float delta) { at(1f, 1f, () -> w.render(g, mouseX, mouseY, delta)); }
    /** What is drawn from here on lies above everything drawn so far. */
    public void nextStratum() { g.flush(); z += 1f; }
    /** Blurs everything drawn so far (the game's own menu blur; once per frame). */
    public void blurBehind() {
        g.flush();
        Blur.run(Minecraft.getInstance());
    }
    /** A sprite from the GUI atlas (textures/gui/sprites), stretched by its nine-slice rule and tinted with an ARGB colour. */
    public void sprite(Identifier id, int x, int y, int w, int h, int argb) {
        tinted(() -> g.blitSprite(id, x, y, w, h), argb);
    }
    /** An item is a solid thing 150 to 200 in front: pressed flat, so that the next drawing can lie on top of it. */
    public void renderItem(ItemStack stack, int x, int y) { at(3f, 0.01f, () -> g.renderItem(stack, x, y)); }
    public Matrix3x2fStack pose() { return pose; }
    public int guiWidth() { return g.guiWidth(); }
    public int guiHeight() { return g.guiHeight(); }
    public void enableScissor(int x1, int y1, int x2, int y2) { moveClip(x1, y1, x2, y2); }
    /** Up to 1.21.3 a clip area ignores the pose, so it is moved and scaled here. */
    private void moveClip(int x1, int y1, int x2, int y2) {
        org.joml.Vector2f a = pose().transformPosition(x1, y1, new org.joml.Vector2f()), b = pose().transformPosition(x2, y2, new org.joml.Vector2f());
        g.enableScissor((int) Math.floor(Math.min(a.x, b.x)), (int) Math.floor(Math.min(a.y, b.y)), (int) Math.ceil(Math.max(a.x, b.x)), (int) Math.ceil(Math.max(a.y, b.y)));
    }
    public void disableScissor() { g.disableScissor(); }
}
