package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import java.util.Map;
import java.util.WeakHashMap;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.core.component.DataComponents;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/**
 * Shield status for shield PvP, drawn on the shield itself: the shield
 * another player holds gets a see-through green tint while it can block and a
 * red one while it is disabled (the five seconds after an axe hit).
 *
 * Nothing is sent to the server and no item changes: the renderer is
 * handed a copy of the shield that uses the mod's own one-colour shield
 * model (see LivingEntityShieldMixin).
 * A disabled shield is noticed by the shield-break sound the server
 * sends (see ShieldBreakSoundMixin), since the game does not tell the
 * client about other players' cooldowns.
 */
public class ShieldModule extends HudModule {
    private static final long DISABLED_MS = 5000;
    private static ShieldModule instance;
    private static final Identifier MODEL_READY = Identifier.fromNamespaceAndPath("iceymod", "shield_ready");
    private static final Identifier MODEL_DISABLED = Identifier.fromNamespaceAndPath("iceymod", "shield_disabled");

    /** Entity id of a player to the time their shield works again. */
    private static final Map<Integer, Long> disabledUntil = new ConcurrentHashMap<>();
    /** Coloured copies, per real shield stack: [0] ready, [1] disabled. */
    private static final Map<ItemStack, ItemStack[]> copies = new WeakHashMap<>();

    public final BoolSetting ownShield = addSetting(new BoolSetting("ownShield", "Own Shield Too (3rd person)", false));
    public final BoolSetting onlyBlocking = addSetting(new BoolSetting("onlyBlocking", "Green Only While Blocking", false));

    public ShieldModule() {
        super("shield", "Shield Status", 0, 0);
        setEnabled(false);
        instance = this;
    }

    @Override
    public Category getCategory() { return Category.COMBAT; }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}

    /** A shield-break sound was heard at this spot: the nearest shield holder is disabled. */
    public static void onShieldBreakSound(double x, double y, double z) {
        ShieldModule m = instance;
        if (m == null || !m.isEnabled()) return;
        Minecraft client = Minecraft.getInstance();
        client.execute(() -> {
            if (client.level == null) return;
            Player best = null;
            double bestD = 3.0 * 3.0;
            for (Player p : client.level.players()) {
                if (p == client.player) continue;
                if (!p.getMainHandItem().is(Items.SHIELD) && !p.getOffhandItem().is(Items.SHIELD)) continue;
                double d = p.distanceToSqr(x, y, z);
                if (d < bestD) { bestD = d; best = p; }
            }
            if (best != null) disabledUntil.put(best.getId(), System.currentTimeMillis() + DISABLED_MS);
        });
    }

    /** The stack to draw in place of {@code stack}, or null to leave it alone. */
    public static ItemStack tinted(LivingEntity entity, ItemStack stack) {
        ShieldModule m = instance;
        if (m == null || !m.isEnabled() || stack == null || !stack.is(Items.SHIELD)) return null;
        if (!(entity instanceof Player p)) return null;
        Minecraft client = Minecraft.getInstance();
        boolean disabled;
        if (p == client.player) {
            if (!m.ownShield.get()) return null;
            disabled = client.player.getCooldowns().isOnCooldown(stack);
        } else {
            Long until = disabledUntil.get(p.getId());
            disabled = until != null && until > System.currentTimeMillis();
            if (until != null && !disabled) disabledUntil.remove(p.getId());
        }
        if (!disabled && m.onlyBlocking.get() && !p.isBlocking()) return null;
        ItemStack[] pair = copies.computeIfAbsent(stack, s -> new ItemStack[2]);
        int i = disabled ? 1 : 0;
        if (pair[i] == null) {
            ItemStack c = stack.copy();
            // The real shield with a see-through colour laid over every side
            // (assets/iceymod/items/shield_ready.json and shield_disabled.json).
            c.set(DataComponents.ITEM_MODEL, disabled ? MODEL_DISABLED : MODEL_READY);
            pair[i] = c;
        }
        return pair[i];
    }
}
