package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.phys.HitResult;

/**
 * Keeps breaking whatever block you look at, as if the attack button
 * were held down: it holds that button for you while a block is under
 * the crosshair. Nothing is broken that you could not break by hand,
 * and never faster.
 */
public class AutoBreakModule extends HudModule {
    public final BoolSetting saveTool = addSetting(new BoolSetting("saveTool", "Stop Before Tool Breaks", true));
    public final BoolSetting onlySneaking = addSetting(new BoolSetting("onlySneaking", "Only While Sneaking", false));

    private boolean holding;
    /**
     * The game ignores a held attack button after a screen was open until it has seen the button up once
     * (so a click that closes a menu does not hit anything). Before holding, the button is let go for one tick.
     */
    private boolean gap = true;

    public AutoBreakModule() {
        super("autobreak", "Auto Break", 0, 0);
        setEnabled(false);
    }

    @Override
    public Category getCategory() { return Category.COMBAT; }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

    @Override
    public void setEnabled(boolean enabled) {
        if (!enabled) release();
        super.setEnabled(enabled);
    }

    private void release() {
        if (!holding) return;
        holding = false;
        try {
            Minecraft client = Minecraft.getInstance();
            if (client != null && client.options != null) {
                client.options.keyAttack.setDown(com.iceymod.compat.Input.mouseDown(InputConstants.MOUSE_BUTTON_LEFT));
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void tick() {
        Minecraft client = Minecraft.getInstance();
        var player = client.player;
        boolean want = player != null && client.options != null && com.iceymod.compat.MC.screen(client) == null
                && player.isAlive() && !player.isSpectator()
                && client.hitResult != null && client.hitResult.getType() == HitResult.Type.BLOCK
                && (!onlySneaking.get() || player.isShiftKeyDown());
        if (want && saveTool.get()) {
            ItemStack tool = player.getMainHandItem();
            if (tool.isDamageableItem() && tool.getMaxDamage() - tool.getDamageValue() <= 2) want = false;
        }
        if (!want) { release(); gap = true; return; }
        if (gap) {
            gap = false;
            client.options.keyAttack.setDown(false);
            return;
        }
        client.options.keyAttack.setDown(true);
        holding = true;
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
