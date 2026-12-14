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
 * When no straight jump works it tries jumps that bend in the air: around
 * a wall in the way (a neo), or onto a ladder or vine.
 */
public class ParkourModule extends HudModule {
    public final BoolSetting sprintOnly = addSetting(new BoolSetting("sprintOnly", "Only While Sprinting", false));
    public final BoolSetting smartLanding = addSetting(new BoolSetting("smartLanding", "Steer The Landing", true));

    /** What the movement keys do during a jump this module started: 0 as pressed, 1 let go, 2 pull back. */
    public static final int FULL = 0, COAST = 1, REVERSE = 2;
    private static volatile int airMode = FULL;
    private static volatile float pullX, pullZ;
    private static boolean jumping;
    /** A jump with turns in it (around a wall, onto a ladder), or null for a straight one. */
    private static Route route;
    private static int routeTick;
    /** Where the route's jump began and which way the player looked: a landing must be on from there. */
    private static double fromX, fromZ, fromLookX, fromLookZ;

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
        if (!enabled) { airMode = FULL; jumping = false; route = null; }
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
            route = null;
        }
        if (jumping) {
            if (route != null) follow(client, p); else steer(client, p);
            return;
        }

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
        if (Double.isNaN(first)) { tryRoute(client, p); return; }  // nothing straight ahead: around a wall, onto a ladder?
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
            if (tryRoute(client, p)) return;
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

    // ---- Jumps with turns in them: neo jumps around a wall, ladder and vine catches ----

    /** Looks for a jump that bends in the air and still comes down well; starts it when there is one. */
    private boolean tryRoute(Minecraft client, LocalPlayer p) {
        if (!smartLanding.get()) return false;
        double yaw0 = Math.toRadians(p.getYRot());
        fromX = p.getX(); fromZ = p.getZ(); fromLookX = -Math.sin(yaw0); fromLookZ = Math.cos(yaw0);
        Route r = Route.find(client.level, p, true);
        if (r == null) return false;
        if (!r.boost && p.isSprinting()) p.setSprinting(false);
        route = r;
        routeTick = 0;
        jumping = true;
        aim(p, r.dirX(0), r.dirZ(0));
        p.jumpFromGround();
        return true;
    }

    /** In the air on a route: push the way the route says, and plan again when the flight drifts off it. */
    private void follow(Minecraft client, LocalPlayer p) {
        Route r = route;
        int k = routeTick++;
        if (k < r.n) {
            double ex = p.getX() - r.px[k], ey = p.getY() - r.py[k], ez = p.getZ() - r.pz[k];
            if (ex * ex + ey * ey + ez * ez > 0.2 * 0.2) {
                Route again = Route.find(client.level, p, false);
                if (again != null) { route = r = again; routeTick = 0; k = -1; }
            }
        }
        aim(p, r.dirX(k + 1), r.dirZ(k + 1));
    }

    /** Sets the movement input to a direction in the world (0,0 = none). */
    private static void aim(LocalPlayer p, double wx, double wz) {
        if (wx == 0 && wz == 0) { airMode = COAST; return; }
        double yaw = Math.toRadians(p.getYRot());
        double sin = Math.sin(yaw), cos = Math.cos(yaw);
        pullX = (float) (wx * cos + wz * sin);
        pullZ = (float) (-wx * sin + wz * cos);
        airMode = REVERSE;
    }

    /**
     * One jump played through with the game's real collisions: push one
     * way for the first ticks, then another way, and see where it ends.
     */
    private static final class Route {
        // Angles are measured from where the player looks. NaN = no push.
        private static final double[] FIRST = {0, 45, -45, 90, -90};
        private static final double[] SECOND = {0, 45, -45, 90, -90, 135, -135, 180, Double.NaN};
        private static final int[] SWITCH = {3, 6};
        private static final int MAX = 30;

        boolean boost;
        double room;
        int n, turn;
        double ax, az, bx, bz;            // push direction before and after the turn
        final double[] px = new double[MAX], py = new double[MAX], pz = new double[MAX];

        double dirX(int tick) { return tick < turn ? ax : bx; }
        double dirZ(int tick) { return tick < turn ? az : bz; }

        static Route find(ClientLevel level, LocalPlayer p, boolean takeoff) {
            double yaw = Math.toRadians(p.getYRot());
            boolean sprint = p.isSprinting();
            boolean[] boosts = takeoff && sprint ? new boolean[] {true, false} : new boolean[] {false};
            // Most room to slide after landing first; a small block may only allow less.
            for (double room : new double[] {0.8, 0.5, 0.3})
            for (boolean boost : boosts) {
                for (double a1 : takeoff ? FIRST : new double[] {Double.NaN}) {
                    for (int sw : takeoff ? SWITCH : new int[] {0}) {
                        for (double a2 : SECOND) {
                            if (takeoff && a2 == a1 && sw != SWITCH[0]) continue;   // one steady push: try it once
                            Route r = new Route();
                            r.boost = boost; r.turn = sw; r.room = room;
                            if (!Double.isNaN(a1)) { double t = yaw + Math.toRadians(a1); r.ax = -Math.sin(t); r.az = Math.cos(t); }
                            if (!Double.isNaN(a2)) { double t = yaw + Math.toRadians(a2); r.bx = -Math.sin(t); r.bz = Math.cos(t); }
                            if (r.run(level, p, takeoff, sprint, yaw)) return r;
                        }
                    }
                }
            }
            return null;
        }

        private boolean run(ClientLevel level, LocalPlayer p, boolean takeoff, boolean sprint, double yaw) {
            Vec3 v0 = p.getDeltaMovement();
            double vx = v0.x, vy = takeoff ? 0.42 : v0.y, vz = v0.z;
            AABB box = p.getBoundingBox();
            double sx = p.getX(), sy = p.getY(), sz = p.getZ();
            double x = sx, y = sy, z = sz;
            double lookX = -Math.sin(yaw), lookZ = Math.cos(yaw);
            for (int tick = 0; tick < MAX; tick++) {
                double dx = dirX(tick), dz = dirZ(tick);
                // Sprinting only holds while you push roughly forward.
                boolean run = sprint && boost && dx * lookX + dz * lookZ > 0.6;
                double push = takeoff && tick == 0 ? (run ? 0.1274 : 0.098) : (run ? 0.026 : 0.02) * 0.98;
                vx += dx * push; vz += dz * push;
                if (takeoff && tick == 0 && boost) { vx += lookX * 0.2; vz += lookZ * 0.2; }

                boolean landed = false;
                AABB moved = box.move(0, vy, 0);
                if (level.noCollision(p, moved)) { box = moved; y += vy; }
                else if (vy < 0) {
                    // Come down as far as there is room.
                    double lo = 0, hi = -vy;
                    for (int i = 0; i < 6; i++) { double mid = (lo + hi) / 2; if (level.noCollision(p, box.move(0, -mid, 0))) lo = mid; else hi = mid; }
                    box = box.move(0, -lo, 0); y -= lo; landed = true;
                } else vy = 0;
                moved = box.move(vx, 0, 0);
                if (level.noCollision(p, moved)) { box = moved; x += vx; } else vx = 0;
                moved = box.move(0, 0, vz);
                if (level.noCollision(p, moved)) { box = moved; z += vz; } else vz = 0;
                px[tick] = x; py[tick] = y; pz[tick] = z; n = tick + 1;

                // How far on from the take-off, the way the player was looking.
                double far = (x - fromX) * fromLookX + (z - fromZ) * fromLookZ;
                BlockPos feet = BlockPos.containing(x, y + 0.1, z);
                if (level.getBlockState(feet).is(net.minecraft.tags.BlockTags.CLIMBABLE) && far > 0.9) return true;
                if (landed) {
                    if (far < 1.0) return false;                      // back where it started, or sideways only
                    // Room to slide: ground also some way on in the direction of flight.
                    double h = Math.sqrt(vx * vx + vz * vz);
                    if (h < 0.03) return true;
                    double ox = vx / h * room, oz = vz / h * room;
                    return !level.noCollision(p, new AABB(x + ox - 0.05, y - 0.2, z + oz - 0.05, x + ox + 0.05, y - 0.01, z + oz + 0.05));
                }
                vy = (vy - 0.08) * 0.98;
                double drag = takeoff && tick == 0 ? 0.546 : 0.91;
                vx *= drag; vz *= drag;
                if (y < sy - 5.5) return false;
            }
            return false;
        }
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
