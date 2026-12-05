package com.iceymod.menu;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.iceymod.IceyMod;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;

/**
 * The places the main menu can be set in. Each is a piece of a real
 * Minecraft world kept as a 3D model (see SceneModel), with how it is lit
 * and the spots in it where friends can stand. A different one is picked
 * at every start of the game.
 */
public final class Scenes {
    private Scenes() {}

/** A place to stand, in blocks from where the player stands. */
    public static final class Spot {
        public final float x, y, z;
        Spot(float x, float y, float z) { this.x = x; this.y = y; this.z = z; }
    }

    public static final class Scene {
        public String id, name;
        /** How likely it rains or snows there at a start of the game (0..1), and whether it does this time. */
        public float rain, snowfall;
        public boolean raining, snowing;
        /** The light on the players here (RGB): a dark place dims them so they do not look pasted in. */
        public int light = 0xFFFFFF;
        /** How the place is lit: daylight strength and colour, how strong lamps are, the darkest it gets. */
        public float day = 1f, glow = 1f, ambient = 0.14f;
        public int sun = 0xFFFFFF;
        /** The colour of what the sun does not reach (the sky's own light). */
        public int shade = 0xA9C2EE;
        /** The air: its colour, where the haze starts and ends (blocks from the middle), how thick it gets. */
        public int fog = 0xA9C4E8;
        public float fogStart = 10f, fogEnd = 40f, fogMax = 0.8f;
        /** The sky behind everything, top and bottom. */
        public int skyTop = 0x5B8DD6, skyBottom = 0xBFD8F2;
        public final List<Spot> spots = new ArrayList<>();

        /** The place this one was made from (the one in the file), when it is a copy under some weather or time of day. */
        Scene base;
        /** How much of the night is in this light (0..1): the stars follow it. */
        public float night;
        /** Which light this is: stays the same while nothing about it changes. */
        public float stamp;

        Scene copy() {
            Scene s = new Scene();
            s.id = id; s.name = name; s.rain = rain; s.snowfall = snowfall;
            s.light = light; s.day = day; s.glow = glow; s.ambient = ambient; s.sun = sun; s.shade = shade;
            s.fog = fog; s.fogStart = fogStart; s.fogEnd = fogEnd; s.fogMax = fogMax; s.skyTop = skyTop; s.skyBottom = skyBottom;
            s.spots.addAll(spots);
            return s;
        }

        /** This place under today's weather: the same place, lit for rain or snowfall when the dice say so. */
        Scene withWeather(Random dice) {
            Scene s = copy();
            s.base = this;
            if (dice.nextFloat() < snowfall) s.snowing = true;
            else if (dice.nextFloat() < rain) s.raining = true;
            s.weather();
            return s;
        }

        /** Dims and greys this light for the weather it has. */
        void weather() {
            if (snowing) {
                fog = blend(fog, 0xE4ECF6, 0.35f * (1f - night * 0.8f)); fogStart = fogStart - 2f;
            } else if (raining) {
                day = day * 0.45f; ambient = ambient * 0.92f; glow = glow * 1.15f;
                float k = 1f - night * 0.7f;          // at night there is little left to grey
                sun = blend(sun, 0xB8C4D4, 0.7f * k); shade = blend(shade, 0x8C9AB0, 0.6f * k);
                fog = blend(fog, 0x8795A8, 0.75f * k); fogStart = fogStart - 3f; fogMax = Math.min(0.92f, fogMax + 0.1f);
                skyTop = blend(skyTop, 0x4A5566, 0.8f * k); skyBottom = blend(skyBottom, 0x8A96A6, 0.8f * k);
                light = blend(light, 0xB4BECC, 0.6f * k);
            }
        }

        /** 0 = a place in daylight, 1 = at dusk or dawn, 2 = at night, -1 = one without a sky that changes (the Nether, the End, underground). */
        int kind() {
            if (day <= 0.05f || "end_city".equals(id)) return -1;
            float lum = (0.299f * ((skyTop >> 16) & 0xFF) + 0.587f * ((skyTop >> 8) & 0xFF) + 0.114f * (skyTop & 0xFF)) / 255f;
            return lum < 0.1f ? 2 : lum < 0.35f ? 1 : 0;
        }
    }

    // ── Day and night ──
    /** How long a whole day in the menu takes. */
    private static final float DAY_SECONDS = 200f;
    private static final long T0 = System.currentTimeMillis();
    private static final Scene[] LOOK = { look(1.3f, 0xffedc4, 0xa6c4ff, 0.54f, 0.9f, 0xc6defa, 0x3f86ea, 0xc6defa, 0xfff6e6),
            look(1.0f, 0xff9a55, 0x8a80d0, 0.5f, 1.3f, 0xf2a47e, 0x2f3378, 0xf2a47e, 0xf6cdb8),
            look(0.5f, 0xa9bcff, 0x566cb4, 0.4f, 1.7f, 0x18244c, 0x050918, 0x18244c, 0xa9b6de) };
    private static Scene look(float day, int sun, int shade, float ambient, float glow, int fog, int skyTop, int skyBottom, int light) {
        Scene s = new Scene();
        s.day = day; s.sun = sun; s.shade = shade; s.ambient = ambient; s.glow = glow; s.fog = fog; s.skyTop = skyTop; s.skyBottom = skyBottom; s.light = light;
        return s;
    }

    /**
     * The place at this moment of the menu's day: daylight, dusk, night and dawn follow each other, starting
     * with the light the place was made in. Its weather stays. Places without a changing sky come back as they are.
     */
    public static Scene now(Scene today) {
        Scene base = today.base != null ? today.base : today;
        int kind = base.kind();
        if (kind < 0) return today;
        float start = kind == 0 ? 0.12f : kind == 1 ? 0.49f : 0.66f;
        float p = (start + (System.currentTimeMillis() - T0) / 1000f / DAY_SECONDS) % 1f;
        // day .. 0.40 > dusk 0.50 > night 0.58 .. 0.86 > dawn 0.93 > day 1.0
        int from, to; float t;
        if (p < 0.40f) { from = to = 0; t = 0; }
        else if (p < 0.50f) { from = 0; to = 1; t = (p - 0.40f) / 0.10f; }
        else if (p < 0.58f) { from = 1; to = 2; t = (p - 0.50f) / 0.08f; }
        else if (p < 0.86f) { from = to = 2; t = 0; }
        else if (p < 0.93f) { from = 2; to = 1; t = (p - 0.86f) / 0.07f; }
        else { from = 1; to = 0; t = (p - 0.93f) / 0.07f; }
        t = Math.round(t * t * (3 - 2 * t) * 90f) / 90f;                 // in small steps: each one is painted once
        Scene a = from == kind ? base : LOOK[from], b = to == kind ? base : LOOK[to];
        Scene s = base.copy();
        s.base = base;
        s.name = base.name.replaceAll(" at (Night|Dusk|Dawn)$", "");
        s.day = a.day + (b.day - a.day) * t; s.glow = a.glow + (b.glow - a.glow) * t; s.ambient = a.ambient + (b.ambient - a.ambient) * t;
        s.sun = blend(a.sun, b.sun, t); s.shade = blend(a.shade, b.shade, t); s.fog = blend(a.fog, b.fog, t);
        s.skyTop = blend(a.skyTop, b.skyTop, t); s.skyBottom = blend(a.skyBottom, b.skyBottom, t); s.light = blend(a.light, b.light, t);
        s.night = from == 2 && to == 2 ? 1f : to == 2 ? t : from == 2 ? 1f - t : 0f;
        s.raining = today.raining; s.snowing = today.snowing;
        s.weather();
        s.stamp = from * 100 + to * 10 + t;
        return s;
    }

    private static int blend(int a, int b, float t) {
        int r = Math.round(((a >> 16) & 0xFF) + (((b >> 16) & 0xFF) - ((a >> 16) & 0xFF)) * t);
        int g = Math.round(((a >> 8) & 0xFF) + (((b >> 8) & 0xFF) - ((a >> 8) & 0xFF)) * t);
        int bl = Math.round((a & 0xFF) + ((b & 0xFF) - (a & 0xFF)) * t);
        return (r << 16) | (g << 8) | bl;
    }

    private static final java.util.Map<String, Scene> TODAY = new java.util.HashMap<>();
    private static final Random DICE = new Random();
    /** The place as it is in this game session: the weather is rolled once per place and start. */
    public static synchronized Scene today(Scene base) {
        return TODAY.computeIfAbsent(base.id, k -> base.withWeather(DICE));
    }

    private static List<Scene> all;
    private static Scene current;

    public static synchronized List<Scene> all() {
        if (all != null) return all;
        List<Scene> list = new ArrayList<>();
        try {
            var res = Minecraft.getInstance().getResourceManager()
                    .getResource(Identifier.fromNamespaceAndPath(IceyMod.MOD_ID, "scenes/scenes.json"));
            if (res.isPresent()) {
                try (InputStreamReader r = new InputStreamReader(res.get().open(), StandardCharsets.UTF_8)) {
                    JsonArray arr = JsonParser.parseReader(r).getAsJsonArray();
                    for (JsonElement e : arr) {
                        JsonObject o = e.getAsJsonObject();
                        Scene s = new Scene();
                        s.id = o.get("id").getAsString();
                        s.name = o.get("name").getAsString();
                        s.rain = num(o, "rain", 0f); s.snowfall = num(o, "snowfall", 0f);
                        s.light = hex(o, "light", s.light);
                        s.sun = hex(o, "sun", s.sun);
                        s.shade = hex(o, "shade", s.shade);
                        s.fog = hex(o, "fog", s.fog);
                        s.skyTop = hex(o, "skyTop", s.skyTop);
                        s.skyBottom = hex(o, "skyBottom", s.skyBottom);
                        s.day = num(o, "day", s.day); s.glow = num(o, "glow", s.glow); s.ambient = num(o, "ambient", s.ambient);
                        s.fogStart = num(o, "fogStart", s.fogStart); s.fogEnd = num(o, "fogEnd", s.fogEnd); s.fogMax = num(o, "fogMax", s.fogMax);
                        for (JsonElement f : o.getAsJsonArray("spots")) {
                            JsonArray a = f.getAsJsonArray();
                            s.spots.add(new Spot(a.get(0).getAsFloat(), a.get(1).getAsFloat(), a.get(2).getAsFloat()));
                        }
                        if (s.id.matches("[a-z0-9_]{1,40}")) list.add(s);
                    }
                }
            }
        } catch (Throwable t) {
            System.out.println("[IceyMod] scenes not read: " + t);
        }
        all = list;
        return all;
    }

    private static int hex(JsonObject o, String key, int fallback) {
        try { return o.has(key) ? Integer.parseInt(o.get(key).getAsString(), 16) & 0xFFFFFF : fallback; } catch (Throwable t) { return fallback; }
    }
    private static float num(JsonObject o, String key, float fallback) {
        try { return o.has(key) ? o.get(key).getAsFloat() : fallback; } catch (Throwable t) { return fallback; }
    }

    /** The scene of this game session: chosen at the first call, never the one of the last session. */
    public static synchronized Scene current() {
        if (current != null) return current;
        List<Scene> list = all();
        if (list.isEmpty()) return null;
        String last = "";
        Path mark = FabricLoader.getInstance().getConfigDir().resolve("iceymod-scene.txt");
        try { if (Files.exists(mark)) last = Files.readString(mark, StandardCharsets.UTF_8).trim(); } catch (Throwable ignored) {}
        List<Scene> pool = new ArrayList<>();
        for (Scene s : list) if (!s.id.equals(last)) pool.add(s);
        if (pool.isEmpty()) pool = list;
        current = pool.get(new Random().nextInt(pool.size()));
        try { Files.writeString(mark, current.id, StandardCharsets.UTF_8); } catch (Throwable ignored) {}
        return current;
    }

    /** The next scene in the list (the "another place" button). */
    public static synchronized Scene next() {
        List<Scene> list = all();
        if (list.isEmpty()) return null;
        int i = current == null ? -1 : list.indexOf(current);
        current = list.get((i + 1) % list.size());
        try { Files.writeString(FabricLoader.getInstance().getConfigDir().resolve("iceymod-scene.txt"), current.id, StandardCharsets.UTF_8); } catch (Throwable ignored) {}
        return current;
    }
}
