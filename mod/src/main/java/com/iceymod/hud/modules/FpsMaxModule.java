package com.iceymod.hud.modules;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import com.iceymod.hud.settings.IntSetting;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.client.Minecraft;

/**
 * Max FPS: one switch for the settings that cost the most frames.
 *
 * While it is on: Icey Shaders are switched off once, and may be switched back on (about four times the frame rate
 * without them), VSync is off (with it the game never draws faster than
 * the screen refreshes), and the view and simulation distance are capped
 * (they are never raised). What was set before is remembered in
 * config/iceymod-maxfps.json and put back when this is switched off.
 * A shader pack the player chose themselves is left alone.
 */
public class FpsMaxModule extends HudModule {
    public final BoolSetting noShaders = addSetting(new BoolSetting("noShaders", "Icey Shaders Off", true));
    public final BoolSetting noVsync = addSetting(new BoolSetting("noVsync", "VSync Off", true));
    public final IntSetting view = addSetting(new IntSetting("view", "View Distance At Most", 12, 4, 32));
    public final IntSetting sim = addSetting(new IntSetting("sim", "Simulation Distance At Most", 8, 5, 32));

    private Boolean lastNoShaders;
    private int wait;

    public FpsMaxModule() {
        super("fpsboost_max", "FPS: Max FPS", 0, 0);
        setEnabled(false);
    }

    @Override
    public Category getCategory() { return Category.OPTIMIZATION; }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

    private static Path file() { return net.fabricmc.loader.api.FabricLoader.getInstance().getConfigDir().resolve("iceymod-maxfps.json"); }

    /** Icey Shaders on or off through Iris; false when there is no Iris or another pack is chosen. */
    private static boolean shaders(boolean on) {
        try {
            Object pack = Class.forName("net.irisshaders.iris.Iris").getMethod("getCurrentPackName").invoke(null);
            if (!"IceyShaders".equals(pack)) return false;
            Object api = Class.forName("net.irisshaders.iris.api.v0.IrisApi").getMethod("getInstance").invoke(null);
            boolean inUse = Boolean.TRUE.equals(api.getClass().getMethod("isShaderPackInUse").invoke(api));
            if (inUse == on) return false;
            Object config = api.getClass().getMethod("getConfig").invoke(api);
            config.getClass().getMethod("setShadersEnabledAndApply", boolean.class).invoke(config, on);
            return true;
        } catch (Throwable noIris) {
            return false;
        }
    }

    private JsonObject before() {
        try { return JsonParser.parseString(Files.readString(file(), StandardCharsets.UTF_8)).getAsJsonObject(); }
        catch (Throwable none) { return null; }
    }

    /** Lowers the game's settings; what they were is written down the first time. */
    private void apply(Minecraft client) {
        try {
            var o = client.options;
            JsonObject was = before();
            boolean fresh = was == null;
            if (fresh) {
                was = new JsonObject();
                was.addProperty("vsync", o.enableVsync().get());
                was.addProperty("view", o.renderDistance().get());
                was.addProperty("sim", o.simulationDistance().get());
                // Shaders are switched off once, here. Switched back on by the
                // player later, they stay on: this never fights that choice.
                was.addProperty("shaders", noShaders.get() && shaders(false));
                Files.writeString(file(), was.toString(), StandardCharsets.UTF_8);
            }
            boolean changed = false;
            if (noVsync.get() && o.enableVsync().get()) { o.enableVsync().set(false); changed = true; }
            if (o.renderDistance().get() > view.get()) { o.renderDistance().set(view.get()); changed = true; }
            if (o.simulationDistance().get() > sim.get()) { o.simulationDistance().set(sim.get()); changed = true; }
            if (changed) o.save();
        } catch (Throwable ignored) {}
    }

    /** Puts back what was written down, where this module's value is still in place. */
    private void restore(Minecraft client) {
        try {
            JsonObject was = before();
            if (was == null) return;
            var o = client.options;
            if (was.has("shaders") && was.get("shaders").getAsBoolean()) shaders(true);
            if (was.get("vsync").getAsBoolean() && noVsync.get()) o.enableVsync().set(true);
            if (o.renderDistance().get() < was.get("view").getAsInt()) o.renderDistance().set(was.get("view").getAsInt());
            if (o.simulationDistance().get() < was.get("sim").getAsInt()) o.simulationDistance().set(was.get("sim").getAsInt());
            o.save();
            Files.deleteIfExists(file());
        } catch (Throwable ignored) {}
    }

    @Override
    public void setEnabled(boolean enabled) {
        boolean was = isEnabled();
        super.setEnabled(enabled);
        if (was && !enabled) {
            Minecraft client = Minecraft.getInstance();
            if (client != null && client.options != null) restore(client);
        }
    }

    @Override
    public void tick() {
        Minecraft client = Minecraft.getInstance();
        if (client.level == null) return;
        if (wait-- > 0) return;
        wait = 40;
        // The setting switched on later: once more, then left alone again
        boolean ns = noShaders.get();
        if (lastNoShaders != null && !lastNoShaders && ns && shaders(false)) {
            try {
                JsonObject was = before();
                if (was != null) { was.addProperty("shaders", true); Files.writeString(file(), was.toString(), StandardCharsets.UTF_8); }
            } catch (Throwable ignored) {}
        }
        lastNoShaders = ns;
        apply(client);
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
