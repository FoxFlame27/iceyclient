package com.iceymod;

import com.iceymod.hud.HudManager;
import com.iceymod.hud.HudModule;
import com.iceymod.hud.modules.FreecamModule;
import com.iceymod.hud.modules.FreelookModule;
import com.iceymod.hud.modules.PerspectiveModule;
import com.iceymod.hud.modules.WaypointManager;
import com.iceymod.hud.modules.WaypointsModule;
import com.iceymod.hud.modules.ZoomModule;
import com.iceymod.screen.IceyModScreen;
import com.iceymod.screen.LeaderboardScreen;
import com.iceymod.screen.PanelMenuScreen;
import com.iceymod.screen.StructureMenuScreen;
import com.iceymod.screen.WaypointMenuScreen;
import com.iceymod.structure.StructureTracker;
import com.mojang.blaze3d.platform.InputConstants;
import com.iceymod.structure.BiomeTracker;
import com.iceymod.screen.BiomeMenuScreen;
import com.iceymod.chat.ChatCoordParser;
import com.iceymod.render.WaypointBeamRenderer;
import com.iceymod.render.HitboxRenderer;
import com.iceymod.compat.KeyBindingCompat;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import com.iceymod.compat.Chat;
import com.iceymod.compat.HudHook;
import com.iceymod.compat.KeyRegistrar;
import com.iceymod.compat.ScreenHook;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.resources.Identifier;
import com.iceymod.compat.Input;

public class IceyMod implements ClientModInitializer {
    public static final String MOD_ID = "iceymod";
    public static final Identifier LOGO_TEXTURE = Identifier.fromNamespaceAndPath(MOD_ID, "textures/gui/logo.png");
    public static final String KEY_CATEGORY = "key.categories.iceymod";
    /** Bumped with every release; shown in the log at start and at the bottom of the scene menu. */
    public static final String BUILD = "v1.88.1";

    private static KeyMapping menuKey;
    private static KeyMapping replyKey;
    private static KeyMapping emoteKey;
    private static boolean enterWasDown;
    private static KeyMapping zoomKey;
    private static KeyMapping perspectiveKey;
    private static KeyMapping waypointKey;
    private static KeyMapping hideHudKey;
    private static KeyMapping toggleSprintKey;
    private static KeyMapping toggleBrightKey;
    private static KeyMapping toggleTotemKey;
    private static KeyMapping freelookKey;
    private static KeyMapping copyCoordsKey;
    private static KeyMapping structureKey;
    private static KeyMapping freecamKey;
    private static KeyMapping biomeKey;
    private static KeyMapping leaderboardKey;
    private static KeyMapping autoBreakKey;
    private static KeyMapping modListKey;

    @Override
    public void onInitializeClient() {
        // Startup banner so the test log unambiguously shows which build
        // is loaded — the iceymod jar is a single 1.0.0 across versions
        // so we hardcode a build tag here that bumps every release.
        System.out.println("[IceyMod] booted (build tag: " + BUILD + ")");
        // Each setup call is independently caught so a single failure (e.g.
        // a new MC version having renamed a class one of our modules
        // references) doesn't take the whole mod down — partial Icey >
        // entirely-broken Icey.
        try { HudManager.init(); }            catch (Throwable t) { System.out.println("[IceyMod] HudManager.init failed: " + t); }
        // No Icey logo over other players' heads or in front of their names:
        // it floated far from the player and too large (removed in v1.87.10).
        try { com.iceymod.hud.SocialNoticeHud.register(); } catch (Throwable t) { System.out.println("[IceyMod] SocialNoticeHud.register failed: " + t); }
        try { com.iceymod.screen.FirstHints.register(); } catch (Throwable t) { System.out.println("[IceyMod] FirstHints.register failed: " + t); }
        try { WaypointManager.init(); }        catch (Throwable t) { System.out.println("[IceyMod] WaypointManager.init failed: " + t); }
        try { WaypointBeamRenderer.register(); } catch (Throwable t) { System.out.println("[IceyMod] WaypointBeamRenderer failed: " + t); }
        try { HitboxRenderer.register(); }     catch (Throwable t) { System.out.println("[IceyMod] HitboxRenderer failed: " + t); }
        // Health HUD now handled by the bundled HealthIndicators mod
        // (auto-installed by the launcher alongside iceymod).
        try { StructureTracker.register(); }   catch (Throwable t) { System.out.println("[IceyMod] StructureTracker failed: " + t); }
        try { BiomeTracker.register(); }       catch (Throwable t) { System.out.println("[IceyMod] BiomeTracker failed: " + t); }
        try { ChatCoordParser.register(); }    catch (Throwable t) { System.out.println("[IceyMod] ChatCoordParser failed: " + t); }

        menuKey         = registerKey("key.iceymod.menu",         InputConstants.KEY_Y);
        zoomKey         = registerKey("key.iceymod.zoom",         InputConstants.KEY_M);
        perspectiveKey  = registerKey("key.iceymod.perspective",  InputConstants.KEY_R);
        waypointKey     = registerKey("key.iceymod.waypoint",     InputConstants.KEY_B);
        hideHudKey      = registerKey("key.iceymod.hidehud",      InputConstants.KEY_H);
        // N moved to leaderboard; user can rebind autosprint via Controls if they want.
        toggleSprintKey = registerKey("key.iceymod.togglesprint", InputConstants.UNKNOWN.getValue());
        toggleBrightKey = registerKey("key.iceymod.togglebright", InputConstants.KEY_G);
        toggleTotemKey  = registerKey("key.iceymod.toggletotem",  InputConstants.KEY_T);
        freelookKey     = registerKey("key.iceymod.freelook",     InputConstants.KEY_LALT);
        copyCoordsKey   = registerKey("key.iceymod.copycoords",   InputConstants.KEY_J);
        structureKey    = registerKey("key.iceymod.structure",    InputConstants.KEY_V);
        freecamKey      = registerKey("key.iceymod.freecam",      InputConstants.KEY_F4);
        biomeKey        = registerKey("key.iceymod.biome",        InputConstants.KEY_K);
        // Fresh keybind id ("openboard" instead of "leaderboard") so MC
        // doesn't fall back to a stale `;` binding saved in older options.txt.
        // U since 1.87.23: N now switches the shaders on and off (set up by the launcher).
        leaderboardKey  = registerKey("key.iceymod.openboard",    InputConstants.KEY_U);

        autoBreakKey    = registerKey("key.iceymod.autobreak",    InputConstants.UNKNOWN.getValue());
        modListKey      = registerKey("key.iceymod.modlist",      InputConstants.UNKNOWN.getValue());

        replyKey = registerKey("key.iceymod.reply", InputConstants.KEY_O);
        emoteKey = registerKey("key.iceymod.emotes", InputConstants.KEY_Z);
        com.iceymod.emote.EmoteKey.init(emoteKey);

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            try { com.iceymod.cosmetics.CosmeticRenderer.tick(client); } catch (Throwable ignored) {}
            try { com.iceymod.emote.Emotes.tick(client); } catch (Throwable ignored) {}
            while (wasPressed(emoteKey)) {
                if (client.player != null && com.iceymod.compat.MC.screen(client) == null)
                    com.iceymod.compat.MC.setScreen(client, new com.iceymod.screen.EmoteWheelScreen(emoteKey.saveString()));
            }
            // Quick reply to the friend who wrote last (see SocialNoticeHud).
            try {
                if (replyKey != null && com.iceymod.hud.SocialNoticeHud.replyKeyName.isEmpty()) {
                    com.iceymod.hud.SocialNoticeHud.replyKeyName = replyKey.getTranslatedKeyMessage().getString().toUpperCase();
                }
            } catch (Throwable ignored) {}
            while (wasPressed(replyKey)) {
                // The friends screen: on the conversation with whoever wrote last, else on the list.
                String[] to = com.iceymod.hud.SocialNoticeHud.replyTarget();
                if (com.iceymod.compat.MC.screen(client) == null) {
                    com.iceymod.compat.MC.setScreen(client, to != null
                            ? new com.iceymod.screen.FriendsScreen(to[0], to[1]) : new com.iceymod.screen.FriendsScreen());
                }
            }
            // Enter answers a message that came in during the last half minute.
            try {
                boolean enter = com.iceymod.compat.Input.keyDown(InputConstants.KEY_RETURN);
                if (enter && !enterWasDown && client.player != null && com.iceymod.compat.MC.screen(client) == null) {
                    String[] to = com.iceymod.hud.SocialNoticeHud.freshMessage();
                    if (to != null) com.iceymod.compat.MC.setScreen(client, new com.iceymod.screen.FriendsScreen(to[0], to[1]));
                }
                enterWasDown = enter;
            } catch (Throwable ignored) {}
            while (wasPressed(menuKey)) {
                com.iceymod.screen.FirstHints.menuOpened();
                if (com.iceymod.compat.MC.screen(client) == null) {
                    // The first time: a notice that some modules are not allowed on some servers.
                    com.iceymod.compat.IceyScreen menu = com.iceymod.screen.CardMenuScreen.current();
                    com.iceymod.compat.MC.setScreen(client,
                            com.iceymod.screen.ServerRulesScreen.seen() ? menu : new com.iceymod.screen.ServerRulesScreen(menu));
                }
            }
            while (wasPressed(perspectiveKey)) {
                HudModule pm = findModule("perspective");
                if (pm instanceof PerspectiveModule) {
                    ((PerspectiveModule) pm).cyclePerspective();
                }
            }
            while (wasPressed(waypointKey)) {
                if (com.iceymod.compat.MC.screen(client) == null) {
                    com.iceymod.compat.MC.setScreen(client, new WaypointMenuScreen());
                }
            }
            while (wasPressed(structureKey)) {
                if (com.iceymod.compat.MC.screen(client) == null) {
                    com.iceymod.compat.MC.setScreen(client, new StructureMenuScreen());
                }
            }
            while (wasPressed(biomeKey)) {
                if (com.iceymod.compat.MC.screen(client) == null) {
                    com.iceymod.compat.MC.setScreen(client, new BiomeMenuScreen());
                }
            }
            while (wasPressed(leaderboardKey)) {
                // Send /leaderboard to the server so it opens the
                // server-side chest GUI (which has live data + clickable
                // category drill-down). Falls back to the client-side
                // LeaderboardScreen on vanilla servers without iceymod+
                // — the client gets "unknown command" but no harm done.
                if (client.player != null && com.iceymod.compat.MC.screen(client) == null) {
                    try {
                        client.player.connection.sendCommand("leaderboard");
                    } catch (Throwable ignored) {}
                }
            }
            while (wasPressed(freecamKey)) {
                HudModule fc = findModule("freecam");
                if (fc instanceof FreecamModule fcm) {
                    fcm.toggle(client);
                }
            }
            while (wasPressed(hideHudKey)) {
                HudManager.toggleHudVisibility();
            }
            while (wasPressed(toggleSprintKey)) {
                HudModule m = findModule("autosprint");
                if (m != null) m.toggle();
            }
            while (wasPressed(toggleBrightKey)) {
                HudModule m = findModule("fullbright");
                if (m != null) m.toggle();
            }
            while (wasPressed(modListKey)) {
                if (com.iceymod.compat.MC.screen(client) == null) com.iceymod.compat.MC.setScreen(client, new com.iceymod.screen.ModListScreen(null));
            }
            while (wasPressed(autoBreakKey)) {
                HudModule m = findModule("autobreak");
                if (m != null) {
                    m.toggle();
                    HudManager.save();
                    if (client.player != null) Chat.message(net.minecraft.network.chat.Component.literal(
                            "\u00A7b[Icey] " + (m.isEnabled() ? "\u00A7aAuto Break ON" : "\u00A77Auto Break off")), true);
                }
            }
            while (wasPressed(toggleTotemKey)) {
                HudModule m = findModule("autototem");
                if (m != null) m.toggle();
            }

            // Zoom: hold key
            HudModule zm = findModule("zoom");
            if (zm instanceof ZoomModule) {
                ((ZoomModule) zm).setZooming(isPressed(zoomKey));
            }

            // Freelook: hold key — camera rotates while character keeps facing forward
            HudModule fl = findModule("freelook");
            if (fl instanceof FreelookModule flm) {
                boolean shouldBeActive = fl.isEnabled() && isPressed(freelookKey);
                if (shouldBeActive && !FreelookModule.isActive()) {
                    flm.start(client);
                    if (client.player != null) {
                        com.iceymod.compat.Chat.message(net.minecraft.network.chat.Component.literal("§b[Icey] §aFreelook ON"), true);
                    }
                } else if (!shouldBeActive && FreelookModule.isActive()) {
                    flm.stop(client);
                    if (client.player != null) {
                        com.iceymod.compat.Chat.message(net.minecraft.network.chat.Component.literal("§b[Icey] §7Freelook off"), true);
                    }
                }
            }

            // Copy coords to clipboard on key press
            while (wasPressed(copyCoordsKey)) {
                if (client.player != null) {
                    int x = (int) Math.floor(client.player.getX());
                    int y = (int) Math.floor(client.player.getY());
                    int z = (int) Math.floor(client.player.getZ());
                    String coords = x + ", " + y + ", " + z;
                    client.keyboardHandler.setClipboard(coords);
                    com.iceymod.compat.Chat.message(
                            net.minecraft.network.chat.Component.literal("\u00A7b[Icey] \u00A7rCopied \u00A7a" + coords),
                            true); // actionBar overlay — doesn't spam chat
                }
            }

            com.iceymod.hud.ToggleKeys.tick(client);
            HudManager.tick();
            // The main menu the player chose (asked once at the first start).
            try { com.iceymod.screen.SceneMenu.onTick(client); } catch (Throwable ignored) {}
        });

        HudHook.register("hud", (g, tickDelta) -> {
            Minecraft client = Minecraft.getInstance();
            if (client.player != null && (com.iceymod.compat.MC.screen(client) == null
                    || com.iceymod.compat.MC.screen(client) instanceof net.minecraft.client.gui.screens.ChatScreen)) {
                HudManager.render(g);
            }
        });

        ScreenEvents.AFTER_INIT.register((client, screen, scaledWidth, scaledHeight) -> {
            // Title screen: no extra corner logo — the Icey Client logo is already drawn
            // in place of the vanilla MINECRAFT logo by LogoDrawerMixin.
            // What it does get: a small "Menu style" button, so the choice of main menu can be changed from here too.
            if (screen instanceof net.minecraft.client.gui.screens.TitleScreen) {
                try { com.iceymod.screen.TitleStylePill.attach(screen); } catch (Throwable ignored) {}
            }

            // Pause menu: a way to write to a friend.
            if (screen instanceof net.minecraft.client.gui.screens.PauseScreen) {
                try { com.iceymod.screen.FriendsPill.attach(screen); } catch (Throwable ignored) {}
            }

            if (screen instanceof AbstractContainerScreen) {
                ScreenHook.afterRender(screen, (ctx, mouseX, mouseY, delta) -> {
                    final net.minecraft.client.gui.screens.Screen scr = screen;
                    // Skip brewing stands — tight layout, text overlaps the window
                    if (scr instanceof net.minecraft.client.gui.screens.inventory.BrewingStandScreen) return;
                    // Skip double chests — taller window pushes the text too far down
                    if (scr instanceof net.minecraft.client.gui.screens.inventory.ContainerScreen gcs
                            && gcs.getMenu().getRowCount() == 6) return;

                    int sw = client.getWindow().getGuiScaledWidth();
                    int windowTop = (scr.height - 166) / 2;
                    int y = Math.max(2, windowTop - 14);
                    ctx.drawCenteredString(
                            client.font,
                            net.minecraft.network.chat.Component.literal(Branding.colorCode() + Branding.name()),
                            sw / 2, y,
                            0xFFFFFFFF
                    );
                });
            }
        });
    }

    private static HudModule findModule(String id) {
        for (HudModule m : HudManager.getModules()) {
            if (m.getId().equals(id)) return m;
        }
        return null;
    }

    /**
     * Register a key via the compat helper so versions that removed the
     * (String, Type, int, String) KeyBinding constructor don't crash the mod.
     * Returns null if registration fails — all call sites null-check.
     */
    private static KeyMapping registerKey(String translationKey, int code) {
        try {
            KeyMapping kb = KeyBindingCompat.create(translationKey, Input.KEYBOARD, code, KEY_CATEGORY);
            if (kb == null) return null;
            return KeyRegistrar.register(kb);
        } catch (Throwable t) {
            System.out.println("[IceyMod] Failed to register key " + translationKey + ": " + t.getMessage());
            return null;
        }
    }

    private static boolean wasPressed(KeyMapping kb) {
        if (kb == null) return false;
        try { return kb.consumeClick(); } catch (Throwable t) { return false; }
    }

    private static boolean isPressed(KeyMapping kb) {
        if (kb == null) return false;
        try { return kb.isDown(); } catch (Throwable t) { return false; }
    }
}
