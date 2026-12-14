package com.iceymod.hud.modules;

import com.iceymod.compat.Gfx;
import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import com.iceymod.hud.settings.ColorSetting;
import com.iceymod.hud.settings.IntSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/**
 * Shield status for shield PvP: the shield you hold, tinted green while
 * it can block and red while it is on cooldown (after an axe hit), with
 * a bar that fills back up as the cooldown runs out.
 */
public class ShieldModule extends HudModule {
    private static final int ICON = 16;
    private static final int PAD = 2;

    public final ColorSetting readyColor = addSetting(new ColorSetting("readyColor", "Ready Color", 0xFF4ADE80));
    public final ColorSetting cooldownColor = addSetting(new ColorSetting("cooldownColor", "Cooldown Color", 0xFFF87171));
    public final IntSetting tint = addSetting(new IntSetting("tint", "Tint Strength", 35, 10, 80, 5));
    public final BoolSetting showBar = addSetting(new BoolSetting("showBar", "Cooldown Bar", true));
    public final BoolSetting showText = addSetting(new BoolSetting("showText", "Text", true));

    public ShieldModule() {
        super("shield", "Shield", 5, 120);
        setEnabled(false);
        this.width = ICON + PAD * 2;
        this.height = ICON + PAD * 2;
    }

    @Override
    public Category getCategory() { return Category.COMBAT; }

    @Override
    public String getText(Minecraft client) { return null; }

    private static ItemStack findShield(Minecraft client) {
        ItemStack off = client.player.getOffhandItem();
        if (off.is(Items.SHIELD)) return off;
        ItemStack main = client.player.getMainHandItem();
        if (main.is(Items.SHIELD)) return main;
        return ItemStack.EMPTY;
    }

    @Override
    public void render(Gfx context, Minecraft client) {
        if (!isEnabled() || client.player == null) return;
        ItemStack shield = findShield(client);
        if (shield.isEmpty()) return;

        float cd = client.player.getCooldowns().getCooldownPercent(shield, 0f);
        boolean ready = cd <= 0f;
        int rgb = (ready ? readyColor.get() : cooldownColor.get()) & 0xFFFFFF;
        int alpha = Math.round(tint.get() * 2.55f);

        int x = getX(), y = getY();
        int box = ICON + PAD * 2;
        String label = showText.get() ? (ready ? "Ready" : Math.round(cd * 100f) + "%") : null;
        int labelW = label == null ? 0 : client.font.width(label) + 4;
        this.width = box + labelW;
        this.height = box;

        // Coloured plate behind the shield, the shield, then the same colour
        // laid over it so the shield itself reads green or red.
        context.fill(x, y, x + box, y + box, (Math.min(255, alpha + 60) << 24) | rgb);
        context.renderItem(shield, x + PAD, y + PAD);
        context.nextStratum();
        context.fill(x + PAD, y + PAD, x + PAD + ICON, y + PAD + ICON, (alpha << 24) | rgb);

        if (showBar.get() && !ready) {
            // Fills up as the shield comes back.
            int w = Math.round(box * (1f - cd));
            context.fill(x, y + box - 2, x + box, y + box, 0xAA000000);
            context.fill(x, y + box - 2, x + w, y + box, 0xFF000000 | rgb);
        }
        if (label != null) {
            context.drawString(client.font, label, x + box + 3, y + (box - 8) / 2, 0xFF000000 | rgb, true);
        }
    }
}
