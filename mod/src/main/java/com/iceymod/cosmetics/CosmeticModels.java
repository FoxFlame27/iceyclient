package com.iceymod.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.resources.Identifier;

/**
 * The hats and pets, read once from assets/iceymod/cosmetics.json. That
 * file and the textures beside it are written from the launcher's
 * src/utils/cosmetics-data.js (tools/export-cosmetics.js), so the game
 * draws exactly what the launcher's preview shows. Units are skin pixels,
 * measured from the neck (hats) or the pet's own middle; y is up, +z ahead.
 */
public final class CosmeticModels {
    private CosmeticModels() {}

    /** type: s spin, w swing, b bob, p pulse, k blink, h hop stretch. */
    public static final class Anim { public char type; public int axis; public float speed, amp, phase, on, period; }
    public static final class Box {
        public float[] p; public boolean glow; public int[][] uv;
        /** For a side that is partly inside another box: the pieces that can be seen (tools/export-cosmetics.js). Null: all of it. */
        public final float[][][] cut = new float[6][][];
    }
    public static final class Part {
        public int parent;
        public float[] pivot, rot;
        public float alpha = -1f;
        /** Hangs loose on something `still`: leans away from the legs while the player runs. */
        public boolean lean;
        public Anim[] anim;
        public Box[] boxes;
    }
    public static final class Emitter { public String type; public float rate; public float[][] pts; }
    public static final class Model {
        public String id, slot, mount;
        public float[] offset;
        public float scale = 1f, hopH, hopSpeed;
        public int tw, th;
        public boolean seeThrough;
        /** Worn on the back, but not wings: does not fold while the player runs. */
        public boolean still;
        public Identifier texture;
        public Part[] parts;
        public Emitter[] emitters;
    }

    /** Everything there is, capes too, in the order the launcher shows it. */
    public static final class Item { public String id, slot, name, desc; }

    private static Map<String, Model> models;
    private static final java.util.List<Item> ITEMS = new java.util.ArrayList<>();

    public static java.util.List<Item> items() {
        if (models == null) models = load();
        return ITEMS;
    }

    public static Model get(String id) {
        if (id == null) return null;
        if (models == null) models = load();
        return models.get(id);
    }

    private static float f(JsonObject o, String k, float d) { return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsFloat() : d; }
    private static float[] vec(JsonElement e) {
        JsonArray a = e.getAsJsonArray();
        float[] v = new float[a.size()];
        for (int i = 0; i < v.length; i++) v[i] = a.get(i).getAsFloat();
        return v;
    }

    private static Map<String, Model> load() {
        Map<String, Model> out = new HashMap<>();
        try (InputStream in = CosmeticModels.class.getResourceAsStream("/assets/iceymod/cosmetics.json")) {
            if (in == null) { System.out.println("[IceyMod] cosmetics.json missing"); return out; }
            JsonObject root = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            for (JsonElement e : root.getAsJsonArray("list")) {
                JsonObject o = e.getAsJsonObject();
                Item i = new Item();
                i.id = o.get("id").getAsString(); i.slot = o.get("slot").getAsString();
                i.name = o.get("name").getAsString(); i.desc = o.has("desc") ? o.get("desc").getAsString() : "";
                ITEMS.add(i);
            }
            for (JsonElement e : root.getAsJsonArray("items")) {
                Model m = model(e.getAsJsonObject());
                out.put(m.id, m);
            }
        } catch (Throwable t) {
            System.out.println("[IceyMod] cosmetics.json unreadable: " + t);
        }
        return out;
    }

    private static Model model(JsonObject o) {
        Model m = new Model();
        m.id = o.get("id").getAsString();
        m.slot = o.get("slot").getAsString();
        m.mount = o.get("mount").getAsString();
        m.still = o.has("still") && o.get("still").getAsBoolean();
        m.texture = Identifier.fromNamespaceAndPath("iceymod", "textures/cosmetics/" + m.id + ".png");
        if (o.has("offset")) m.offset = vec(o.get("offset"));
        m.scale = f(o, "scale", 1f);
        if (o.has("hop")) { JsonObject h = o.getAsJsonObject("hop"); m.hopH = f(h, "h", 0f); m.hopSpeed = f(h, "speed", 0f); }
        m.tw = o.get("tw").getAsInt();
        m.th = o.get("th").getAsInt();
        JsonArray parts = o.getAsJsonArray("parts");
        m.parts = new Part[parts.size()];
        for (int i = 0; i < m.parts.length; i++) {
            JsonObject po = parts.get(i).getAsJsonObject();
            Part p = m.parts[i] = new Part();
            p.parent = po.get("parent").getAsInt();
            p.pivot = vec(po.get("pivot"));
            p.rot = vec(po.get("rot"));
            p.alpha = f(po, "alpha", -1f);
            p.lean = po.has("lean") && po.get("lean").getAsBoolean();
            if (p.alpha >= 0f) m.seeThrough = true;
            JsonArray an = po.getAsJsonArray("anim");
            p.anim = new Anim[an.size()];
            for (int k = 0; k < p.anim.length; k++) {
                JsonObject ao = an.get(k).getAsJsonObject();
                Anim a = p.anim[k] = new Anim();
                switch (ao.get("t").getAsString()) {
                    case "spin" -> a.type = 's';
                    case "swing" -> a.type = 'w';
                    case "bob" -> a.type = 'b';
                    case "pulse" -> a.type = 'p';
                    case "hopstretch" -> a.type = 'h';
                    default -> a.type = 'k';
                }
                String axis = ao.has("axis") ? ao.get("axis").getAsString() : "y";
                a.axis = axis.equals("x") ? 0 : axis.equals("z") ? 2 : 1;
                a.speed = f(ao, "speed", 0f); a.amp = f(ao, "amp", 0f); a.phase = f(ao, "phase", 0f);
                a.on = f(ao, "on", 0f); a.period = f(ao, "period", 1f);
            }
            JsonArray bx = po.getAsJsonArray("boxes");
            p.boxes = new Box[bx.size()];
            for (int k = 0; k < p.boxes.length; k++) {
                JsonObject bo = bx.get(k).getAsJsonObject();
                Box b = p.boxes[k] = new Box();
                b.p = vec(bo.get("p"));
                b.glow = bo.get("g").getAsInt() != 0;
                JsonArray uv = bo.getAsJsonArray("uv");
                b.uv = new int[6][];
                for (int s = 0; s < 6; s++) {
                    if (uv.get(s).isJsonNull()) continue;
                    JsonArray r = uv.get(s).getAsJsonArray();
                    b.uv[s] = new int[] { r.get(0).getAsInt(), r.get(1).getAsInt(), r.get(2).getAsInt(), r.get(3).getAsInt() };
                }
                if (bo.has("cut")) for (var en : bo.getAsJsonObject("cut").entrySet()) {
                    JsonArray c = en.getValue().getAsJsonArray();
                    float[][] left = b.cut[Integer.parseInt(en.getKey())] = new float[c.size()][];
                    for (int q = 0; q < left.length; q++) left[q] = vec(c.get(q));
                }
            }
        }
        JsonArray em = o.getAsJsonArray("particles");
        m.emitters = new Emitter[em.size()];
        for (int i = 0; i < m.emitters.length; i++) {
            JsonObject eo = em.get(i).getAsJsonObject();
            Emitter e = m.emitters[i] = new Emitter();
            e.type = eo.get("type").getAsString();
            e.rate = f(eo, "rate", 1f);
            JsonArray pts = eo.getAsJsonArray("pts");
            e.pts = new float[pts.size()][];
            for (int k = 0; k < e.pts.length; k++) e.pts[k] = vec(pts.get(k));
        }
        return m;
    }
}
