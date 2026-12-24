package com.iceymod.emote;

import com.iceymod.menu.MenuBridge;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;

/**
 * The key of the emote wheel. It is an ordinary key bind, so the game's own
 * Controls page changes it too; it can also be chosen on the Emotes page, here
 * and in the launcher, which gives every installation the same one.
 */
public final class EmoteKey {
    private EmoteKey() {}

    private static KeyMapping map;
    private static String known;             // the key as last seen here, to notice a change in Controls
    private static String asked;             // the key the launcher's file named last

    public static void init(KeyMapping k) { map = k; }

    /** "key.keyboard.z" */
    public static String name() { return map == null ? "key.keyboard.z" : map.saveString(); }
    /** What to show: "Z". */
    public static String label() { return map == null || map.isUnbound() ? "None" : map.getTranslatedKeyMessage().getString().toUpperCase(); }

    public static void set(String name) {
        if (map == null) return;
        try {
            map.setKey(InputConstants.getKey(name));
            KeyMapping.resetMapping();
            Minecraft.getInstance().options.save();
        } catch (Throwable t) { System.out.println("[IceyMod] emote key not set: " + t); }
    }

    /** Another action on the same key, or null. */
    public static String shared() {
        if (map == null || map.isUnbound()) return null;
        for (KeyMapping k : Minecraft.getInstance().options.keyMappings)
            if (k != map && k.saveString().equals(map.saveString())) return net.minecraft.network.chat.Component.translatable(k.getName()).getString();
        return null;
    }

    /** Once in a while: a key chosen in the launcher is taken over, one chosen in the game is passed on. */
    static void tick() {
        if (map == null) return;
        String[] unused = Emotes.wheel();                  // reads the file again when it changed
        String want = Emotes.fileKey;
        if (want != null && !want.equals(asked)) {
            asked = want;
            if (!want.equals(name())) set(want);
            known = name();
            return;
        }
        String now = name();
        if (known == null && now.equals("key.keyboard.z")) known = now;
        if (now.equals(known)) return;
        known = asked = now;
        Emotes.save();
    }
}
