package com.iceymod.cosmetics;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.iceymod.network.IceyNetwork;
import com.iceymod.network.RemoteCapeManager;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.fabricmc.loader.api.FabricLoader;

/**
 * Who wears what. The local player's choice is
 * {@code <gameDir>/config/iceyclient/cosmetics.json}, written by the
 * launcher's Cosmetics page and looked at again every few seconds, so a
 * change there shows in a running game. Everyone else's comes from the
 * Icey network, asked for in one request for all players in sight.
 */
public final class CosmeticState {
    private CosmeticState() {}

    public static final class Wear { public String cape, hat, wings, pet; long capeAt;
        public String in(String slot) { return switch (slot) { case "cape" -> cape; case "hat" -> hat; case "wings" -> wings; default -> pet; }; }
        public void set(String slot, String id) {
            switch (slot) { case "cape" -> cape = id; case "hat" -> hat = id; case "wings" -> wings = id; default -> pet = id; }
        }
        public Wear copy() { Wear w = new Wear(); w.cape = cape; w.hat = hat; w.wings = wings; w.pet = pet; return w; }
        /** Puts something on (null: takes it off). A cape and wings share the back, so one takes the other off. */
        public void wear(String slot, String id) {
            set(slot, id);
            if (id != null && slot.equals("cape")) wings = null;
            if (id != null && slot.equals("wings")) cape = null;
        }
    }

    private static final Wear LOCAL = new Wear();
    private static long lastCheck, lastMtime = -1;

    public static Wear local() {
        long now = System.currentTimeMillis();
        if (now - lastCheck < 2000L) return LOCAL;
        lastCheck = now;
        try {
            Path p = dir().resolve("cosmetics.json");
            if (!Files.exists(p)) { LOCAL.cape = Files.exists(dir().resolve("cape.png")) ? "custom" : null; LOCAL.hat = null; LOCAL.wings = null; LOCAL.pet = null; lastMtime = -1; return LOCAL; }
            long m = Files.getLastModifiedTime(p).toMillis();
            if (m == lastMtime) return LOCAL;
            lastMtime = m;
            JsonObject o = JsonParser.parseString(new String(Files.readAllBytes(p), StandardCharsets.UTF_8)).getAsJsonObject();
            LOCAL.cape = str(o, "cape");
            LOCAL.hat = str(o, "hat");
            LOCAL.wings = str(o, "wings");
            LOCAL.pet = str(o, "pet");
        } catch (Throwable t) {
            System.out.println("[IceyMod] worn cosmetics unreadable: " + t);
        }
        return LOCAL;
    }

    private static Path dir() { return FabricLoader.getInstance().getGameDir().resolve("config").resolve("iceyclient"); }

    /** The player's own cape picture, kept beside the worn one so it can be put on again; null when there is none. */
    public static Path ownCape() {
        Path own = dir().resolve("cape-own.png");
        if (Files.isRegularFile(own)) return own;
        Path worn = dir().resolve("cape.png");
        return "custom".equals(local().cape) && Files.isRegularFile(worn) ? worn : null;
    }

    /** Puts something on from inside the game: the files the launcher writes, and a note to the launcher. */
    public static void change(String slot, String id) {
        String before = local().cape;
        try {
            Files.createDirectories(dir());
            Path cape = dir().resolve("cape.png"), own = dir().resolve("cape-own.png");
            if ("custom".equals(before) && Files.isRegularFile(cape)) Files.copy(cape, own, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            LOCAL.wear(slot, id);
            if (!java.util.Objects.equals(before, LOCAL.cape)) {
                if (LOCAL.cape == null) Files.deleteIfExists(cape);
                else if (LOCAL.cape.equals("custom")) Files.copy(own, cape, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                else try (java.io.InputStream in = CosmeticState.class.getResourceAsStream("/assets/iceymod/textures/cosmetics/cape/" + LOCAL.cape + ".png")) {
                    if (in != null) Files.write(cape, in.readAllBytes());
                }
                com.iceymod.cape.CapeLoader.refresh();
            }
            JsonObject o = new JsonObject();
            for (String s : new String[] { "cape", "hat", "wings", "pet" }) o.addProperty(s, LOCAL.in(s));
            Path p = dir().resolve("cosmetics.json");
            Files.write(p, o.toString().getBytes(StandardCharsets.UTF_8));
            lastMtime = Files.getLastModifiedTime(p).toMillis();
            com.iceymod.menu.MenuBridge.wear(o);
        } catch (Throwable t) {
            System.out.println("[IceyMod] cosmetics not saved: " + t);
        }
    }

    private static String str(JsonObject o, String k) {
        return o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsString() : null;
    }

    // ── Other players ──
    private static final Map<UUID, Wear> OTHERS = new ConcurrentHashMap<>();
    private static final Map<UUID, Long> ASKED = new ConcurrentHashMap<>();
    private static final long AGAIN_MS = 20_000L;
    private static volatile boolean busy;

    /** What another player wears, as far as it is known; null when nothing is. */
    public static Wear of(UUID uuid) { return uuid == null ? null : OTHERS.get(uuid); }

    /** Called now and then with everyone in sight; asks for the ones not asked for lately. */
    public static void refresh(Set<UUID> seen) {
        if (busy || seen.isEmpty()) return;
        long now = System.currentTimeMillis();
        Set<UUID> ask = new HashSet<>();
        for (UUID u : seen) {
            // Only real accounts (version 4 ids); bots and offline names have no cosmetics.
            if (u.version() != 4) continue;
            Long at = ASKED.get(u);
            if (at == null || now - at > AGAIN_MS) ask.add(u);
            if (ask.size() >= 100) break;
        }
        if (ask.isEmpty()) return;
        busy = true;
        for (UUID u : ask) ASKED.put(u, now);
        Thread t = new Thread(() -> {
            try {
                String body = IceyNetwork.fetchCosmetics(ask);
                if (body == null) {
                    // Not reached: sooner again than after an answer.
                    for (UUID u : ask) ASKED.put(u, now - AGAIN_MS + 5_000L);
                    return;
                }
                JsonObject all = JsonParser.parseString(body).getAsJsonObject().getAsJsonObject("cosmetics");
                for (UUID u : ask) {
                    JsonElement e = all.get(u.toString());
                    if (e == null || !e.isJsonObject()) {
                        Wear had = OTHERS.remove(u);
                        if (had != null && had.capeAt != 0L) RemoteCapeManager.forget(u);
                        continue;
                    }
                    JsonObject o = e.getAsJsonObject();
                    Wear w = new Wear();
                    w.cape = str(o, "cape");
                    w.hat = str(o, "hat");
                    w.wings = str(o, "wings");
                    w.pet = str(o, "pet");
                    w.capeAt = o.has("capeAt") ? o.get("capeAt").getAsLong() : 0L;
                    Wear before = OTHERS.put(u, w);
                    if ((before == null ? 0L : before.capeAt) != w.capeAt) RemoteCapeManager.forget(u);
                }
            } catch (Throwable ignored) {
                // The network is a nicety: without it nobody else's cosmetics show.
            } finally {
                busy = false;
            }
        }, "icey-cosmetics");
        t.setDaemon(true);
        t.start();
    }
}
