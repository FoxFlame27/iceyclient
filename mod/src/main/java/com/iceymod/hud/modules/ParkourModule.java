package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.phys.AABB;

/**
 * Jumps for you at the last moment when you run off the edge of a block,
 * so every parkour jump gets the full distance.
 */
public class ParkourModule extends HudModule {
    public final BoolSetting sprintOnly = addSetting(new BoolSetting("sprintOnly", "Only While Sprinting", false));

    public ParkourModule() {
        super("parkour", "Parkour", 0, 0);
        setEnabled(false);
    }

    @Override
    public Category getCategory() { return Category.COMBAT; }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

    @Override
    public void tick() {
        Minecraft client = Minecraft.getInstance();
        if (client.player == null || client.level == null) return;
        var p = client.player;
        if (!p.onGround() || client.options.keyJump.isDown()) return;
        if (p.isShiftKeyDown() || client.options.keyShift.isDown()) return;
        if (p.isInWater() || p.isPassenger() || p.getAbilities().flying) return;
        if (sprintOnly.get() && !p.isSprinting()) return;
        // Only while you are walking somewhere yourself.
        if (!client.options.keyUp.isDown() && !client.options.keyDown.isDown()
                && !client.options.keyLeft.isDown() && !client.options.keyRight.isDown()) return;

        // Still on the ground, but nothing under the feet any more: this is
        // the last tick before falling, the best moment to jump.
        AABB under = p.getBoundingBox().move(0, -0.5, 0).inflate(-0.001, 0, -0.001);
        if (!client.level.noCollision(p, under)) return;
        p.jumpFromGround();
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
