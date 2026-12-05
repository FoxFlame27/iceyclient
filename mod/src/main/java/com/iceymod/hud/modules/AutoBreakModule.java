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
 * the crosshair. With a list of blocks it breaks only those, and can
 * turn the view to the nearest one in reach. Nothing is broken that you
 * could not break by hand, never faster, and never without looking at it.
 */
public class AutoBreakModule extends HudModule {
    public final com.iceymod.hud.settings.ItemListSetting blocks = addSetting(new com.iceymod.hud.settings.ItemListSetting("blocks", "Only These Blocks"));
    public final BoolSetting seek = addSetting(new BoolSetting("seek", "Turn To Them In Reach", true));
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
        // With a list of blocks: only those are broken, and (if asked) the view turns to the nearest one in reach.
        if (want && blocks.size() > 0 && !listed(client, ((net.minecraft.world.phys.BlockHitResult) client.hitResult).getBlockPos())) want = false;
        if (!want && blocks.size() > 0 && seek.get() && player != null && client.level != null && com.iceymod.compat.MC.screen(client) == null
                && player.isAlive() && !player.isSpectator() && (!onlySneaking.get() || player.isShiftKeyDown())) turnToNearest(client);
        if (!want) { release(); gap = true; return; }
        if (gap) {
            gap = false;
            client.options.keyAttack.setDown(false);
            return;
        }
        client.options.keyAttack.setDown(true);
        holding = true;
    }

    private boolean listed(Minecraft client, net.minecraft.core.BlockPos pos) {
        try {
            var state = client.level.getBlockState(pos);
            if (state.isAir()) return false;
            return blocks.has(String.valueOf(net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(state.getBlock().asItem())));
        } catch (Throwable t) { return false; }
    }

    private net.minecraft.core.BlockPos target;
    private int scanIn;

    /**
     * Looks for the nearest listed block the player could break from where they stand (in reach, nothing in
     * the way) and turns the view towards it a bit each tick. Breaking it is then the same as for any block
     * under the crosshair: one block at a time, at the speed of the tool in hand.
     */
    private void turnToNearest(Minecraft client) {
        var player = client.player;
        var eye = player.getEyePosition();
        if (target != null && (!listed(client, target) || eye.distanceTo(net.minecraft.world.phys.Vec3.atCenterOf(target)) > 4.4)) target = null;
        if (target == null) {
            if (scanIn-- > 0) return;
            scanIn = 4;
            double best = 1e9;
            var base = net.minecraft.core.BlockPos.containing(eye);
            for (int dx = -4; dx <= 4; dx++) for (int dy = -4; dy <= 4; dy++) for (int dz = -4; dz <= 4; dz++) {
                var pos = base.offset(dx, dy, dz);
                var mid = net.minecraft.world.phys.Vec3.atCenterOf(pos);
                double d = eye.distanceTo(mid);
                if (d > 4.3 || d >= best || !listed(client, pos)) continue;
                var hit = client.level.clip(new net.minecraft.world.level.ClipContext(eye, mid,
                        net.minecraft.world.level.ClipContext.Block.OUTLINE, net.minecraft.world.level.ClipContext.Fluid.NONE, player));
                if (hit.getType() != HitResult.Type.BLOCK || !hit.getBlockPos().equals(pos)) continue;      // something is in the way
                best = d; target = pos.immutable();
            }
            if (target == null) return;
        }
        var mid = net.minecraft.world.phys.Vec3.atCenterOf(target);
        double dx = mid.x - eye.x, dy = mid.y - eye.y, dz = mid.z - eye.z;
        float yaw = (float) Math.toDegrees(Math.atan2(-dx, dz)), pitch = (float) -Math.toDegrees(Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)));
        float dYaw = net.minecraft.util.Mth.wrapDegrees(yaw - player.getYRot()), dPitch = pitch - player.getXRot();
        float step = 22f;
        player.setYRot(player.getYRot() + Math.max(-step, Math.min(step, dYaw)));
        player.setXRot(Math.max(-90f, Math.min(90f, player.getXRot() + Math.max(-step, Math.min(step, dPitch)))));
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
