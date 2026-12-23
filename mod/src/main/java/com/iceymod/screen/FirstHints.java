package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.HudHook;
import com.iceymod.compat.MC;
import java.nio.file.Files;
import java.nio.file.Path;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;

/**
 * Two short hints the first time a world is joined, one after the other:
 * the key of the Icey menu, then the key that switches shaders on. They
 * name the keys as they are set, wait while a screen is open, and never
 * come back (a marker file in the config folder remembers that).
 */
public final class FirstHints {
    private static final String MARKER = "iceymod-first-hints-seen";
    private static final float WAIT = 2.5f, SHOW = 7f, PAUSE = 0.6f, SLIDE = 0.35f;

    private static boolean done;
    private static int step;
    private static float time = -WAIT;
    private static long last;

    private FirstHints() {}

    private static Path marker() { return FabricLoader.getInstance().getConfigDir().resolve(MARKER); }

    public static void register() {
        try { done = Files.exists(marker()); } catch (Throwable t) { done = true; }
        if (done) return;
        HudHook.register("first-hints", (g, tickDelta) -> {
            if (done) return;
            try { render(g); } catch (Throwable t) { done = true; System.out.println("[IceyMod] first hints: " + t); }
        });
    }

    /** The menu was opened: its hint has done its job. */
    public static void menuOpened() { if (!done && step == 0) next(); }

    private static void next() {
        step++;
        time = -PAUSE;
        if (step < 2) return;
        done = true;
        try { Files.writeString(marker(), "1"); } catch (Throwable ignored) {}
    }

    /** The key of an action as the player has it set; null when the action or its key is missing. */
    private static String key(String action) {
        for (KeyMapping k : Minecraft.getInstance().options.keyMappings) {
            if (action.equals(k.getName())) return k.isUnbound() ? null : k.getTranslatedKeyMessage().getString().toUpperCase();
        }
        return null;
    }

    private static void render(Gfx g) {
        Minecraft mc = Minecraft.getInstance();
        long now = System.nanoTime();
        float dt = last == 0 ? 0 : Math.min(0.1f, (now - last) / 1e9f);
        last = now;
        if (mc.player == null || MC.screen(mc) != null) return;
        time += dt;
        if (time < 0) return;
        // Without Iris there is no shader key, and no hint about it.
        String key = key(step == 0 ? "key.iceymod.menu" : "iris.keybind.toggleShaders");
        if (key == null || time > SHOW) { next(); return; }

        float k = Math.min(1f, Math.min(time, SHOW - time) / SLIDE);
        k = 1f - (1f - k) * (1f - k) * (1f - k);
        Font font = mc.font;
        String text = step == 0 ? "to open the Icey menu" : "to turn on shaders";
        int pw = font.width(UiFont.of(font, "Press")), kw = Math.max(16, font.width(UiFont.of(font, "§l" + key)) + 10), tw = font.width(UiFont.of(font, text));
        int w = 12 + pw + 6 + kw + 6 + tw + 12, h = 26;
        int x = (g.guiWidth() - w) / 2, y = g.guiHeight() - 100 + Math.round((1f - k) * 8f);
        int accent = MenuPrefs.accent();
        Glass.fill(g, x, y, w, h, 8, VirtualScreen.a(0xD9101828, k));
        Glass.outline(g, x, y, w, h, 8, VirtualScreen.a(0x33FFFFFF, k));
        if (k < 0.05f) return;
        g.drawString(font, UiFont.of(font, "Press"), x + 12, y + 9, VirtualScreen.a(0xFFD9E1ED, k), false);
        int kx = x + 12 + pw + 6;
        Glass.fill(g, kx, y + 5, kw, 16, 5, VirtualScreen.a(0xFF000000 | accent, k));
        g.drawString(font, UiFont.of(font, "§l" + key), kx + (kw - font.width(UiFont.of(font, "§l" + key))) / 2, y + 9, VirtualScreen.a(ModulesScreen.onInk(accent), k), false);
        g.drawString(font, UiFont.of(font, text), kx + kw + 6, y + 9, VirtualScreen.a(0xFFFFFFFF, k), false);
    }
}
