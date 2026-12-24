package com.iceymod.screen;

import com.iceymod.compat.Gfx;
import com.iceymod.compat.IceyScreen;
import com.iceymod.compat.Input;
import com.iceymod.menu.ScenePicture;
import com.iceymod.menu.Scenes;
import com.mojang.blaze3d.platform.InputConstants;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.network.chat.Component;

/**
 * A screen drawn on its own canvas instead of the game's GUI scale.
 *
 * Minecraft's automatic GUI scale gives a 1440p window a canvas of only
 * 427x240, which is far too coarse for a menu with small labels. Here one
 * canvas pixel is a whole number of real pixels chosen so the canvas is
 * about 480 high whatever the window, and text sizes are snapped so every
 * letter pixel is a whole number of real pixels too (sharp, never blurry).
 * Also: the mouse in canvas units, a click that fires once, eased values
 * for hover and slide animations, and the scene picture behind it all.
 */
abstract class VirtualScreen extends IceyScreen {
    protected int px = 1;                 // real pixels per canvas pixel
    protected float s = 1f;               // canvas pixel in GUI units
    protected int VW = 640, VH = 360;
    protected float mx, my;
    protected boolean down, clicked;
    private boolean prevDown = true;      // a button held while the screen opens is not a click
    protected float dt = 0.016f;
    private long lastFrame;
    private final Map<String, Float> eased = new HashMap<>();

    // The place behind the menu: a rendered view that drifts slowly and follows the mouse a little.
    protected Scenes.Scene scene;
    protected ScenePicture picture;
    private float panX, panY;

    protected VirtualScreen(Component title) { super(title); }

    // The glass panes of the last frame: behind them the world is blurred, everywhere else it is sharp.
    private java.util.List<float[]> panes = new java.util.ArrayList<>(), lastPanes = new java.util.ArrayList<>();

    protected void beginFrame(int mouseX, int mouseY) {
        java.util.List<float[]> swap = lastPanes; lastPanes = panes; panes = swap; panes.clear();
        int fbW = Math.max(1, minecraft.getWindow().getWidth()), fbH = Math.max(1, minecraft.getWindow().getHeight());
        int gui = Math.max(1, Math.round(fbW / (float) Math.max(1, this.width)));
        px = Math.max(1, Math.min(gui, Math.round(fbH / 480f)));
        s = px / (float) gui;
        VW = (int) Math.ceil(fbW / (float) px);
        VH = (int) Math.ceil(fbH / (float) px);
        mx = mouseX / s; my = mouseY / s;
        boolean now = Input.mouseDown(InputConstants.MOUSE_BUTTON_LEFT);
        clicked = now && !prevDown;
        down = now;
        prevDown = now;
        long t = System.nanoTime();
        dt = lastFrame == 0 ? 0.016f : Math.min(0.1f, (t - lastFrame) / 1e9f);
        lastFrame = t;
    }

    /** After this, a button that is still held does not count as a new click. */
    protected void swallowClick() { clicked = false; prevDown = true; }

    /** The account that is playing. */
    final String uuid() { return minecraft.getUser().getProfileId().toString(); }

    protected boolean over(float x, float y, float w, float h) { return mx >= x && mx < x + w && my >= y && my < y + h; }

    /** A value that glides towards 1 while {@code on} and back to 0 otherwise. */
    protected float ease(String key, boolean on, float perSecond) {
        float v = eased.getOrDefault(key, 0f);
        float target = on ? 1f : 0f;
        v += (target - v) * (1f - (float) Math.exp(-dt * perSecond));
        if (Math.abs(target - v) < 0.002f) v = target;
        eased.put(key, v);
        return v;
    }
    protected void setEase(String key, float v) { eased.put(key, v); }

    protected static float clamp01(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    /** Fast start, soft landing. */
    protected static float outCubic(float t) { t = clamp01(t); float u = 1 - t; return 1 - u * u * u; }
    protected static float span(float t, float from, float to) { return clamp01((t - from) / (to - from)); }
    static int a(int color, float alpha) {
        int al = Math.round(((color >>> 24) & 0xFF) * clamp01(alpha));
        return (al << 24) | (color & 0xFFFFFF);
    }
    static int mix(int c1, int c2, float t) {
        t = clamp01(t);
        int a1 = c1 >>> 24, r1 = (c1 >> 16) & 0xFF, g1 = (c1 >> 8) & 0xFF, b1 = c1 & 0xFF;
        int a2 = c2 >>> 24, r2 = (c2 >> 16) & 0xFF, g2 = (c2 >> 8) & 0xFF, b2 = c2 & 0xFF;
        return (Math.round(a1 + (a2 - a1) * t) << 24) | (Math.round(r1 + (r2 - r1) * t) << 16) | (Math.round(g1 + (g2 - g1) * t) << 8) | Math.round(b1 + (b2 - b1) * t);
    }

    // ── Text ──
    /** A text size that puts every letter pixel on whole real pixels. */
    protected float size(float want) { return Math.max(1, Math.round(want * px)) / (float) px; }
    protected float textW(String str, float size) { return this.font.width(UiFont.of(this.font, str)) * size(size); }

    protected void text(Gfx g, String str, float x, float y, float size, int color) {
        if ((color >>> 24) < 8 || str.isEmpty()) return;
        float k = size(size);
        g.pose().pushMatrix();
        try {
            g.pose().translate(Math.round(x * px) / (float) px, Math.round(y * px) / (float) px);
            g.pose().scale(k, k);
            g.drawString(this.font, UiFont.of(this.font, str), 0, 0, color, false);
        } finally { g.pose().popMatrix(); }
    }
    protected void textC(Gfx g, String str, float cx, float y, float size, int color) { text(g, str, cx - textW(str, size) / 2f, y, size, color); }
    protected void textR(Gfx g, String str, float right, float y, float size, int color) { text(g, str, right - textW(str, size), y, size, color); }
    /** The text, cut with "…" when it is wider than {@code maxW}. */
    protected String fit(String str, float maxW, float size) {
        if (textW(str, size) <= maxW) return str;
        String pre = str.startsWith("§l") ? "§l" : "";
        String body = str.substring(pre.length());
        int lo = 0, hi = body.length();
        while (lo < hi) {
            int mid = (lo + hi + 1) / 2;
            if (textW(pre + body.substring(0, mid) + "…", size) <= maxW) lo = mid; else hi = mid - 1;
        }
        return pre + body.substring(0, lo).stripTrailing() + "…";
    }

    /** An icon of the icon font, {@code size} canvas pixels wide and high, its middle at (cx, cy). */
    protected void icon(Gfx g, char c, float cx, float cy, float size, int color) {
        if ((color >>> 24) < 8 || !iconsUsable()) return;
        float k = size / 16f;
        g.pose().pushMatrix();
        try {
            g.pose().translate(cx - size / 2f, cy - size / 2f);
            g.pose().scale(k, k);
            g.drawString(this.font, UiFont.icon(c), 0, 0, color, false);
        } finally { g.pose().popMatrix(); }
    }
    /** A module's icon: the item it is about when there is one, else its line icon. */
    protected void moduleIcon(Gfx g, String moduleId, float cx, float cy, float size, int color) {
        net.minecraft.world.item.ItemStack st = null;
        try { st = Icons.item(moduleId); } catch (Throwable ignored) {}
        if (st == null || (color >>> 24) < 200) { icon(g, Icons.of(moduleId), cx, cy, size, color); return; }
        float k = size / 16f;
        g.pose().pushMatrix();
        try {
            g.pose().translate(cx - size / 2f, cy - size / 2f);
            g.pose().scale(k, k);
            g.renderItem(st, 0, 0);
        } catch (Throwable ignored) {
        } finally { g.pose().popMatrix(); }
    }
    protected boolean iconsUsable() { return UiFont.iconsUsable(this.font); }

    // ── Shapes (rounded ones come from the glass sprites) ──
    protected void rect(Gfx g, float x, float y, float w, float h, int r, int color) {
        if ((color >>> 24) == 0) return;
        Glass.fill(g, Math.round(x), Math.round(y), Math.round(w), Math.round(h), r, color);
    }
    protected void ring(Gfx g, float x, float y, float w, float h, int r, int color) {
        if ((color >>> 24) == 0) return;
        Glass.outline(g, Math.round(x), Math.round(y), Math.round(w), Math.round(h), r, color);
    }

    // ── The logo ──
    private static final net.minecraft.resources.Identifier WORDMARK = net.minecraft.resources.Identifier.fromNamespaceAndPath(com.iceymod.IceyMod.MOD_ID, "menu/wordmark");
    private static int wordW, wordH;
    private static boolean wordTried;

    /** The logo, left in the bar: the head and the name. Returns where it ends. */
    float logo(Gfx g, float x, float y, float al) {
        if (!wordTried) {
            wordTried = true;
            try {
                var res = minecraft.getResourceManager().getResource(net.minecraft.resources.Identifier.fromNamespaceAndPath(com.iceymod.IceyMod.MOD_ID, "textures/gui/title/menu_wordmark.png"));
                try (var in = res.get().open()) {
                    var img = com.mojang.blaze3d.platform.NativeImage.read(in);
                    wordW = img.getWidth(); wordH = img.getHeight();
                    com.iceymod.compat.Textures.registerSmooth(WORDMARK, () -> "icey wordmark", img);
                }
            } catch (Throwable th) { wordW = 0; System.out.println("[IceyMod] menu logo: " + th); }
        }
        if (com.iceymod.Branding.isSkiflame() || wordW == 0) {
            text(g, "§l" + com.iceymod.Branding.name().toUpperCase(), x, y + 6, 2f, a(0xFFFFFFFF, al));
            return x + textW("§l" + com.iceymod.Branding.name().toUpperCase(), 2f);
        }
        float h = 28;
        com.iceymod.menu.MenuTextures.Tex skin = com.iceymod.menu.MenuTextures.skin(minecraft.getUser().getProfileId().toString());
        rect(g, x, y, h, h, 6, a(0x38FFFFFF, al));
        Doll.face(g, skin.id, skin.height, x + 3, y + 3, 22, a(0xFFFFFFFF, al));
        float k = 28f / wordH;
        g.pose().pushMatrix();
        try {
            g.pose().translate(x + h + 7, y);
            g.pose().scale(k, k);
            g.blit(WORDMARK, 0, 0, 0f, 0f, wordW, wordH, wordW, wordH, a(0xFFFFFFFF, al));
        } finally { g.pose().popMatrix(); }
        return x + h + 7 + wordW * k;
    }

    // ── The place behind ──
    protected void setScene(Scenes.Scene sc) {
        picture = ScenePicture.of(sc);
        scene = sc;
    }

    private static float noise(float seed, float k) {
        float f = (float) ((Math.sin(seed) * k) % 1.0);
        return f < 0 ? f + 1 : f;
    }

    /** What moves in the air of the place: snow, fireflies, dust in the sun. */
    protected void air(Gfx g, float alpha) {
        if (scene == null || alpha <= 0.02f) return;
        float tt = (System.currentTimeMillis() % 1000000L) / 1000f;
        boolean snow = scene.air.equals("snow"), flies = scene.air.equals("fireflies");
        if (!snow && !flies && !scene.air.equals("dust")) return;
        int n = snow ? 80 : flies ? 26 : 34;
        for (int i = 0; i < n; i++) {
            float fx = noise(i * 12.9898f, 43758.5453f), fy = noise(i * 22.08f, 24634.6345f);
            float x, y, al;
            int col, size = 1;
            if (snow) {
                x = (fx * VW + (float) Math.sin(tt * 0.6f + i) * 10f + tt * (4f + i % 5)) % VW;
                y = (fy * VH + tt * (11f + (i % 7) * 4f)) % VH;
                al = 0.35f + (i % 4) * 0.14f; col = 0xFFFFFFFF; size = i % 5 == 0 ? 2 : 1;
            } else if (flies) {
                x = fx * VW + (float) Math.sin(tt * (0.23f + i % 4 * 0.05f) + i * 2.1f) * 34f;
                y = VH * (0.50f + fy * 0.42f) + (float) Math.sin(tt * (0.31f + i % 3 * 0.07f) + i) * 16f;
                float p = Math.max(0f, (float) Math.sin(tt * (0.8f + i % 5 * 0.13f) + i * 1.7f));
                al = p * p * 0.95f; col = 0xFFE8F27A; size = 2;
                if (al > 0.05f) g.fill(Math.round(x) - 1, Math.round(y) - 1, Math.round(x) + 3, Math.round(y) + 3, a(0x40D8F060, alpha * al));
            } else {
                x = (fx * VW + tt * (2.2f + i % 3) + (float) Math.sin(tt * 0.3f + i) * 14f) % VW;
                y = ((fy * VH - tt * (1.6f + i % 4 * 0.7f)) % VH + VH) % VH;
                al = 0.16f + 0.30f * Math.max(0f, (float) Math.sin(tt * 0.7f + i * 1.3f)); col = 0xFFFFF0CC;
            }
            // Drawn in real pixels, so the specks stay fine.
            g.pose().pushMatrix();
            try {
                g.pose().translate(Math.round(x * px) / (float) px, Math.round(y * px) / (float) px);
                float k = Math.max(1, Math.round(px * 0.6f)) / (float) px;
                g.pose().scale(k, k);
                g.fill(0, 0, size, size, a(col, alpha * al));
            } finally { g.pose().popMatrix(); }
        }
    }

    /**
     * The place, filling the window. It is sharp except behind the glass panes
     * of the last frame, where it is blurred the way the game blurs behind its
     * own menus; {@code blur} (0..1) makes the whole of it soft, as a backdrop.
     */
    protected void drawPlace(Gfx g, float zoom, float blur) {
        float k = 1f - (float) Math.exp(-dt * 3.0f);
        double t = System.nanoTime() / 1e9;
        panX += (clamp((mx / VW - 0.5f) * 0.9f) + 0.45f * (float) Math.sin(t * 0.061) - panX) * k;
        panY += (clamp((my / VH - 0.5f) * 0.7f) + 0.25f * (float) Math.sin(t * 0.047 + 1) - panY) * k;
        g.fill(0, 0, VW, VH, 0xFF0A0F1C);
        if (picture == null) return;
        picture.place(0, 0, VW, VH, 1.045f * zoom, Math.max(-1f, Math.min(1f, panX)), Math.max(-1f, Math.min(1f, panY)));
        if (blur >= 0.999f) { picture.draw(g, 1f); g.blurBehind(); return; }
        if (blur > 0.001f) { picture.draw(g, 1f); g.blurBehind(); picture.draw(g, 1f - blur); return; }
        if (lastPanes.isEmpty()) { picture.draw(g, 1f); return; }
        // Clipping works in whole GUI pixels, which are not the canvas's: the boxes are worked out in GUI pixels so they meet exactly.
        int GW = this.width, GH = this.height;
        picture.draw(g, 1f);
        g.blurBehind();
        // Sharp again everywhere but behind the panes: the window without them, as rows of boxes.
        java.util.TreeSet<Integer> ys = new java.util.TreeSet<>();
        ys.add(0); ys.add(GH);
        int[][] hole = new int[lastPanes.size()][];
        for (int i = 0; i < hole.length; i++) {
            float[] p = lastPanes.get(i);
            // A few pixels in from the pane's edge, so its round corners have the sharp world behind them.
            hole[i] = new int[] { (int) Math.ceil((p[0] + 3) * s), (int) Math.ceil((p[1] + 3) * s), (int) Math.floor((p[2] - 3) * s), (int) Math.floor((p[3] - 3) * s) };
            if (hole[i][2] <= hole[i][0] || hole[i][3] <= hole[i][1]) { hole[i] = null; continue; }
            ys.add(Math.max(0, Math.min(GH, hole[i][1]))); ys.add(Math.max(0, Math.min(GH, hole[i][3])));
        }
        Integer prev = null;
        java.util.List<int[]> row = new java.util.ArrayList<>();
        for (Integer y : ys) {
            if (prev != null && y > prev) {
                row.clear();
                for (int[] h : hole) if (h != null && h[1] <= prev && h[3] >= y) row.add(h);
                row.sort((a2, b2) -> Integer.compare(a2[0], b2[0]));
                int x = 0;
                for (int[] h : row) {
                    if (h[0] > x) clipped(g, x, prev, Math.min(GW, h[0]), y);
                    x = Math.max(x, h[2]);
                }
                if (x < GW) clipped(g, x, prev, GW, y);
            }
            prev = y;
        }
    }
    private static float clamp(float v) { return Math.max(-0.5f, Math.min(0.5f, v)); }

    /** The place, drawn only inside a box given in GUI pixels. */
    private void clipped(Gfx g, int x0, int y0, int x1, int y1) {
        g.pose().pushMatrix();
        try { g.pose().identity(); g.enableScissor(x0, y0, x1, y1); } finally { g.pose().popMatrix(); }
        try { picture.draw(g, 1f); } finally { g.disableScissor(); }
    }

    /**
     * A pane of frosted glass. The world behind is already blurred, so the
     * pane itself is a soft shadow, a thin smoky tint, light falling in
     * from the top and a bright rim.
     */
    protected void glass(Gfx g, float fx, float fy, float fw, float fh, int r, float alpha) {
        int x = Math.round(fx), y = Math.round(fy), w = Math.round(fw), h = Math.round(fh);
        if (w <= 2 || h <= 2 || alpha <= 0.01f) return;
        if (alpha > 0.12f) panes.add(new float[] { x, y, x + w, y + h });
        Glass.shadow(g, x, y + 3, w, h, a(0x70000000, alpha));
        Glass.fill(g, x, y, w, h, r, a(0x6E0C1322, alpha));
        Glass.fill(g, x, y, w, h, r, a(0x14FFFFFF, alpha));
        // Light from above: brightest at the rim, gone a third of the way down.
        int fade = Math.min(h / 2, 46);
        Glass.fillTop(g, x, y, w, Math.min(h, r + 1), r, a(0x1AFFFFFF, alpha));
        for (int i = 0; i < fade; i += 2) {
            float t = 1f - i / (float) fade;
            g.fill(x + 1, y + r + 1 + i, x + w - 1, y + r + 3 + i, a(0x1AFFFFFF, alpha * t * t));
        }
        Glass.outline(g, x, y, w, h, r, a(0x47FFFFFF, alpha));
        g.fill(x + r, y, x + w - r, y + 1, a(0x66FFFFFF, alpha));
    }

    /** Says that a glass pane is here: the place behind it is blurred. */
    protected final void pane(float x, float y, float w, float h) { panes.add(new float[] { x, y, x + w, y + h }); }

    protected void click() {
        try {
            com.iceymod.compat.UiSound.click();
        } catch (Throwable ignored) {}
    }

    @Override
    public boolean isPauseScreen() { return false; }
}
