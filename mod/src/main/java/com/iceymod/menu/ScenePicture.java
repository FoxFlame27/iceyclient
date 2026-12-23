package com.iceymod.menu;

import com.iceymod.IceyMod;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.Textures;
import com.mojang.blaze3d.platform.NativeImage;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import org.lwjgl.stb.STBImage;
import org.lwjgl.system.MemoryStack;
import org.lwjgl.system.MemoryUtil;

/**
 * The picture of a place behind the main menu: a view of a Minecraft world
 * rendered ahead of time the way a shader pack lights it (soft sun, bounced
 * light, reflections, haze), with the player's own shadow already on the
 * ground. Made by mod/tools/scenes. Only one is in memory at a time.
 */
public final class ScenePicture {
    private static final Identifier ID = Identifier.fromNamespaceAndPath(IceyMod.MOD_ID, "menu/scene");

    public final Scenes.Scene scene;
    public final int width, height;
    /** Where the picture's left upper corner is on the canvas, and canvas pixels to one of its own. */
    public float x, y, k = 1f;

    private ScenePicture(Scenes.Scene scene, int width, int height) { this.scene = scene; this.width = width; this.height = height; }

    private static ScenePicture current;
    private static String failed = "";
    private static String preparing = "";
    private static CompletableFuture<NativeImage> prepared;

    /** Starts to read a place's picture in the background; true once it can be shown without a wait (or cannot be read at all). */
    public static boolean prepare(Scenes.Scene s) {
        if (s == null || (current != null && current.scene.id.equals(s.id))) return true;
        if (!preparing.equals(s.id)) {
            drop();
            preparing = s.id;
            prepared = CompletableFuture.supplyAsync(() -> read(s.id));
        }
        return prepared.isDone();
    }

    private static void drop() {
        CompletableFuture<NativeImage> old = prepared;
        prepared = null; preparing = "";
        if (old != null) old.thenAccept(i -> { if (i != null) i.close(); });
    }

    /** The picture of a place, or null when it cannot be read. */
    public static ScenePicture of(Scenes.Scene s) {
        if (s == null || failed.equals(s.id)) return null;
        if (current != null && current.scene.id.equals(s.id)) return current;
        prepare(s);
        NativeImage img = null;
        try { img = prepared.join(); } catch (Throwable ignored) {}
        prepared = null; preparing = "";
        if (img == null) { failed = s.id; return null; }
        int w = img.getWidth(), h = img.getHeight();
        try { Textures.registerSmooth(ID, () -> "icey scene", img); }
        catch (Throwable t) { System.out.println("[IceyMod] scene picture " + s.id + ": " + t); failed = s.id; return null; }
        current = new ScenePicture(s, w, h);
        return current;
    }

    /** A JPEG of the mod's own files (the game's reader takes PNG only, which would be five times the size). */
    private static NativeImage read(String id) {
        ByteBuffer file = null, px = null;
        NativeImage img = null;
        try {
            var res = Minecraft.getInstance().getResourceManager().getResource(Identifier.fromNamespaceAndPath(IceyMod.MOD_ID, "scenes/" + id + ".jpg"));
            if (res.isEmpty()) return null;
            byte[] b;
            try (InputStream in = res.get().open()) { b = in.readAllBytes(); }
            file = MemoryUtil.memAlloc(b.length);
            file.put(b).flip();
            try (MemoryStack st = MemoryStack.stackPush()) {
                var w = st.mallocInt(1); var h = st.mallocInt(1); var c = st.mallocInt(1);
                px = STBImage.stbi_load_from_memory(file, w, h, c, 3);
                if (px == null) throw new IllegalStateException(STBImage.stbi_failure_reason());
                int W = w.get(0), H = h.get(0);
                img = new NativeImage(W, H, false);
                for (int y = 0, o = 0; y < H; y++) for (int x = 0; x < W; x++, o += 3)
                    img.setPixel(x, y, 0xFF000000 | (px.get(o) & 0xFF) << 16 | (px.get(o + 1) & 0xFF) << 8 | (px.get(o + 2) & 0xFF));
            }
            return img;
        } catch (Throwable t) {
            System.out.println("[IceyMod] scene picture " + id + " not read: " + t);
            if (img != null) img.close();
            return null;
        } finally {
            if (px != null) STBImage.stbi_image_free(px);
            if (file != null) MemoryUtil.memFree(file);
        }
    }

    /**
     * Fits the picture over a box, a little larger than it, and moves it.
     * @param zoom 1 = just covers the box  @param panX how far aside, -1..1 of the spare edge  @param panY the same up and down
     */
    public void place(float bx, float by, float bw, float bh, float zoom, float panX, float panY) {
        k = Math.max(bw / width, bh / height) * zoom;
        float spareX = width * k - bw, spareY = height * k - bh;
        x = bx - spareX * (0.5f + 0.5f * panX);
        // Too tall for the window: rather less sky than the ground cut off.
        y = by - spareY * (0.62f + 0.38f * panY);
    }

    public void draw(Gfx g, float alpha) {
        int al = Math.round(255 * Math.max(0f, Math.min(1f, alpha)));
        if (al <= 0) return;
        g.pose().pushMatrix();
        try {
            g.pose().translate(x, y);
            g.pose().scale(k, k);
            g.blit(ID, 0, 0, 0f, 0f, width, height, width, height, (al << 24) | 0xFFFFFF);
        } finally { g.pose().popMatrix(); }
    }

    /** Where the player's feet are on the canvas, and how tall the player is there. */
    public float feetX() { return x + scene.feetX * width * k; }
    public float feetY() { return y + scene.feetY * height * k; }
    public float figure() { return (scene.feetY - scene.headY) * height * k; }
}
