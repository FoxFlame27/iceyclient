package com.iceymod.legacy;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawableHelper;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.Window;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;

/** The HUD modules and how they are drawn. Plain dark boxes, white text. */
public final class Hud {
    private static final int BOX = 0x90000000;
    private static final int BOX_DOWN = 0xB0FFFFFF;
    private static final int TEXT = 0xFFFFFFFF;
    private static final int TEXT_DOWN = 0xFF000000;

    public abstract static class Module {
        public final String id, name;
        public boolean on = true;
        public int x, y, w, h;
        Module(String id, String name, int x, int y) { this.id = id; this.name = name; this.x = x; this.y = y; }
        /** Sets w and h, and draws when {@code draw} is true. */
        abstract void layout(MinecraftClient c, boolean draw);
    }

    private abstract static class Line extends Module {
        Line(String id, String name, int x, int y) { super(id, name, x, y); }
        abstract String text(MinecraftClient c);
        @Override void layout(MinecraftClient c, boolean draw) {
            String s = text(c);
            TextRenderer tr = c.textRenderer;
            w = tr.getStringWidth(s) + 8;
            h = 13;
            if (draw) {
                DrawableHelper.fill(x, y, x + w, y + h, BOX);
                tr.drawWithShadow(s, x + 4, y + 3, TEXT);
            }
        }
    }

    private static final ArrayDeque<Long> LEFT = new ArrayDeque<Long>();
    private static final ArrayDeque<Long> RIGHT = new ArrayDeque<Long>();
    private static boolean leftWas, rightWas;

    public static final List<Module> MODULES = new ArrayList<Module>();
    static {
        MODULES.add(new Line("fps", "FPS", 4, 4) {
            @Override String text(MinecraftClient c) { return MinecraftClient.getCurrentFps() + " FPS"; }
        });
        MODULES.add(new Line("ping", "Ping", 4, 20) {
            @Override String text(MinecraftClient c) {
                int ms = 0;
                try {
                    ClientPlayNetworkHandler h = c.getNetworkHandler();
                    PlayerListEntry e = h == null || c.player == null ? null : h.getPlayerListEntry(c.player.getUuid());
                    if (e != null) ms = e.getLatency();
                } catch (Throwable ignored) {}
                return ms + " ms";
            }
        });
        MODULES.add(new Line("coords", "Coordinates", 4, 36) {
            @Override String text(MinecraftClient c) {
                if (c.player == null) return "XYZ: 0 0 0";
                return "XYZ: " + (int) Math.floor(c.player.x) + " " + (int) Math.floor(c.player.y) + " " + (int) Math.floor(c.player.z);
            }
        });
        MODULES.add(new Line("cps", "CPS", 4, 52) {
            @Override String text(MinecraftClient c) { return LEFT.size() + " | " + RIGHT.size() + " CPS"; }
        });
        MODULES.add(new Module("keys", "Keystrokes", 4, 70) {
            @Override void layout(MinecraftClient c, boolean draw) {
                int k = 20, g = 2;
                w = 3 * k + 2 * g;
                h = 4 * k + 3 * g - 6;
                if (!draw) return;
                key(c, c.options.forwardKey, x + k + g, y, k, k);
                key(c, c.options.leftKey, x, y + k + g, k, k);
                key(c, c.options.backKey, x + k + g, y + k + g, k, k);
                key(c, c.options.rightKey, x + 2 * (k + g), y + k + g, k, k);
                int half = (w - g) / 2;
                box(c, "LMB", Mouse.isButtonDown(0) && c.currentScreen == null, x, y + 2 * (k + g), half, k);
                box(c, "RMB", Mouse.isButtonDown(1) && c.currentScreen == null, x + half + g, y + 2 * (k + g), w - half - g, k);
                box(c, "-----", c.options.jumpKey.isPressed(), x, y + 3 * (k + g), w, k - 6);
            }
        });
    }

    private static void key(MinecraftClient c, KeyBinding kb, int x, int y, int w, int h) {
        String n = "?";
        try { n = kb.getCode() > 0 ? Keyboard.getKeyName(kb.getCode()) : "?"; } catch (Throwable ignored) {}
        if (n == null) n = "?";
        if (n.length() > 3) n = n.substring(0, 3);
        box(c, n, kb.isPressed(), x, y, w, h);
    }

    private static void box(MinecraftClient c, String label, boolean down, int x, int y, int w, int h) {
        DrawableHelper.fill(x, y, x + w, y + h, down ? BOX_DOWN : BOX);
        TextRenderer tr = c.textRenderer;
        int tx = x + (w - tr.getStringWidth(label)) / 2;
        int ty = y + (h - 8) / 2;
        if (down) tr.draw(label, tx, ty, TEXT_DOWN); else tr.drawWithShadow(label, tx, ty, TEXT);
    }

    /** Counts mouse clicks of the last second. Called once per frame. */
    private static void countClicks(MinecraftClient c) {
        long now = System.currentTimeMillis();
        boolean l = c.currentScreen == null && Mouse.isButtonDown(0);
        boolean r = c.currentScreen == null && Mouse.isButtonDown(1);
        if (l && !leftWas) LEFT.add(now);
        if (r && !rightWas) RIGHT.add(now);
        leftWas = l; rightWas = r;
        while (!LEFT.isEmpty() && now - LEFT.peek() > 1000) LEFT.poll();
        while (!RIGHT.isEmpty() && now - RIGHT.peek() > 1000) RIGHT.poll();
    }

    /** From the game's own HUD, every frame. */
    public static void render(MinecraftClient c) {
        if (c.player == null) return;
        countClicks(c);
        if (c.options.debugEnabled || c.currentScreen instanceof HudScreen) return;
        drawAll(c);
    }

    /** Draws every module that is on, kept inside the window. */
    public static void drawAll(MinecraftClient c) {
        Window win = new Window(c);
        for (Module m : MODULES) {
            if (!m.on) continue;
            m.layout(c, false);
            m.x = Math.max(0, Math.min(m.x, win.getWidth() - m.w));
            m.y = Math.max(0, Math.min(m.y, win.getHeight() - m.h));
            m.layout(c, true);
        }
    }
}
