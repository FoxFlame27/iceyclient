package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import net.minecraft.client.Minecraft;

/**
 * Max FPS: keeps Icey Shaders switched off while it is on. The shaders
 * are by far the largest cost in the game (measured: about four times
 * the frame rate without them), larger than every other setting
 * together. Switching this off again brings the shaders back. A shader
 * pack the player chose themselves is left alone.
 */
public class FpsMaxModule extends HudModule {
    private boolean turnedOff;
    private int wait;

    public FpsMaxModule() {
        super("fpsboost_max", "FPS: Max FPS (No Shaders)", 0, 0);
        setEnabled(false);
    }

    @Override
    public Category getCategory() { return Category.OPTIMIZATION; }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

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

    @Override
    public void setEnabled(boolean enabled) {
        boolean was = isEnabled();
        super.setEnabled(enabled);
        if (was && !enabled && turnedOff) { turnedOff = false; shaders(true); }
    }

    @Override
    public void tick() {
        Minecraft client = Minecraft.getInstance();
        if (client.level == null) return;
        if (wait-- > 0) return;
        wait = 40;
        if (shaders(false)) turnedOff = true;
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
