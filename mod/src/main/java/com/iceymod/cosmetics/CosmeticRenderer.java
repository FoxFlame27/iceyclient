package com.iceymod.cosmetics;

import com.iceymod.compat.GeometryRenderer;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.core.particles.DustParticleOptions;
import net.minecraft.core.particles.ParticleOptions;
import net.minecraft.core.particles.ParticleType;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.player.Player;
import org.joml.Matrix4f;
import org.joml.Vector3f;

/**
 * Draws the hats and pets. CosmeticLayer (one per era) hangs on the player
 * model like the game's own cape does and calls {@link #draw}; the poses
 * of the model's parts are worked out here, the same way the launcher's
 * preview does it (src/utils/cosmetics.js). Particles are the game's own
 * and are let out once a tick.
 */
public final class CosmeticRenderer {
    private CosmeticRenderer() {}

    /** Hands vertices to the game under the pose the layer has set up. */
    public interface Sink {
        /** {@code after}: drawn once everything solid is there, so a see-through shell does not hide what is inside it. */
        void geometry(RenderType type, boolean after, GeometryRenderer r);
    }
    /** Puts the pose at a body part: 'h' the head, 'b' the body, 'n' the model itself (neck height, upright). */
    public interface Anchor { void at(char part, Runnable draw); }

    private static CosmeticState.Wear wearOf(Player p) {
        return p == Minecraft.getInstance().player ? CosmeticState.local() : CosmeticState.of(p.getUUID());
    }

    private static float seconds(Entity e) { return (System.nanoTime() / 1_000_000L % 3_600_000L) / 1000f + (e.getId() % 17) * 1.3f; }

    /** Draws what the player wears; true when that includes wings, which leave no room for a cape. */
    public static boolean draw(PoseStack ps, int light, int entityId, Anchor anchor, Sink sink) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null) return false;
        Entity e = mc.level.getEntity(entityId);
        if (!(e instanceof Player p) || p.isInvisible() || p.isSpectator()) return false;
        CosmeticState.Wear w = wearOf(p);
        if (w == null) return false;
        float t = seconds(p);
        CosmeticModels.Model hat = CosmeticModels.get(w.hat);
        // With a helmet (or anything else) on the head there is no hat.
        if (hat != null && hat.slot.equals("hat") && p.getItemBySlot(EquipmentSlot.HEAD).isEmpty()) {
            Matrix4f base = new Matrix4f();
            anchor.at('h', () -> model(hat, base, t, light, sink));
        }
        CosmeticModels.Model wings = CosmeticModels.get(w.wings);
        boolean winged = false;
        // An elytra is worn in the same place, and it has to be seen.
        if (wings != null && wings.slot.equals("wings") && !p.isSleeping() && !p.getItemBySlot(EquipmentSlot.CHEST).is(net.minecraft.world.item.Items.ELYTRA)) {
            winged = true;
            float fold = fold(p);
            // A backpack stays where it is; a sword slung over it leans (Part.lean).
            Matrix4f base = wings.still ? place(wings, t) : lean(fold).mul(place(wings, t));
            anchor.at('b', () -> model(wings, base, t, light, sink, fold));
        }
        CosmeticModels.Model pet = CosmeticModels.get(w.pet);
        if (pet != null && pet.slot.equals("pet")) {
            if (pet.mount.equals("ground") && (p.isFallFlying() || p.isVisuallySwimming() || p.isSleeping() || p.isPassenger())) return winged;
            anchor.at(pet.mount.equals("shoulder") ? 'b' : 'n', () -> model(pet, place(pet, t), t, light, sink));
        }
        return winged;
    }

    // Wings fold back and lift while the player moves, so the swinging arms and legs do not cut into them
    // (tools/check-cosmetics.js looks for that; FOLD_* there have to stay the same as here).
    private static final java.util.Map<UUID, float[]> FOLDS = new java.util.HashMap<>();
    private static float fold(Player p) {
        double dx = p.getX() - p.xo, dz = p.getZ() - p.zo;
        float want = com.iceymod.emote.Emotes.ownLegs(p.getUUID()) ? 0f : Math.min(0.62f, (float) Math.sqrt(dx * dx + dz * dz) * 2.4f);
        if (FOLDS.size() > 400) FOLDS.clear();
        float[] f = FOLDS.computeIfAbsent(p.getUUID(), k -> new float[] { 0f, 0f });
        float now = System.nanoTime() / 1_000_000L % 3_600_000L / 1000f, dt = Math.max(0f, Math.min(0.1f, now - f[1]));
        f[1] = now;
        return f[0] += (want - f[0]) * (1f - (float) Math.exp(-dt * 9f));
    }

    /** Back and away from the arms and legs. */
    private static Matrix4f lean(float fold) { return new Matrix4f().translate(0f, -2f, -2f - fold * 5f).rotateX(fold * 0.7f).translate(0f, 2f, 2f); }
    /** Swords stay close to the back: they only slide up it, out of the way of the legs, and stand a little straighter. */
    private static Matrix4f lift(float fold) { return new Matrix4f().translate(0f, -2f + fold * 6.5f, -2f - fold * 3.3f).rotateX(fold * 0.16f).translate(0f, 2f, 2f); }

    /** Where a pet is, measured from the neck in skin pixels. */
    public static Matrix4f place(CosmeticModels.Model m, float t) {
        Matrix4f b = new Matrix4f();
        float s = m.scale;
        switch (m.mount) {
            case "float" -> {
                float[] o = m.offset != null ? m.offset : new float[] { 11.5f, 5f, 1.5f };
                b.translate(o[0], o[1], o[2]).rotateY(-0.35f + Mth.sin(t * 0.7f) * 0.12f).scale(s);
            }
            case "back" -> b.scale(s);
            case "shoulder" -> b.translate(7f, 0f, 0.5f).rotateY(-0.15f).scale(s);
            case "orbit" -> {
                float a = t * 1.5f;
                float r = m.offset != null ? m.offset[0] : 11f, h = m.offset != null ? m.offset[1] : 6f;
                b.translate(Mth.sin(a) * r, h + Mth.sin(t * 2.3f) * 1.3f, Mth.cos(a) * r).rotateY(a + Mth.HALF_PI).scale(s);
            }
            default -> {
                float y = -24f, sq = 1f;
                if (m.hopSpeed > 0f) {
                    float k = Math.abs(Mth.sin(t * m.hopSpeed));
                    y += k * m.hopH;
                    sq = 1f - 0.26f * (float) Math.pow(1f - k, 4);
                }
                b.translate(12f, y, 1f).rotateY(-0.3f).scale(s * (2f - sq), s * sq, s * (2f - sq));
            }
        }
        return b;
    }

    /** The pose of every part at time t; null for a part that is not shown now. */
    public static Matrix4f[] pose(CosmeticModels.Model m, Matrix4f base, float t, float fold) {
        Matrix4f[] out = new Matrix4f[m.parts.length];
        float[] r = new float[3];
        Matrix4f leaned = m.still && fold > 0f ? lift(fold).mul(base) : base;
        float straight = m.still ? 1f - fold * 0.32f : 1f;
        if (m.still) fold = 0f;
        for (int i = 0; i < out.length; i++) {
            CosmeticModels.Part p = m.parts[i];
            Matrix4f parent = p.parent < 0 ? (p.lean ? leaned : base) : out[p.parent];
            if (parent == null) continue;
            r[0] = p.rot[0]; r[1] = p.rot[1]; r[2] = p.lean ? p.rot[2] * straight : p.rot[2];
            if (p.parent < 0 && fold > 0f) r[1] += Math.signum(p.pivot[0]) * fold;
            float y = p.pivot[1], s = 1f;
            boolean shown = true;
            for (CosmeticModels.Anim a : p.anim) {
                switch (a.type) {
                    case 's' -> r[a.axis] += (t * a.speed + a.phase) % Mth.TWO_PI;
                    case 'w' -> r[a.axis] += Mth.sin(t * a.speed + a.phase) * a.amp * (1f - fold);
                    case 'b' -> y += Mth.sin(t * a.speed + a.phase) * a.amp;
                    case 'p' -> s = 1f + Mth.sin(t * a.speed + a.phase) * a.amp;
                    case 'h' -> { float k = Mth.sin(t * m.hopSpeed); y += k * k * a.amp; }
                    default -> shown = (t + a.phase) % a.period < a.on;
                }
            }
            if (!shown) continue;
            out[i] = new Matrix4f(parent).translate(p.pivot[0], y, p.pivot[2]).rotateYXZ(r[1], r[0], r[2]).scale(s);
        }
        return out;
    }

    private static void model(CosmeticModels.Model m, Matrix4f base, float t, int light, Sink sink) { model(m, base, t, light, sink, 0f); }
    private static void model(CosmeticModels.Model m, Matrix4f base, float t, int light, Sink sink, float fold) {
        Matrix4f[] pose = pose(m, base, t, fold);
        sink.geometry(CosmeticLayer.solid(m.texture), false, (pz, vc) -> boxes(m, pose, light, false, pz, vc));
        if (m.seeThrough) sink.geometry(CosmeticLayer.seeThrough(m.texture), true, (pz, vc) -> boxes(m, pose, light, true, pz, vc));
    }

    // Sides in the order of cosmetics-data.js: right(+x) left top bottom front(+z) back;
    // corners bottom-left, bottom-right, top-right, top-left seen from outside.
    public static final int[][][] CORNERS = {
        { { 1, 0, 1 }, { 1, 0, 0 }, { 1, 1, 0 }, { 1, 1, 1 } }, { { 0, 0, 0 }, { 0, 0, 1 }, { 0, 1, 1 }, { 0, 1, 0 } },
        { { 0, 1, 1 }, { 1, 1, 1 }, { 1, 1, 0 }, { 0, 1, 0 } }, { { 0, 0, 0 }, { 1, 0, 0 }, { 1, 0, 1 }, { 0, 0, 1 } },
        { { 0, 0, 1 }, { 1, 0, 1 }, { 1, 1, 1 }, { 0, 1, 1 } }, { { 1, 0, 0 }, { 0, 0, 0 }, { 0, 1, 0 }, { 1, 1, 0 } },
    };
    public static final float[][] NORMALS = { { 1, 0, 0 }, { -1, 0, 0 }, { 0, 1, 0 }, { 0, -1, 0 }, { 0, 0, 1 }, { 0, 0, -1 } };

    private static void boxes(CosmeticModels.Model m, Matrix4f[] pose, int light, boolean seeThrough, PoseStack.Pose pz, VertexConsumer vc) {
        Vector3f v = new Vector3f(), n = new Vector3f();
        for (int i = 0; i < pose.length; i++) {
            CosmeticModels.Part p = m.parts[i];
            if (pose[i] == null || (p.alpha >= 0f) != seeThrough) continue;
            int color = seeThrough ? (Math.round(p.alpha * 255f) << 24) | 0xFFFFFF : 0xFFFFFFFF;
            for (CosmeticModels.Box b : p.boxes) {
                int lit = b.glow ? 0xF000F0 : light;
                for (int s = 0; s < 6; s++) {
                    int[] uv = b.uv[s];
                    if (uv == null) continue;
                    // Glowing sides are lit like tops, the brightest there is.
                    if (b.glow) n.set(0f, 1f, 0f); else pose[i].transformDirection(n.set(NORMALS[s][0], NORMALS[s][1], NORMALS[s][2])).normalize();
                    float u0 = uv[0] / (float) m.tw, u1 = (uv[0] + uv[2]) / (float) m.tw, v0 = (uv[1] + uv[3]) / (float) m.th, v1 = uv[1] / (float) m.th;
                    for (int c = 0; c < 4; c++) {
                        int[] k = CORNERS[s][c];
                        pose[i].transformPosition(v.set(b.p[0] + k[0] * b.p[3], b.p[1] + k[1] * b.p[4], b.p[2] + k[2] * b.p[5]));
                        vc.addVertex(pz, v.x, v.y, v.z).setColor(color).setUv(c == 0 || c == 3 ? u0 : u1, c < 2 ? v0 : v1)
                          .setOverlay(OverlayTexture.NO_OVERLAY).setLight(lit).setNormal(pz, n.x, n.y, n.z);
                    }
                }
            }
        }
    }

    // ── Particles ──
    private static int ticks;

    public static void tick(Minecraft mc) {
        if (mc.level == null || mc.player == null || mc.isPaused()) return;
        ticks++;
        boolean ask = ticks % 40 == 0;
        Set<UUID> seen = ask ? new HashSet<>() : null;
        for (Player p : mc.level.players()) {
            boolean me = p == mc.player;
            if (ask && !me) seen.add(p.getUUID());
            if (p.isInvisible() || p.isSpectator() || p.isSleeping() || (!me && p.distanceToSqr(mc.player) > 32 * 32)) continue;
            if (me && mc.options.getCameraType().isFirstPerson()) continue;      // nothing in front of your own eyes
            CosmeticState.Wear w = wearOf(p);
            if (w == null) continue;
            if (p.getItemBySlot(EquipmentSlot.HEAD).isEmpty()) emit(mc, p, CosmeticModels.get(w.hat));
            emit(mc, p, CosmeticModels.get(w.wings));
            emit(mc, p, CosmeticModels.get(w.pet));
        }
        if (ask) CosmeticState.refresh(seen);
    }

    private static void emit(Minecraft mc, Player p, CosmeticModels.Model m) {
        if (m == null) return;
        float t = seconds(p);
        boolean head = m.mount.equals("head");
        Matrix4f at = null;
        for (CosmeticModels.Emitter e : m.emitters) {
            if (mc.level.getRandom().nextFloat() >= e.rate / 20f) continue;
            ParticleOptions kind = particle(e.type);
            if (kind == null) continue;
            if (at == null) {
                // Neck height of the player model (24 pixels at 15/16 size), lower when sneaking.
                at = new Matrix4f().rotateY(-(head ? p.getYHeadRot() : p.yBodyRot) * Mth.DEG_TO_RAD);
                if (head) at.rotateX(p.getXRot() * Mth.DEG_TO_RAD);
                at.scale(0.9375f / 16f);
                if (!head) at.mul(place(m, t));
            }
            float[] pt = e.pts[mc.level.getRandom().nextInt(e.pts.length)];
            Vector3f v = at.transformPosition(new Vector3f(pt[0], pt[1], pt[2]));
            double neck = p.getEyeHeight() - 0.215;
            double x = p.getX() + v.x, y = p.getY() + neck + v.y, z = p.getZ() + v.z;
            double fly = e.type.equals("portal") ? (mc.level.getRandom().nextDouble() - 0.5) * 0.8 : 0;
            mc.level.addParticle(kind, x, y, z, e.type.equals("note") ? mc.level.getRandom().nextDouble() : fly, fly == 0 ? 0 : -0.2, fly);
        }
    }

    private static ParticleOptions particle(String type) {
        if (type.equals("dust")) return DustParticleOptions.REDSTONE;
        String id = switch (type) {
            case "rain" -> "falling_water";
            case "honey" -> "falling_honey";
            case "dragon_breath" -> "reverse_portal";      // the real one takes extra settings that differ by version
            default -> type;
        };
        ParticleType<?> k = BuiltInRegistries.PARTICLE_TYPE.getValue(Identifier.withDefaultNamespace(id));
        return k instanceof ParticleOptions o ? o : null;
    }
}
