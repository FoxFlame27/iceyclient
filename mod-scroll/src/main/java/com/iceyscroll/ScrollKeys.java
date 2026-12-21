package com.iceyscroll;

import com.iceyscroll.mixin.GameModeInvoker;
import com.iceyscroll.mixin.KeyBindsScreenAccessor;
import com.iceyscroll.mixin.KeyMappingAccessor;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.options.controls.KeyBindsScreen;
import java.lang.ref.WeakReference;

/**
 * Scroll Up and Scroll Down as keys.
 *
 * The game has no key for the wheel, so the two directions borrow two
 * mouse button numbers no real mouse has. That makes them ordinary keys
 * to the rest of the game: they can be bound to any action in Options >
 * Controls > Key Binds, show up there by name, and are saved in
 * options.txt like any other binding.
 *
 * A direction with nothing bound to it keeps switching hotbar slots.
 */
public final class ScrollKeys {
    public static final InputConstants.Key UP = InputConstants.Type.MOUSE.getOrCreate(100);
    public static final InputConstants.Key DOWN = InputConstants.Type.MOUSE.getOrCreate(101);

    /** How many ticks a notch counts as the key being held down. */
    private static final int HOLD_TICKS = 2;
    /** Most presses one wheel movement can be (a fast spin reports several notches at once). */
    private static final int MAX_PRESSES = 8;
    /** Small steps closer together than this are one swipe. */
    private static final long SWIPE_GAP_NANOS = 30_000_000L;

    private static WeakReference<KeyBindsScreen> bindScreen = new WeakReference<>(null);
    // Trackpads scroll in small fractions; a press happens per whole notch.
    private static double carry;
    private static InputConstants.Key lastKey;
    private static long lastPress;
    private static InputConstants.Key held;
    private static int heldFor;

    private ScrollKeys() {}

    public static String nameOf(InputConstants.Key key) {
        return key == UP ? "Scroll Up" : key == DOWN ? "Scroll Down" : null;
    }

    public static void onBindScreenOpened(KeyBindsScreen screen) {
        bindScreen = new WeakReference<>(screen);
    }

    /** Called for every wheel movement. Returns true when it was used up here. */
    public static boolean onScroll(double amount) {
        if (amount == 0) return false;
        Minecraft mc = Minecraft.getInstance();
        InputConstants.Key key = amount > 0 ? UP : DOWN;

        if (!mc.mouseHandler.isMouseGrabbed()) {
            // A screen is open. If it is the key binds screen and it is
            // waiting for a key, the wheel is that key.
            KeyBindsScreen screen = bindScreen.get();
            if (screen == null || screen.selectedKey == null) return false;
            screen.selectedKey.setKey(key);
            screen.selectedKey = null;
            ((KeyBindsScreenAccessor) screen).iceyscroll$list().resetMappingAndUpdateButtons();
            mc.options.save();
            return true;
        }

        if (mc.player == null || !isBound(mc, key)) return false;

        // Every movement of the wheel is a press. A mouse wheel on some
        // systems reports a slow notch as a fraction (0.1 on a Mac), and
        // waiting for those to add up to 1 made the key feel late. Only a
        // quick run of small steps in one direction (a trackpad swipe) is
        // still added up, so a swipe isn't dozens of presses.
        long now = System.nanoTime();
        double size = Math.abs(amount);
        boolean sameWay = key == lastKey;
        int presses;
        if (size >= 1) {
            presses = Math.min(MAX_PRESSES, (int) Math.round(size));
            carry = 0;
        } else if (!sameWay || now - lastPress > SWIPE_GAP_NANOS) {
            presses = 1;
            carry = 0;
        } else {
            carry += size;
            presses = (int) carry;
            carry -= presses;
        }
        lastKey = key;
        if (presses == 0) return true;
        lastPress = now;

        boolean viaTick = false;
        for (int i = 0; i < presses; i++) viaTick |= press(mc, key, i == 0);
        if (viaTick) {
            // Let go of the other direction first, so the two never overlap.
            if (held != null && held != key) KeyMapping.set(held, false);
            KeyMapping.set(key, true);
            held = key;
            heldFor = 0;
        }
        return true;
    }

    /**
     * One press of a scroll key. Dropping and hotbar slots are done right
     * here, in the order the wheel moved, instead of on the game's next
     * tick: up to 50 ms sooner, and "drop, then slot 1" can no longer run
     * the other way round when both land in one tick. Every other action
     * is left to the game as a normal key press. Returns true if any was.
     */
    private static boolean press(Minecraft mc, InputConstants.Key key, boolean first) {
        boolean viaTick = false;
        boolean direct = mc.gameMode != null && !mc.player.isSpectator()
                && !mc.options.keySaveHotbarActivator.isDown() && !mc.options.keyLoadHotbarActivator.isDown();
        for (KeyMapping mapping : mc.options.keyMappings) {
            KeyMappingAccessor access = (KeyMappingAccessor) mapping;
            if (!key.equals(access.iceyscroll$key())) continue;
            int slot = direct ? hotbarSlot(mc, mapping) : -1;
            if (direct && mapping == mc.options.keyDrop) {
                Drop.one(mc);
            } else if (slot >= 0) {
                if (first) {
                    mc.player.getInventory().setSelectedSlot(slot);
                    ((GameModeInvoker) mc.gameMode).iceyscroll$sendSelectedSlot();
                }
            } else {
                access.iceyscroll$setClicks(access.iceyscroll$clicks() + 1);
                viaTick = true;
            }
        }
        return viaTick;
    }

    private static int hotbarSlot(Minecraft mc, KeyMapping mapping) {
        KeyMapping[] slots = mc.options.keyHotbarSlots;
        for (int i = 0; i < slots.length; i++) if (slots[i] == mapping) return i;
        return -1;
    }

    public static void tick() {
        if (held == null) return;
        if (++heldFor < HOLD_TICKS) return;
        KeyMapping.set(held, false);
        held = null;
    }

    private static boolean isBound(Minecraft mc, InputConstants.Key key) {
        for (KeyMapping mapping : mc.options.keyMappings) {
            if (key.equals(((KeyMappingAccessor) mapping).iceyscroll$key())) return true;
        }
        return false;
    }
}
