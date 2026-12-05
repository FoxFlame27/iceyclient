package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import java.util.Map;
import java.util.WeakHashMap;
import net.minecraft.client.Minecraft;

/**
 * Dropped items lie flat on the ground instead of floating and spinning,
 * and tumble while they fall. Only how they are drawn changes (see
 * ItemEntityRendererMixin); where an item is and how it is picked up
 * stay the game's.
 */
public class ItemPhysicsModule extends HudModule {
    public static ItemPhysicsModule INSTANCE;
    public final BoolSetting tumble = addSetting(new BoolSetting("tumble", "Tumble While Falling", true));

    /** What the renderer needs per drawn item: {yaw, pitch (radians), 1 = lies on the ground}. Keyed by its render state. */
    public static final Map<Object, float[]> POSE = new WeakHashMap<>();

    public ItemPhysicsModule() {
        super("itemphysics", "Item Physics", 0, 0);
        setEnabled(false);
        INSTANCE = this;
    }

    public static boolean on() { return INSTANCE != null && INSTANCE.isEnabled(); }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
