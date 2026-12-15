package com.iceymod.screen;

import com.iceymod.compat.Gfx;
import com.iceymod.compat.IceyScreen;
import com.iceymod.compat.MC;
import java.nio.file.Files;
import java.nio.file.Path;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.gui.components.Button;
import net.minecraft.network.chat.Component;

/**
 * Shown once, the first time the mod menu is opened: some modules are
 * not allowed on some servers. After "I understand" it is not shown
 * again (a marker file in the config folder remembers that).
 */
public class ServerRulesScreen extends IceyScreen {
    private static final String MARKER = "iceymod-server-rules-seen";
    private static final String[] LINES = {
        "Some mods in this menu can get you banned on servers.",
        "",
        "Automatic ones such as Auto Break, Parkour, Auto Totem",
        "and Safe Walk are not allowed on many servers,",
        "and their anti-cheat can kick or ban you for using them.",
        "",
        "Check a server's rules before you switch them on there.",
        "What you switch on, and where, is your own responsibility.",
    };
    private static Boolean seen;

    private final IceyScreen next;

    public ServerRulesScreen(IceyScreen next) {
        super(Component.literal("Before you start"));
        this.next = next;
    }

    private static Path marker() { return FabricLoader.getInstance().getConfigDir().resolve(MARKER); }

    /** True once the player has confirmed the notice (on this installation). */
    public static boolean seen() {
        if (seen == null) {
            try { seen = Files.exists(marker()); } catch (Throwable t) { seen = true; }
        }
        return seen;
    }

    private static void markSeen() {
        seen = true;
        try { Files.writeString(marker(), "1"); } catch (Throwable ignored) {}
    }

    @Override
    protected void init() {
        int y = this.height / 2 + LINES.length * 6 + 14;
        addRenderableWidget(Button.builder(Component.literal("I understand"), b -> {
            markSeen();
            MC.setScreen(minecraft, next);
        }).bounds(this.width / 2 - 75, y, 150, 20).build());
    }

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        int cx = this.width / 2, top = this.height / 2 - LINES.length * 6 - 26;
        g.fill(cx - 190, top - 16, cx + 190, top + LINES.length * 12 + 78, 0xE60E1424);
        g.fill(cx - 190, top - 16, cx + 190, top - 14, 0xFFFFB13D);
        g.drawCenteredString(this.font, "§lBefore you start", cx, top, 0xFFFFB13D);
        for (int i = 0; i < LINES.length; i++)
            g.drawCenteredString(this.font, LINES[i], cx, top + 20 + i * 12, i == 0 ? 0xFFFFFFFF : 0xFFC9D3E2);
        superRender(g, mouseX, mouseY, delta);
    }
}
