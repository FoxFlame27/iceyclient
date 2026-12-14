package com.iceymod.hud.modules;

import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import net.minecraft.world.phys.shapes.VoxelShape;

/**
 * Jumps for you at the last moment when you run off the edge of a block.
 *
 * Before it jumps it looks along the way you are moving and plays the
 * jump through with the game's own movement numbers: it does not jump
 * for a step down, or when there is nothing to land on, and when a full
 * jump would fly past a small block it jumps without the sprint boost
 * and eases off (or pulls back) in the air so you come down on it.
 */
public class ParkourModule extends HudModule {
    public final BoolSetting sprintOnly = addSetting(new BoolSetting("sprintOnly", "Only While Sprinting", false));
    public final BoolSetting smartLanding = addSetting(new BoolSetting("smartLanding", "Steer The Landing", true));

    /** What the movement keys do during a jump this module started: 0 as pressed, 1 let go, 2 pull back. */
    public static final int FULL = 0, COAST = 1, REVERSE = 2;
    private static volatile int airMode = FULL;
    private static volatile float pullX, pullZ;
    private static boolean jumping;

    private static final double STEP = 0.1, REACH = 6.0;
    private static final int SAMPLES = (int) (REACH / STEP) + 1;

    public ParkourModule() {
        super("parkour", "Parkour", 0, 0);
        setEnabled(false);
    }

    @Override
    public Category getCategory() { return Category.COMBAT; }

    @Override
    protected boolean shouldShowStyleSettings() { return false; }

    @Override
    public void setEnabled(boolean enabled) {
        if (!enabled) { airMode = FULL; jumping = false; }
        super.setEnabled(enabled);
    }

    /** For KeyboardInputMixin: 0 leave the input alone, 1 no movement, 2 use {@link #pull()}. */
    public static int airMode() { return airMode; }
    /** Sideways and forward input that pushes against the current flight direction. */
    public static float[] pull() { return new float[] { pullX, pullZ }; }

    @Override
    public void tick() {
        Minecraft client = Minecraft.getInstance();
        LocalPlayer p = client.player;
        if (p == null || client.level == null) { airMode = FULL; jumping = false; return; }

        if (p.onGround() || p.isInWater() || p.onClimbable() || p.getAbilities().flying || p.isPassenger()) {
            airMode = FULL;
            jumping = false;
        }
        if (jumping) { steer(client, p); return; }

        if (!p.onGround() || client.options.keyJump.isDown()) return;
        if (p.isShiftKeyDown() || client.options.keyShift.isDown()) return;
        if (p.isInWater() || p.isPassenger() || p.getAbilities().flying || p.onClimbable()) return;
        if (sprintOnly.get() && !p.isSprinting()) return;
        if (!client.options.keyUp.isDown() && !client.options.keyDown.isDown()
                && !client.options.keyLeft.isDown() && !client.options.keyRight.isDown()) return;

        // Still on the ground, but nothing under the feet any more: the
        // last tick before falling, the best moment to jump.
        AABB under = p.getBoundingBox().move(0, -0.5, 0).inflate(-0.001, 0, -0.001);
        if (!client.level.noCollision(p, under)) return;

        Vec3 v = p.getDeltaMovement();
        double speed = Math.sqrt(v.x * v.x + v.z * v.z);
        if (speed < 0.03) return;
        double dx = v.x / speed, dz = v.z / speed;

        Course c = new Course(client.level, p, dx, dz);
        double first = c.firstLanding();
        if (Double.isNaN(first)) return;                       // nothing to land on: do not jump into nothing
        double drop = c.top(first) - p.getY();
        if (first <= 0.8 && drop < -0.01 && drop >= -1.01) return; // a step down right ahead: just walk

        boolean sprint = p.isSprinting();
        double ground = sprint ? 0.1274 : 0.098;
        int boost = -1, mode = FULL;
        // Least meddling first: the normal jump, then easing off, then no sprint boost, then pulling back.
        int[][] plans = sprint
                ? new int[][] {{1, FULL}, {1, COAST}, {0, FULL}, {0, COAST}, {1, REVERSE}, {0, REVERSE}}
                : new int[][] {{0, FULL}, {0, COAST}, {0, REVERSE}};
        for (int[] plan : plans) {
            if (plan[1] != FULL && !smartLanding.get()) continue;
            if (plan[0] == 0 && sprint && !smartLanding.get()) continue;
            double start = speed + (plan[1] == FULL ? ground : plan[1] == REVERSE ? -ground * 0.5 : 0) + (plan[0] == 1 ? 0.2 : 0);
            if (c.lands(start, 0.42, true, plan[1], sprint && plan[0] == 1)) {
                boost = plan[0]; mode = plan[1];
                break;
            }
        }
        if (boost < 0) {
            // No plan comes down on a block. Jump anyway when the block is
            // only just out of reach (the numbers above are a little careful).
            if (!c.nearlyLands(speed + ground + (sprint ? 0.2 : 0), sprint)) return;
            boost = sprint ? 1 : 0; mode = FULL;
        }

        if (boost == 0 && sprint) p.setSprinting(false);
        setMode(p, mode, dx, dz);
        jumping = true;
        p.jumpFromGround();
    }

    /** In the air after our own jump: choose each tick what the movement keys should do. */
    private void steer(Minecraft client, LocalPlayer p) {
        if (!smartLanding.get()) { airMode = FULL; return; }
        Vec3 v = p.getDeltaMovement();
        double speed = Math.sqrt(v.x * v.x + v.z * v.z);
        if (speed < 0.02) { airMode = FULL; return; }
        double dx = v.x / speed, dz = v.z / speed;
        Course c = new Course(client.level, p, dx, dz);
        boolean sprint = p.isSprinting();
        if (c.lands(speed, v.y, false, FULL, sprint)) { setMode(p, FULL, dx, dz); return; }
        if (c.lands(speed, v.y, false, COAST, sprint)) { setMode(p, COAST, dx, dz); return; }
        if (c.lands(speed, v.y, false, REVERSE, sprint)) { setMode(p, REVERSE, dx, dz); return; }
        // Nothing comes down well. Too far (past the block, or onto its far
        // edge): pull back. Too short: keep going.
        setMode(p, c.tooFar(speed, v.y, sprint) ? REVERSE : FULL, dx, dz);
    }

    private static void setMode(LocalPlayer p, int mode, double dx, double dz) {
        if (mode == REVERSE) {
            // Movement input is relative to where you look; turn "against the flight" into that.
            double yaw = Math.toRadians(p.getYRot());
            double sin = Math.sin(yaw), cos = Math.cos(yaw);
            double wx = -dx, wz = -dz;
            pullX = (float) (wx * cos + wz * sin);
            pullZ = (float) (-wx * sin + wz * cos);
        }
        airMode = mode;
    }

    /** The ground along one straight line from the player, and jumps played through over it. */
    private static final class Course {
        private final ClientLevel level;
        private final LocalPlayer p;
        private final double x0, y0, z0, dx, dz;
        private final double[] tops = new double[SAMPLES];
        private final boolean[] known = new boolean[SAMPLES];

        Course(ClientLevel level, LocalPlayer p, double dx, double dz) {
            this.level = level; this.p = p; this.dx = dx; this.dz = dz;
            this.x0 = p.getX(); this.y0 = p.getY(); this.z0 = p.getZ();
        }

        /** Height of the highest place to stand at this distance (not above a jump's reach), or NaN. */
        double top(double d) {
            int i = (int) Math.round(d / STEP);
            if (i < 0 || i >= SAMPLES) return Double.NaN;
            if (known[i]) return tops[i];
            known[i] = true;
            double x = x0 + dx * i * STEP, z = z0 + dz * i * STEP;
            double result = Double.NaN;
            int bx = (int) Math.floor(x), bz = (int) Math.floor(z);
            for (int by = (int) Math.floor(y0 + 1.3); by >= (int) Math.floor(y0 - 5); by--) {
                BlockPos pos = new BlockPos(bx, by, bz);
                VoxelShape shape = level.getBlockState(pos).getCollisionShape(level, pos);
                if (shape.isEmpty()) continue;
                double t = by + shape.max(Direction.Axis.Y);
                if (t > y0 + 1.26) continue;
                if (!level.noCollision(p, new AABB(x - 0.1, t + 0.01, z - 0.1, x + 0.1, t + 1.8, z + 0.1))) continue;
                result = t;
                break;
            }
            return tops[i] = result;
        }

        /** Highest standing place the player's feet (0.6 wide) would rest on at this distance, within the slack. */
        private double support(double d, double slack) {
            double best = top(d);
            if (slack > 0) {
                double a = top(d - slack), b = top(d + slack);
                if (!Double.isNaN(a) && (Double.isNaN(best) || a > best)) best = a;
                if (!Double.isNaN(b) && (Double.isNaN(best) || b > best)) best = b;
            }
            return best;
        }

        /** Distance of the first place to stand past the edge we are leaving, or NaN. */
        double firstLanding() {
            for (double d = 0.3; d <= REACH - 0.5; d += STEP) if (!Double.isNaN(top(d))) return d;
            return Double.NaN;
        }

        /**
         * Plays a jump through. {@code first} = this is the take-off tick
         * (the speed already holds the push of that tick, and the ground
         * still slows it once). Returns the distance it comes down at, or
         * NaN when it falls past everything. {@code slack}: how far the
         * middle of the player may be from a block and still count as on it
         * (0.3 is the real limit, the half width of a player).
         */
        private double fly(double speed, double vy, boolean first, int mode, boolean sprint, double slack) {
            double air = (sprint ? 0.026 : 0.02) * 0.98;
            double push = mode == FULL ? air : mode == REVERSE ? -air : 0;
            double s = 0, y = y0, v = speed;
            for (int tick = 0; tick < 40; tick++) {
                if (!(first && tick == 0)) v += push;
                if (v < 0) v = 0;
                double ns = s + v, ny = y + vy;
                // A wall in the way stops the flight forward.
                double ahead = top(ns + 0.3);
                if (!Double.isNaN(ahead) && ahead > Math.min(y, ny) + 0.6 && ahead > ny) { ns = s; v = 0; }
                if (vy <= 0) {
                    double t = support(ns, slack);
                    if (!Double.isNaN(t) && ny <= t && y >= t - 0.001) return ns;
                }
                s = ns; y = ny;
                vy = (vy - 0.08) * 0.98;
                v *= (first && tick == 0) ? 0.546 : 0.91;
                if (y < y0 - 5.5 || s > REACH) return Double.NaN;
            }
            return Double.NaN;
        }

        /** Comes down with the middle of the player on a block and half a block of it still ahead (room to slide). */
        boolean lands(double speed, double vy, boolean first, int mode, boolean sprint) {
            double s = fly(speed, vy, first, mode, sprint, 0.0);
            if (Double.isNaN(s)) return false;
            double here = top(s), ahead = top(s + 0.5);
            return !Double.isNaN(here) && !Double.isNaN(ahead) && Math.abs(here - ahead) < 0.01;
        }

        /** The normal jump, counted as landing when a block is anywhere near the feet. */
        boolean nearlyLands(double speed, boolean sprint) {
            return !Double.isNaN(fly(speed, 0.42, true, FULL, sprint, 0.65));
        }

        /** As it flies now: does it come down on the far edge of a block, or pass over one and miss? */
        boolean tooFar(double speed, double vy, boolean sprint) {
            if (!Double.isNaN(fly(speed, vy, false, FULL, sprint, 0.3))) return true;
            double air = (sprint ? 0.026 : 0.02) * 0.98;
            double s = 0, y = y0, v = speed;
            boolean over = false, anyAhead = false;
            for (int tick = 0; tick < 40; tick++) {
                v += air; s += v; y += vy;
                double t = top(s);
                if (!Double.isNaN(t) && y > t) over = true;
                vy = (vy - 0.08) * 0.98; v *= 0.91;
                if (y < y0 - 5.5 || s > REACH) break;
            }
            for (double d = 0; d <= REACH - 0.5; d += STEP) if (!Double.isNaN(top(d))) { anyAhead = true; break; }
            return over || !anyAhead;
        }
    }

    @Override
    public String getText(Minecraft client) { return null; }

    @Override
    public void render(com.iceymod.compat.Gfx context, Minecraft client) {}
}
