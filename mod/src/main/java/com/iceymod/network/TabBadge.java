package com.iceymod.network;

import java.util.UUID;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;

/**
 * The small Icey logo after a name in the TAB player list: always after
 * your own name, and after everyone the Icey network says is playing on
 * Icey Client. It is one character of the mod's own font, so the list
 * measures and places it like any other part of the name.
 */
public final class TabBadge {
    private TabBadge() {}

    private static final Identifier FONT = Identifier.fromNamespaceAndPath("iceymod", "icons");
    private static Style style;

    /** The name to show for this entry: the given one, with the logo added when it applies. */
    public static Component decorate(PlayerInfo info, Component name) {
        if (info == null || name == null) return null;
        UUID uuid = uuidOf(info.getProfile());
        if (uuid == null) return null;
        Minecraft mc = Minecraft.getInstance();
        boolean self = mc.player != null && uuid.equals(mc.player.getUUID());
        if (!self && !IceyNetwork.isOnline(uuid)) return null;
        if (style == null) {
            style = Style.EMPTY.withFont(new net.minecraft.network.chat.FontDescription.Resource(FONT))
                    .withColor(0xFFFFFF).withItalic(false).withBold(false);
        }
        return Component.empty().append(name).append(" ").append(Component.literal("").withStyle(style));
    }

    /** GameProfile's id accessor was renamed between authlib versions; try the usual names. */
    private static UUID uuidOf(Object profile) {
        if (profile == null) return null;
        for (String n : new String[] { "id", "getId" }) {
            try {
                java.lang.reflect.Method m = profile.getClass().getMethod(n);
                if (m.getReturnType() == UUID.class && m.invoke(profile) instanceof UUID u) return u;
            } catch (ReflectiveOperationException ignored) {}
        }
        return null;
    }
}
