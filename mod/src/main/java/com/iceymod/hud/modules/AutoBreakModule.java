package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import com.iceymod.hud.settings.IntSetting;
import com.iceymod.hud.settings.ItemListSetting;
import com.mojang.blaze3d.platform.InputConstants;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.Set;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.Mth;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.VoxelShape;

/**
 * Breaks blocks for you. Without a list it keeps breaking whatever you
 * look at. With a list of blocks it works on its own: it turns to the
 * nearest listed block in reach and breaks it, and when none is in reach
 * it finds a way on foot to the nearest one (around walls, up steps, down
 * small drops, never into water or lava) and goes there.
 *
 * It breaks blocks itself, the same way the held attack button does, so
 * it keeps working while the window is not in front (tabbed out). Nothing
 * is broken that you could not break by hand, never faster, and never
 * without looking at it.
 */
public class AutoBreakModule extends HudModule {
    public final ItemListSetting blocks = addSetting(new ItemListSetting("blocks", "Only These Blocks"));
    public final BoolSetting seek = addSetting(new BoolSetting("seek", "Turn To Them In Reach", true));
    public final BoolSetting walk = addSetting(new BoolSetting("walk", "Walk To Them", true));
    public final IntSetting walkRange = addSetting(new IntSetting("walkRange", "Walk Range (Blocks)", 24, 6, 48));
    public final BoolSetting saveTool = addSetting(new BoolSetting("saveTool", "Stop Before Tool Breaks", true));
    public final BoolSetting onlySneaking = addSetting(new BoolSetting("onlySneaking", "Only While Sneaking", false));
    public final BoolSetting tabOut = addSetting(new BoolSetting("tabOut", "Keep Working When Tabbed Out", true));

    // ---- What the two hooks read (MinecraftAutoBreakMixin, KeyboardInputMixin) ----
    private static volatile boolean driving, hooked, steering, jump;
    private static volatile float moveX, moveZ;
    /** The module is breaking a block itself this tick: the game's own held-button code must stay out of it. */
    public static boolean driving() { return driving; }
    /** The game's held-button code ran, so the hook is in place and the module may break blocks itself. */
    public static void hookSeen() { hooked = true; }
    /** The module is walking: movement input comes from {@link #move()} and {@link #jumping()}. */
    public static boolean steering() { return steering; }
    public static float[] move() { return new float[] { moveX, moveZ }; }
    public static boolean jumping() { return jump; }

    private boolean holding, gap = true;      // only for the fallback (hook missing): hold the attack button
    private boolean pauseSaved, pauseBefore;

    private BlockPos target;                  // listed block in reach that is being broken
    private Vec3 aimAt;
    private int scanIn;

    private BlockPos far;                     // listed block out of reach that is being walked to
    private List<BlockPos> path;
    private int step, farScan, stuck, skipAge, repaths;
    private double lastX, lastY, lastZ;
    private final Set<BlockPos> skip = new HashSet<>();

    private final Map<Block, Boolean> listedCache = new HashMap<>();
    private String listedFor = "";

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
        if (!enabled) {
            idle();
            try {
                Minecraft client = Minecraft.getInstance();
                if (pauseSaved && client != null && client.options != null) client.options.pauseOnLostFocus = pauseBefore;
            } catch (Throwable ignored) {}
            pauseSaved = false;
        }
        super.setEnabled(enabled);
    }

    @Override
    public void tick() {
        Minecraft client = Minecraft.getInstance();
        LocalPlayer player = client.player;
        if (player == null || client.level == null || client.options == null || client.gameMode == null) { idle(); return; }

        // Tabbed out: the game would open the pause menu (and stop a singleplayer world). Not while this works.
        if (tabOut.get()) {
            if (!pauseSaved) { pauseBefore = client.options.pauseOnLostFocus; pauseSaved = true; }
            client.options.pauseOnLostFocus = false;
        } else if (pauseSaved) { client.options.pauseOnLostFocus = pauseBefore; pauseSaved = false; }

        var screen = com.iceymod.compat.MC.screen(client);
        boolean screenOk = screen == null || (tabOut.get() && screen instanceof net.minecraft.client.gui.screens.PauseScreen);
        boolean can = screenOk && !client.isPaused() && player.isAlive() && !player.isSpectator()
                && (!onlySneaking.get() || player.isShiftKeyDown());
        if (can && saveTool.get()) {
            ItemStack tool = player.getMainHandItem();
            if (tool.isDamageableItem() && tool.getMaxDamage() - tool.getDamageValue() <= 2) can = false;
        }
        if (!can) { idle(); return; }

        double reach = Math.min(player.blockInteractionRange(), 4.5);
        boolean list = blocks.size() > 0;

        if (!list || !seek.get()) {
            // Break what is under the crosshair (with a list: only when it is on the list).
            stopWalking();
            HitResult hit = player.pick(reach, 1f, false);
            if (hit instanceof BlockHitResult b && hit.getType() == HitResult.Type.BLOCK && (!list || listed(client.level, b.getBlockPos()))) mine(client, b.getBlockPos(), b.getDirection());
            else stopMining(client);
            return;
        }

        // On its own: a listed block in reach first.
        if (target != null && (!listed(client.level, target) || sight(client.level, player, target, reach) == null)) { target = null; scanIn = 0; }
        if (target == null && scanIn-- <= 0) {
            scanIn = 4;
            target = nearestInReach(client.level, player, reach);
        }
        if (target != null) {
            stopWalking();
            far = null; path = null;
            aimAt = sight(client.level, player, target, reach);
            if (aimAt == null) { target = null; stopMining(client); return; }
            turnTo(player, aimAt, 0.45f, 32f);
            HitResult hit = player.pick(reach, 1f, false);
            if (hit instanceof BlockHitResult b && hit.getType() == HitResult.Type.BLOCK && b.getBlockPos().equals(target)) mine(client, target, b.getDirection());
            else stopMining(client);
            return;
        }

        stopMining(client);
        if (walk.get()) walkOn(client.level, player, reach); else stopWalking();
    }

    // ---- Breaking ----

    private void mine(Minecraft client, BlockPos pos, Direction side) {
        if (hooked) {
            driving = true;
            if (client.level.getBlockState(pos).isAir()) return;
            if (client.gameMode.continueDestroyBlock(pos, side)) com.iceymod.compat.Swing.mining(client.player);
            return;
        }
        // The hook is missing: hold the attack button. Works only while the window is in front.
        if (gap) { gap = false; client.options.keyAttack.setDown(false); return; }
        client.options.keyAttack.setDown(true);
        holding = true;
    }

    private void stopMining(Minecraft client) {
        if (driving) {
            driving = false;
            try { client.gameMode.stopDestroyBlock(); } catch (Throwable ignored) {}
        }
        if (holding) {
            holding = false;
            try { client.options.keyAttack.setDown(com.iceymod.compat.Input.mouseDown(InputConstants.MOUSE_BUTTON_LEFT)); } catch (Throwable ignored) {}
        }
        gap = true;
    }

    private void idle() {
        stopWalking();
        target = null; far = null; path = null;
        try { stopMining(Minecraft.getInstance()); } catch (Throwable ignored) { driving = false; }
    }

    private boolean listed(ClientLevel level, BlockPos pos) {
        try {
            String now = blocks.serialize();
            if (!now.equals(listedFor)) { listedFor = now; listedCache.clear(); }
            BlockState state = level.getBlockState(pos);
            if (state.isAir()) return false;
            return listedCache.computeIfAbsent(state.getBlock(), b ->
                    blocks.has(String.valueOf(net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(b.asItem()))));
        } catch (Throwable t) { return false; }
    }

    /** A point on the block the player can see from where they stand and reach, or null. */
    private Vec3 sight(ClientLevel level, LocalPlayer player, BlockPos pos, double reach) {
        return sightFrom(level, player, player.getEyePosition(), pos, reach);
    }

    private static final double[][] SPOTS = {{0.5, 0.5, 0.5}, {0.5, 0.9, 0.5}, {0.5, 0.1, 0.5}, {0.1, 0.5, 0.5}, {0.9, 0.5, 0.5}, {0.5, 0.5, 0.1}, {0.5, 0.5, 0.9}};

    private Vec3 sightFrom(ClientLevel level, LocalPlayer player, Vec3 eye, BlockPos pos, double reach) {
        for (double[] s : SPOTS) {
            Vec3 p = new Vec3(pos.getX() + s[0], pos.getY() + s[1], pos.getZ() + s[2]);
            if (eye.distanceTo(p) > reach - 0.15) continue;
            BlockHitResult hit = level.clip(new ClipContext(eye, p, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, player));
            if (hit.getType() == HitResult.Type.BLOCK && hit.getBlockPos().equals(pos)) return hit.getLocation();
        }
        return null;
    }

    private BlockPos nearestInReach(ClientLevel level, LocalPlayer player, double reach) {
        Vec3 eye = player.getEyePosition();
        BlockPos base = BlockPos.containing(eye);
        BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();
        BlockPos best = null;
        double bestD = 1e9;
        int r = (int) Math.ceil(reach);
        for (int dx = -r; dx <= r; dx++) for (int dy = -r; dy <= r; dy++) for (int dz = -r; dz <= r; dz++) {
            at.set(base.getX() + dx, base.getY() + dy, base.getZ() + dz);
            double d = eye.distanceTo(Vec3.atCenterOf(at));
            if (d > reach + 0.6 || d >= bestD || !listed(level, at)) continue;
            if (sight(level, player, at, reach) == null) continue;
            bestD = d; best = at.immutable();
        }
        return best;
    }

    /** Turns the view towards a point: a share of what is left each tick, so it eases in. */
    private static void turnTo(LocalPlayer player, Vec3 p, float share, float most) {
        Vec3 eye = player.getEyePosition();
        double dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z;
        float yaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
        float pitch = (float) -Math.toDegrees(Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)));
        turn(player, yaw, pitch, share, most);
    }

    private static void turn(LocalPlayer player, float yaw, float pitch, float share, float most) {
        float dYaw = Mth.wrapDegrees(yaw - player.getYRot()), dPitch = pitch - player.getXRot();
        float sy = Math.abs(dYaw) < 0.6f ? dYaw : Math.max(-most, Math.min(most, dYaw * share));
        float sp = Math.abs(dPitch) < 0.6f ? dPitch : Math.max(-most, Math.min(most, dPitch * share));
        player.setYRot(player.getYRot() + sy);
        player.setXRot(Math.max(-90f, Math.min(90f, player.getXRot() + sp)));
    }

    // ---- Walking ----

    private void stopWalking() {
        steering = false; jump = false;
    }

    private void walkOn(ClientLevel level, LocalPlayer player, double reach) {
        if (skipAge++ > 1200) { skipAge = 0; skip.clear(); }
        if (far != null && (!listed(level, far) || skip.contains(far))) { far = null; path = null; }
        if (far == null || path == null) {
            stopWalking();
            if (farScan-- > 0) return;
            farScan = 20;
            choose(level, player, reach);
            if (path == null) return;
            step = 0; stuck = 0; repaths = 0;
            lastX = player.getX(); lastY = player.getY(); lastZ = player.getZ();
        }
        // Past the nodes already reached.
        while (step < path.size()) {
            BlockPos n = path.get(step);
            double dx = n.getX() + 0.5 - player.getX(), dz = n.getZ() + 0.5 - player.getZ();
            if (dx * dx + dz * dz < 0.4 * 0.4 && Math.abs(player.getY() - n.getY()) < 1.2) step++; else break;
        }
        if (step >= path.size()) {
            // There, and the block is still not in reach from here: leave it for now.
            stopWalking();
            if (nearestInReach(level, player, reach) == null) skip.add(far);
            far = null; path = null; scanIn = 0;
            return;
        }
        BlockPos n = path.get(step);
        double dx = n.getX() + 0.5 - player.getX(), dz = n.getZ() + 0.5 - player.getZ();
        double flat = Math.sqrt(dx * dx + dz * dz);
        if (flat < 1e-4) return;
        double wx = dx / flat, wz = dz / flat;

        // Look where it walks, eased; the walking itself does not depend on the view.
        float yaw = (float) Math.toDegrees(Math.atan2(-wx, wz));
        turn(player, yaw, 12f, 0.3f, 20f);
        double rad = Math.toRadians(player.getYRot());
        double sin = Math.sin(rad), cos = Math.cos(rad);
        moveX = (float) (wx * cos + wz * sin);
        moveZ = (float) (-wx * sin + wz * cos);
        boolean up = n.getY() > Mth.floor(player.getY() + 0.01);
        jump = player.onGround() && (up && flat < 1.3 || player.horizontalCollision);
        steering = true;

        // No progress for two seconds: plan again once, then give this block up.
        double moved = Math.abs(player.getX() - lastX) + Math.abs(player.getY() - lastY) + Math.abs(player.getZ() - lastZ);
        if (moved > 0.5) { stuck = 0; lastX = player.getX(); lastY = player.getY(); lastZ = player.getZ(); }
        else if (stuck++ > 40) {
            stuck = 0;
            stopWalking();
            if (repaths++ < 1) { path = route(level, player, far, reach); step = 0; if (path != null) return; }
            skip.add(far); far = null; path = null;
        }
    }

    /** Picks the nearest listed block that can be walked to and plans the way. */
    private void choose(ClientLevel level, LocalPlayer player, double reach) {
        int r = walkRange.get();
        BlockPos base = player.blockPosition();
        BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();
        List<BlockPos> found = new ArrayList<>();
        for (int dx = -r; dx <= r; dx++) for (int dz = -r; dz <= r; dz++) {
            if (dx * dx + dz * dz > r * r) continue;
            for (int dy = -6; dy <= 8; dy++) {
                at.set(base.getX() + dx, base.getY() + dy, base.getZ() + dz);
                if (listed(level, at) && !skip.contains(at)) found.add(at.immutable());
            }
        }
        // A block far above or below counts as further away: one on the player's level first.
        found.sort((a, b) -> Double.compare(weight(a, base), weight(b, base)));
        far = null; path = null;
        for (int i = 0; i < found.size() && i < 4; i++) {
            List<BlockPos> p = route(level, player, found.get(i), reach);
            if (p != null) { far = found.get(i); path = p; return; }
            skip.add(found.get(i));
        }
    }

    private static double weight(BlockPos p, BlockPos from) {
        double dx = p.getX() - from.getX(), dy = p.getY() - from.getY(), dz = p.getZ() - from.getZ();
        return dx * dx + dz * dz + dy * dy * 4.0;
    }

    private static boolean open(ClientLevel level, BlockPos pos) {
        BlockState s = level.getBlockState(pos);
        return s.getCollisionShape(level, pos).isEmpty() && s.getFluidState().isEmpty();
    }

    private static boolean floor(ClientLevel level, BlockPos pos) {
        BlockState s = level.getBlockState(pos);
        if (!s.getFluidState().isEmpty()) return false;
        VoxelShape shape = s.getCollisionShape(level, pos);
        return !shape.isEmpty() && shape.max(Direction.Axis.Y) >= 0.85;
    }

    /** A place to stand: floor below, room for feet and head. */
    private static boolean stand(ClientLevel level, BlockPos feet) {
        return open(level, feet) && open(level, feet.above()) && floor(level, feet.below());
    }

    private static final int[][] DIRS = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {1, -1}, {-1, 1}, {-1, -1}};

    private static final class Node {
        final BlockPos pos; final Node from; final double cost, total;
        Node(BlockPos pos, Node from, double cost, double total) { this.pos = pos; this.from = from; this.cost = cost; this.total = total; }
    }

    /**
     * The way on foot from where the player stands to a place the goal
     * block can be seen and reached from. Steps: one block along or
     * diagonally, one up (a jump), or down a drop of up to three.
     */
    private List<BlockPos> route(ClientLevel level, LocalPlayer player, BlockPos goal, double reach) {
        BlockPos start = player.blockPosition();
        Vec3 mid = Vec3.atCenterOf(goal);
        PriorityQueue<Node> queue = new PriorityQueue<>((a, b) -> Double.compare(a.total, b.total));
        Map<Long, Double> best = new HashMap<>();
        queue.add(new Node(start, null, 0, Math.sqrt(start.distSqr(goal))));
        best.put(start.asLong(), 0.0);
        int budget = 3500, limit = walkRange.get() + 8;
        while (!queue.isEmpty() && budget-- > 0) {
            Node n = queue.poll();
            Double known = best.get(n.pos.asLong());
            if (known != null && known < n.cost) continue;
            Vec3 eye = new Vec3(n.pos.getX() + 0.5, n.pos.getY() + 1.62, n.pos.getZ() + 0.5);
            if (eye.distanceTo(mid) <= reach + 0.4 && sightFrom(level, player, eye, goal, reach) != null) {
                List<BlockPos> out = new ArrayList<>();
                for (Node k = n; k != null && k.from != null; k = k.from) out.add(k.pos);
                Collections.reverse(out);
                return out;
            }
            for (int[] d : DIRS) {
                boolean diagonal = d[0] != 0 && d[1] != 0;
                BlockPos side = n.pos.offset(d[0], 0, d[1]);
                BlockPos next = null;
                double cost = diagonal ? 1.414 : 1.0;
                if (stand(level, side)) {
                    if (diagonal && (!open(level, n.pos.offset(d[0], 0, 0)) || !open(level, n.pos.offset(d[0], 1, 0))
                            || !open(level, n.pos.offset(0, 0, d[1])) || !open(level, n.pos.offset(0, 1, d[1])))) continue;
                    next = side;
                } else if (diagonal) {
                    continue;
                } else if (!open(level, side)) {
                    // A step up: room above the head to jump, and a place to stand on top.
                    if (open(level, n.pos.above(2)) && stand(level, side.above())) { next = side.above(); cost += 0.6; }
                } else if (open(level, side.above())) {
                    // A drop: nothing in the way on the way down, at most three blocks.
                    for (int down = 1; down <= 3; down++) {
                        BlockPos p = side.below(down);
                        if (stand(level, p)) { next = p; cost += 0.3 * down; break; }
                        if (!open(level, p)) break;
                    }
                }
                if (next == null) continue;
                if (Math.abs(next.getX() - start.getX()) > limit || Math.abs(next.getZ() - start.getZ()) > limit) continue;
                double c = n.cost + cost;
                Double old = best.get(next.asLong());
                if (old != null && old <= c) continue;
                best.put(next.asLong(), c);
                queue.add(new Node(next, n, c, c + Math.sqrt(next.distSqr(goal))));
            }
        }
        return null;
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
