package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import com.iceymod.hud.settings.IntSetting;
import com.iceymod.hud.settings.ItemListSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.item.ItemStack;

/**
 * Throws away the items you chose as soon as they are in your inventory
 * (cobblestone while mining, seeds, rotten flesh...). The items are
 * picked in the module's settings. Each throw is the same inventory
 * click the game sends for Ctrl+Q on a slot, one stack at a time with a
 * pause between them.
 */
public class AutoDropModule extends HudModule {
    public final ItemListSetting items = addSetting(new ItemListSetting("items", "Items To Drop"));
    public final IntSetting delayMs = addSetting(new IntSetting("delayMs", "Delay (ms)", 150, 50, 1000, 50));
    public final BoolSetting keepHotbar = addSetting(new BoolSetting("keepHotbar", "Keep Hotbar Items", false));

    private long lastDropAt;

    public AutoDropModule() {
        super("autodrop", "Auto Drop", 0, 0);
        setEnabled(false);
    }

    @Override
    public Category getCategory() { return Category.COMBAT; }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

    public static String idOf(ItemStack stack) {
        return String.valueOf(BuiltInRegistries.ITEM.getKey(stack.getItem()));
    }

    @Override
    public void tick() {
        Minecraft client = Minecraft.getInstance();
        var player = client.player;
        if (player == null || client.gameMode == null || items.size() == 0) return;
        if (com.iceymod.compat.MC.screen(client) != null) return;
        // The same states Auto Totem stays out of: an inventory click here would not match the server.
        if (!player.isAlive() || player.tickCount < 20) return;
        if (player.isCreative() || player.isSpectator()) return;
        if (player.containerMenu != player.inventoryMenu) return;
        if (!player.inventoryMenu.getCarried().isEmpty()) return;
        long now = System.currentTimeMillis();
        if (now - lastDropAt < delayMs.get()) return;

        var inv = player.getInventory();
        for (int i = keepHotbar.get() ? 9 : 0; i < 36; i++) {
            ItemStack s = inv.getItem(i);
            if (s.isEmpty() || !items.has(idOf(s))) continue;
            try {
                com.iceymod.compat.InventoryCompat.dropStack(client, player.inventoryMenu.containerId, i < 9 ? 36 + i : i);
            } catch (Throwable ignored) {}
            lastDropAt = now;
            return;
        }
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
