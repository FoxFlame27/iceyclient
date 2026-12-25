package com.iceymod.emote;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.iceymod.compat.Chat;
import com.iceymod.menu.MenuBridge;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.Player;

/**
 * Emotes: who does which one right now, and what the body looks like while
 * doing it. The movements come from the launcher's own list
 * (src/utils/emotes-data.js, sampled by tools/export-cosmetics.js), so the
 * Emotes page there and the game show the same.
 *
 * An emote is only drawn: the server knows nothing about it. Some go on while
 * the player walks, jumps or flies; the others end with the first step.
 */
public final class Emotes {
    private Emotes() {}

    public static final int PLACES = 8;
    private static final float FADE = 0.18f;
    private static final int POS = 0, TURN = 1, TORSO = 2, HEAD = 3;
    private static final String[] CHANNELS = { "pos", "turn", "torso", "head", "ra", "la", "rl", "ll" };

    public static final class Emote {
        public String id = "", name = "", desc = "";
        public float len = 1f, at, yaw;
        public boolean loop;
        /** The player can move meanwhile, with walking legs or with the emote's own. */
        public boolean move, legs;
        /** The body faces away from where it goes. */
        public boolean back;
        /** Per channel three numbers a moment, or just three when it stays the same, or null. */
        final float[][] ch = new float[CHANNELS.length][];

        private void read(int c, float t, float[] out) {
            float[] v = ch[c];
            if (v == null) { out[0] = out[1] = out[2] = 0f; return; }
            if (v.length == 3) { out[0] = v[0]; out[1] = v[1]; out[2] = v[2]; return; }
            float u = loop ? ((t % len) + len) % len : Math.max(0f, Math.min(len, t));
            int n = v.length / 3 - 1;
            float f = u / len * n;
            int i = Math.min(n - 1, (int) f);
            f -= i;
            for (int k = 0; k < 3; k++) out[k] = v[i * 3 + k] + (v[i * 3 + 3 + k] - v[i * 3 + k]) * f;
        }
    }

    /** How far the body is off the ground at a moment. */
    public static float lift(Emote e, float t) { float[] v = new float[3]; e.read(POS, t, v); return Math.max(0f, v[1]); }

    // ── The list ──
    private static Map<String, Emote> all;
    private static String[] standard = new String[PLACES];

    private static Map<String, Emote> all() {
        if (all != null) return all;
        Map<String, Emote> m = new LinkedHashMap<>();
        try (InputStream in = Emotes.class.getResourceAsStream("/assets/iceymod/emotes.json")) {
            JsonObject o = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            for (JsonElement el : o.getAsJsonArray("list")) {
                JsonObject q = el.getAsJsonObject();
                Emote e = new Emote();
                e.id = q.get("id").getAsString(); e.name = q.get("name").getAsString(); e.desc = q.get("desc").getAsString();
                e.len = q.get("len").getAsFloat(); e.loop = q.get("loop").getAsBoolean();
                e.move = q.get("move").getAsInt() > 0; e.legs = q.get("move").getAsInt() == 1; e.back = q.get("move").getAsInt() == 3;
                e.at = q.get("at").getAsFloat(); e.yaw = q.get("yaw").getAsFloat();
                JsonObject ch = q.getAsJsonObject("ch");
                for (int i = 0; i < CHANNELS.length; i++) {
                    if (!ch.has(CHANNELS[i])) continue;
                    JsonArray a = ch.getAsJsonArray(CHANNELS[i]);
                    float[] v = new float[a.size()];
                    for (int k = 0; k < v.length; k++) v[k] = a.get(k).getAsFloat();
                    e.ch[i] = v;
                }
                m.put(e.id, e);
            }
            standard = places(o.getAsJsonArray("wheel"), m);
        } catch (Throwable t) {
            System.out.println("[IceyMod] emotes not loaded: " + t);
        }
        return all = m;
    }

    public static List<Emote> list() { return new ArrayList<>(all().values()); }
    public static Emote get(String id) { return id == null ? null : all().get(id); }

    // ── The wheel ── written by the launcher for every installation, and here when it is changed in the game.
    private static String[] wheel;
    private static long wheelCheck, wheelTime = -1;
    /** The key the file names for the wheel, null when it names none. */
    static String fileKey;
    private static long savedAt;

    private static Path file() { return FabricLoader.getInstance().getConfigDir().resolve("iceyclient").resolve("emotes.json"); }

    private static String[] places(JsonArray a, Map<String, Emote> known) {
        String[] out = new String[PLACES];
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < PLACES && i < a.size(); i++) {
            if (!a.get(i).isJsonPrimitive()) continue;
            String id = a.get(i).getAsString();
            if (known.containsKey(id) && seen.add(id)) out[i] = id;
        }
        return out;
    }

    /** Eight ids, null where a place is empty. */
    public static String[] wheel() {
        long now = System.currentTimeMillis();
        if (wheel != null && now - wheelCheck < 2000) return wheel;
        wheelCheck = now;
        Map<String, Emote> known = all();
        try {
            Path p = file();
            if (!Files.exists(p)) { wheelTime = -1; return wheel = standard.clone(); }
            long m = Files.getLastModifiedTime(p).toMillis();
            if (wheel != null && m == wheelTime) return wheel;
            wheelTime = m;
            JsonObject o = JsonParser.parseString(Files.readString(p, StandardCharsets.UTF_8)).getAsJsonObject();
            // Written by the launcher before it heard of the last change here: the next one has it.
            if (wheel != null && o.has("at") && o.get("at").getAsLong() < savedAt) return wheel;
            fileKey = o.has("key") && o.get("key").isJsonPrimitive() ? o.get("key").getAsString() : null;
            wheel = places(o.getAsJsonArray("wheel"), known);
        } catch (Throwable t) {
            if (wheel == null) wheel = standard.clone();
        }
        return wheel;
    }

    public static int placeOf(String id) {
        String[] w = wheel();
        for (int i = 0; i < PLACES; i++) if (id != null && id.equals(w[i])) return i;
        return -1;
    }

    /** Puts an emote on a place of the wheel (null empties it) and tells the launcher. */
    public static void place(int at, String id) {
        String[] w = wheel().clone();
        int from = placeOf(id);
        if (from >= 0) w[from] = null;
        w[at] = id;
        wheel = w;
        save();
    }

    /** Writes wheel and key, with the time: the launcher takes over what is newer than its own. */
    static void save() {
        String[] w = wheel();
        try {
            JsonArray a = new JsonArray();
            for (String s : w) a.add(s);
            JsonObject o = new JsonObject();
            o.add("wheel", a);
            o.addProperty("key", fileKey = EmoteKey.name());
            o.addProperty("at", savedAt = System.currentTimeMillis());
            Files.createDirectories(file().getParent());
            Files.writeString(file(), o.toString(), StandardCharsets.UTF_8);
            wheelTime = Files.getLastModifiedTime(file()).toMillis();
            MenuBridge.wheel(a, fileKey);
        } catch (Throwable t) {
            System.out.println("[IceyMod] emote wheel not saved: " + t);
        }
    }

    // ── Who is doing what ──
    private static final class Playing {
        Emote e;
        long start;              // nanoTime
        long ending;             // nanoTime of the moment it began to fade out, 0 while it goes on
        int ticks;
        /** For how many ticks someone else has been doing what ends an emote. */
        int off;
        /** How far the body is turned away from the look (degrees, to the left), now and a tick ago. */
        float face, faceBefore;
        long faceAt;
        float facing() { return faceBefore + (face - faceBefore) * Math.max(0f, Math.min(1f, (System.nanoTime() - faceAt) / 5e7f)); }
        float time() { return (System.nanoTime() - start) / 1e9f; }
        float weight() {
            float w = Math.min(1f, time() / FADE);
            if (ending != 0) w = Math.min(w, 1f - (System.nanoTime() - ending) / 1e9f / FADE);
            w = Math.max(0f, w);
            return w * w * (3f - 2f * w);
        }
    }
    private static final Map<UUID, Playing> PLAYING = new ConcurrentHashMap<>();
    private static int ticks;
    private static CameraType camera;        // the view an emote switched to, null when it did not

    /** The local player starts an emote. */
    public static void start(Minecraft mc, Emote e) {
        Player p = mc.player;
        if (p == null || e == null) return;
        if (busy(p)) { Chat.message(Component.literal("\u00A7b[Icey] \u00A7fStand on the ground to do an emote"), true); return; }
        begin(p.getUUID(), e, 0f);
        if (mc.options.getCameraType().isFirstPerson()) {
            mc.options.setCameraType(camera = CameraType.THIRD_PERSON_FRONT);
        }
        if (e.move && e.loop) Chat.message(Component.literal("\u00A7fYou can move! Sneak to stop"), true);
        MenuBridge.emote(p.getUUID().toString(), e.id);
    }

    /** The legs do what the emote says and do not swing with the steps: what hangs on the back needs no room for them. */
    public static boolean ownLegs(UUID who) {
        Playing q = PLAYING.get(who);
        return q != null && q.e.move && !q.e.legs;
    }

    /** How far (in blocks) an emote holds a player off the ground now: the name goes up with the head. */
    public static float raised(UUID who) {
        Playing q = PLAYING.get(who);
        return q == null ? 0f : lift(q.e, q.time()) * q.weight() * 0.9375f / 16f;
    }

    /** Another player did (null: stopped); {@code ago} seconds back. */
    static void remote(UUID who, Emote e, float ago) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || who.equals(mc.player.getUUID())) return;
        if (e == null) { end(PLAYING.get(who)); return; }
        if (!e.loop && ago > e.len - 0.2f) return;
        begin(who, e, ago);
    }

    private static void begin(UUID who, Emote e, float ago) {
        Playing q = new Playing();
        q.e = e;
        q.start = System.nanoTime() - (long) (ago * 1e9);
        PLAYING.put(who, q);
    }
    private static void end(Playing q) { if (q != null && q.ending == 0) q.ending = System.nanoTime(); }

    public static boolean isPlaying(UUID who) {
        Playing q = PLAYING.get(who);
        return q != null && q.ending == 0;
    }

    private static boolean busy(Player p) {
        return p.isPassenger() || p.isSleeping() || p.isFallFlying() || p.isSwimming() || p.isSpectator() || !p.isAlive();
    }

    /** Twenty times a second: ends what is over, and what the player broke off by doing something. */
    public static void tick(Minecraft mc) {
        if (++ticks % 10 == 0) EmoteKey.tick();
        if (mc.level == null || mc.player == null) { PLAYING.clear(); camera = null; EmoteNet.nobody(); return; }
        for (Map.Entry<UUID, Playing> en : PLAYING.entrySet()) {
            Playing q = en.getValue();
            Player p = mc.level.getPlayerByUUID(en.getKey());
            boolean me = p == mc.player;
            if (p == null) { PLAYING.remove(en.getKey()); EmoteNet.forget(en.getKey()); continue; }
            if (q.ending != 0) { if (q.weight() <= 0f) PLAYING.remove(en.getKey(), q); continue; }
            q.ticks++;
            // The body faces where the player looks, so the emote is seen from the front.
            p.yBodyRot = p.getYHeadRot();
            double dx = p.getX() - p.xo, dy = p.getY() - p.yo, dz = p.getZ() - p.zo;
            // Someone else's last steps are still being caught up with when their emote arrives.
            boolean moved = q.ticks > (me ? 2 : 8) && (dx * dx + dz * dz > 0.0016 || Math.abs(dy) > 0.08);
            q.faceBefore = q.face;
            q.faceAt = System.nanoTime();
            if (q.e.back && dx * dx + dz * dz > 0.0004) {
                double away = Math.toDegrees(Math.atan2(dx, -dz));                 // the yaw opposite to the step
                q.face += (float) Math.IEEEremainder(p.yBodyRot - away - q.face, 360) * 0.4f;
            }
            // Walking towards the camera is hard to steer: from the first step on it looks over the shoulder.
            if (me && moved && q.e.move && camera == CameraType.THIRD_PERSON_FRONT && mc.options.getCameraType() == camera)
                mc.options.setCameraType(camera = CameraType.THIRD_PERSON_BACK);
            boolean broken = moved && !q.e.move || busy(p) || p.isShiftKeyDown() || p.hurtTime > 0;
            if (me && !broken) {
                var o = mc.options;
                broken = !q.e.move && (o.keyUp.isDown() || o.keyDown.isDown() || o.keyLeft.isDown() || o.keyRight.isDown() || o.keyJump.isDown())
                        || o.keyAttack.isDown() || o.keyUse.isDown();
            }
            // Someone else's own game says when they stop. Only when that never comes (they lost
            // the network) it ends here, after a second; a jerk on the way here does not end it.
            if (!me) broken = (q.off = broken ? q.off + 1 : 0) > 20;
            boolean over = !q.e.loop && q.time() >= q.e.len - FADE;
            if (!broken && !over) continue;
            end(q);
            if (!me) continue;
            if (broken) MenuBridge.emote(p.getUUID().toString(), "");
            if (camera != null && mc.options.getCameraType() == camera) mc.options.setCameraType(CameraType.FIRST_PERSON);
            camera = null;
        }
        EmoteNet.tick(mc);
    }

    // ── From a moment of an emote to the six parts of a body ──
    // Skin pixels, x to the player's left, y up, z to the front, measured from the neck; the same sums as EMOTES.parts in emotes-data.js.
    public static final int P_HEAD = 0, P_BODY = 1, P_RIGHT_ARM = 2, P_LEFT_ARM = 3, P_RIGHT_LEG = 4, P_LEFT_LEG = 5;
    private static final float[][] PIVOT = { { 0, 0, 0 }, { 0, 0, 0 }, { -5, -2, 0 }, { 5, -2, 0 }, { -1.9f, -12, 0 }, { 1.9f, -12, 0 } };
    private static final float HIP = -12f;

    public static final class Part {
        public final float[] p = new float[3];
        /** The turn, row by row. */
        public float[] r;
    }

    private static float[] rot(float[] v) {
        double d = Math.PI / 180;
        float a = (float) Math.cos(v[0] * d), b = (float) Math.sin(v[0] * d), c = (float) Math.cos(v[1] * d), s = (float) Math.sin(v[1] * d), e = (float) Math.cos(v[2] * d), f = (float) Math.sin(v[2] * d);
        return new float[] { e * c, e * s * b - f * a, e * s * a + f * b, f * c, f * s * b + e * a, f * s * a - e * b, -s, c * b, c * a };
    }
    private static float[] mul(float[] a, float[] b) {
        float[] m = new float[9];
        for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) m[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
        return m;
    }
    private static void ap(float[] m, float[] v) {
        float x = v[0], y = v[1], z = v[2];
        for (int r = 0; r < 3; r++) v[r] = m[r * 3] * x + m[r * 3 + 1] * y + m[r * 3 + 2] * z;
    }

    public static Part[] parts(Emote e, float t) { return parts(e, t, 0f, 0f, 0f, 0f); }

    /** Turned by {@code face} degrees, with the legs swung by walking (degrees) as far as {@code walk} says. */
    private static Part[] parts(Emote e, float t, float face, float rightLeg, float leftLeg, float walk) {
        float[] pos = new float[3], v = new float[3];
        e.read(POS, t, pos);
        e.read(TURN, t, v);
        float[] whole = rot(v);
        if (face != 0f) whole = mul(rot(new float[] { 0f, face, 0f }), whole);
        e.read(TORSO, t, v);
        float[] torso = rot(v);
        Part[] out = new Part[6];
        for (int i = 0; i < 6; i++) {
            Part q = out[i] = new Part();
            q.p[0] = PIVOT[i][0]; q.p[1] = PIVOT[i][1] - HIP; q.p[2] = PIVOT[i][2];
            float[] m = torso;
            if (i != P_BODY) {
                e.read(i == P_HEAD ? HEAD : HEAD + i - 1, t, v);
                if (walk > 0f && i >= P_RIGHT_LEG) {
                    for (int k = 0; k < 3; k++) v[k] *= 1f - walk;
                    v[0] += walk * (i == P_RIGHT_LEG ? rightLeg : leftLeg);
                }
                m = rot(v);
            }
            if (i < P_RIGHT_LEG) {
                ap(torso, q.p);
                if (i != P_BODY) m = mul(torso, m);
            }
            ap(whole, q.p);
            q.p[0] += pos[0]; q.p[1] += pos[1] + HIP; q.p[2] += pos[2];
            q.r = mul(whole, m);
        }
        return out;
    }

    // ── On the game's own model ── which has y down and looks along -z.
    private static float turn(float from, float to, float w) {
        float d = (float) Math.IEEEremainder(to - from, 2 * Math.PI);
        return from + d * w;
    }
    private static void put(ModelPart m, Part q, float w) {
        float[] r = q.r;
        float y = (float) Math.asin(Math.max(-1f, Math.min(1f, -r[6]))), x, z;
        if (Math.abs(r[6]) > 0.99999f) { x = (float) Math.atan2(-r[5], r[4]); z = 0f; }
        else { x = (float) Math.atan2(r[7], r[8]); z = (float) Math.atan2(r[3], r[0]); }
        m.x += (q.p[0] - m.x) * w; m.y += (-q.p[1] - m.y) * w; m.z += (-q.p[2] - m.z) * w;
        m.xRot = turn(m.xRot, x, w); m.yRot = turn(m.yRot, -y, w); m.zRot = turn(m.zRot, -z, w);
    }

    private static Playing of(int entityId) {
        if (entityId < 0 || PLAYING.isEmpty()) return null;
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || !(mc.level.getEntity(entityId) instanceof Player p)) return null;
        return PLAYING.get(p.getUUID());
    }

    /** After the game has posed a player's body, armor or cape. */
    public static void pose(HumanoidModel<?> m, int entityId, float walkSpeed) {
        Playing q = of(entityId);
        if (q == null) return;
        float w = q.weight();
        if (w <= 0f) return;
        float walk = q.e.legs ? Math.max(0f, Math.min(1f, walkSpeed * 2f)) : 0f;
        Part[] p = parts(q.e, q.time(), q.facing(), (float) Math.toDegrees(m.rightLeg.xRot), (float) Math.toDegrees(m.leftLeg.xRot), walk);
        put(m.head, p[P_HEAD], w);
        put(m.body, p[P_BODY], w);
        put(m.rightArm, p[P_RIGHT_ARM], w);
        put(m.leftArm, p[P_LEFT_ARM], w);
        put(m.rightLeg, p[P_RIGHT_LEG], w);
        put(m.leftLeg, p[P_LEFT_LEG], w);
    }

    /** An elytra hangs on the body. */
    public static void poseBack(ModelPart root, int entityId) {
        Playing q = of(entityId);
        if (q == null) return;
        float w = q.weight();
        if (w > 0f) put(root, parts(q.e, q.time(), q.facing(), 0f, 0f, 0f)[P_BODY], w);
    }
}
