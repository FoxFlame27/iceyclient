package com.iceymod.hud;

import com.iceymod.compat.Input;
import com.mojang.blaze3d.platform.InputConstants;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.client.Minecraft;

/**
 * A key of the player's choice per module that switches it on and off.
 *
 * <p>The key is kept by its name ("key.keyboard.g"), as the game's own
 * options do, because the number behind a key is not the same in every
 * version of the game.
 */
public final class ToggleKeys {
    private ToggleKeys() {}

    /** The keys that can be chosen. Escape is left out: it takes the key away again. */
    private static final int[] KEYS = {
        InputConstants.KEY_A, InputConstants.KEY_B, InputConstants.KEY_C, InputConstants.KEY_D, InputConstants.KEY_E,
        InputConstants.KEY_F, InputConstants.KEY_G, InputConstants.KEY_H, InputConstants.KEY_I, InputConstants.KEY_J,
        InputConstants.KEY_K, InputConstants.KEY_L, InputConstants.KEY_M, InputConstants.KEY_N, InputConstants.KEY_O,
        InputConstants.KEY_P, InputConstants.KEY_Q, InputConstants.KEY_R, InputConstants.KEY_S, InputConstants.KEY_T,
        InputConstants.KEY_U, InputConstants.KEY_V, InputConstants.KEY_W, InputConstants.KEY_X, InputConstants.KEY_Y,
        InputConstants.KEY_Z,
        InputConstants.KEY_0, InputConstants.KEY_1, InputConstants.KEY_2, InputConstants.KEY_3, InputConstants.KEY_4,
        InputConstants.KEY_5, InputConstants.KEY_6, InputConstants.KEY_7, InputConstants.KEY_8, InputConstants.KEY_9,
        InputConstants.KEY_F1, InputConstants.KEY_F2, InputConstants.KEY_F3, InputConstants.KEY_F4, InputConstants.KEY_F5,
        InputConstants.KEY_F6, InputConstants.KEY_F7, InputConstants.KEY_F8, InputConstants.KEY_F9, InputConstants.KEY_F10,
        InputConstants.KEY_F11, InputConstants.KEY_F12,
        InputConstants.KEY_UP, InputConstants.KEY_DOWN, InputConstants.KEY_LEFT, InputConstants.KEY_RIGHT,
        InputConstants.KEY_SPACE, InputConstants.KEY_TAB, InputConstants.KEY_RETURN, InputConstants.KEY_BACKSPACE,
        InputConstants.KEY_INSERT, InputConstants.KEY_DELETE, InputConstants.KEY_HOME, InputConstants.KEY_END,
        InputConstants.KEY_PAGEUP, InputConstants.KEY_PAGEDOWN,
        InputConstants.KEY_LSHIFT, InputConstants.KEY_RSHIFT, InputConstants.KEY_LCONTROL, InputConstants.KEY_RCONTROL,
        InputConstants.KEY_LALT, InputConstants.KEY_RALT,
        InputConstants.KEY_COMMA, InputConstants.KEY_PERIOD, InputConstants.KEY_SLASH, InputConstants.KEY_SEMICOLON,
        InputConstants.KEY_APOSTROPHE, InputConstants.KEY_LBRACKET, InputConstants.KEY_RBRACKET, InputConstants.KEY_BACKSLASH,
        InputConstants.KEY_MINUS, InputConstants.KEY_EQUALS, InputConstants.KEY_GRAVE,
        InputConstants.KEY_NUMPAD0, InputConstants.KEY_NUMPAD1, InputConstants.KEY_NUMPAD2, InputConstants.KEY_NUMPAD3,
        InputConstants.KEY_NUMPAD4, InputConstants.KEY_NUMPAD5, InputConstants.KEY_NUMPAD6, InputConstants.KEY_NUMPAD7,
        InputConstants.KEY_NUMPAD8, InputConstants.KEY_NUMPAD9,
    };

    private static final Map<String, Integer> codeOf = new HashMap<>();
    private static final Map<String, Boolean> heldInGame = new HashMap<>();
    private static final boolean[] heldInMenu = new boolean[KEYS.length];

    /** The number of the key with this name here, or -1. */
    public static int code(String name) {
        if (name == null || name.isEmpty()) return -1;
        Integer c = codeOf.get(name);
        if (c == null) {
            try { c = InputConstants.getKey(name).getValue(); } catch (Throwable t) { c = -1; }
            codeOf.put(name, c);
        }
        return c;
    }

    /** What to show for the key with this name. */
    public static String label(String name) {
        if (name == null || name.isEmpty()) return "None";
        try { return InputConstants.getKey(name).getDisplayName().getString(); } catch (Throwable t) { return "None"; }
    }

    /** Start waiting for a key: the ones held right now do not count. */
    public static void listen() {
        for (int i = 0; i < KEYS.length; i++) heldInMenu[i] = Input.keyDown(KEYS[i]);
    }

    /** The name of the key that went down since the last look, or null. */
    public static String pressed() {
        String hit = null;
        for (int i = 0; i < KEYS.length; i++) {
            boolean d = Input.keyDown(KEYS[i]);
            if (d && !heldInMenu[i] && hit == null) {
                try { hit = Input.KEYBOARD.getOrCreate(KEYS[i]).getName(); } catch (Throwable ignored) {}
            }
            heldInMenu[i] = d;
        }
        return hit;
    }

    /** Once per game tick: switch the modules whose key went down. Only while playing, not in a menu or the chat. */
    public static void tick(Minecraft client) {
        boolean playing = client != null && client.player != null && com.iceymod.compat.MC.screen(client) == null;
        boolean changed = false;
        for (HudModule m : HudManager.getModules()) {
            int code = code(m.getToggleKey());
            if (code < 0) continue;
            boolean d = Input.keyDown(code);
            Boolean was = heldInGame.put(m.getId(), d);
            if (!playing || !d || Boolean.TRUE.equals(was)) continue;
            m.toggle();
            changed = true;
            try {
                com.iceymod.compat.Chat.message(net.minecraft.network.chat.Component.literal(
                        "§b[Icey] §r" + m.getName() + (m.isEnabled() ? " §aon" : " §coff")), true);
            } catch (Throwable ignored) {}
        }
        if (changed) HudManager.save();
    }
}
