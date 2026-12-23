package com.iceymod.menu;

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
 * The places the main menu can be set in, each a rendered view of a piece
 * of a Minecraft world (see ScenePicture). A different one is picked at
 * every start of the game.
 */
public final class Scenes {
    private Scenes() {}

    public static final class Scene {
        public String id, name;
        /** What moves in the air: "snow", "fireflies", "dust" or nothing. */
        public String air = "";
        /** The light on the player here (RGB), so the figure belongs to the place. */
        public int light = 0xFFFFFF;
        /** Where the player stands in the picture, as parts of its width and height. */
        public float feetX = 0.58f, feetY = 0.885f, headY = 0.387f;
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
                    for (JsonElement e : JsonParser.parseReader(r).getAsJsonArray()) {
                        JsonObject o = e.getAsJsonObject();
                        Scene s = new Scene();
                        s.id = o.get("id").getAsString();
                        s.name = o.get("name").getAsString();
                        if (o.has("air")) s.air = o.get("air").getAsString();
                        if (o.has("light")) s.light = Integer.parseInt(o.get("light").getAsString(), 16) & 0xFFFFFF;
                        if (o.has("feetX")) s.feetX = o.get("feetX").getAsFloat();
                        if (o.has("feetY")) s.feetY = o.get("feetY").getAsFloat();
                        if (o.has("headY")) s.headY = o.get("headY").getAsFloat();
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

    private static Path mark() { return FabricLoader.getInstance().getConfigDir().resolve("iceymod-scene.txt"); }
    private static void remember() { try { Files.writeString(mark(), current.id, StandardCharsets.UTF_8); } catch (Throwable ignored) {} }

    /** The scene of this game session: chosen at the first call, never the one of the last session. */
    public static synchronized Scene current() {
        if (current != null) return current;
        List<Scene> list = all();
        if (list.isEmpty()) return null;
        String last = "";
        try { if (Files.exists(mark())) last = Files.readString(mark(), StandardCharsets.UTF_8).trim(); } catch (Throwable ignored) {}
        List<Scene> pool = new ArrayList<>();
        for (Scene s : list) if (!s.id.equals(last)) pool.add(s);
        if (pool.isEmpty()) pool = list;
        current = pool.get(new Random().nextInt(pool.size()));
        remember();
        return current;
    }

    /** The one after the current one, without going there. */
    public static synchronized Scene peekNext() {
        List<Scene> list = all();
        return list.isEmpty() ? null : list.get(((current == null ? -1 : list.indexOf(current)) + 1) % list.size());
    }

    /** On to the next scene in the list (the "another place" button). */
    public static synchronized Scene next() {
        Scene n = peekNext();
        if (n != null) { current = n; remember(); }
        return n;
    }
}
