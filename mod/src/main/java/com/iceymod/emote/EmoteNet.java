package com.iceymod.emote;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.iceymod.network.IceyNetwork;
import java.net.http.HttpResponse;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.player.Player;

/**
 * The emotes of the players around. One question at a time goes to the Icey
 * network, naming the Icey players in sight; it is answered the moment one
 * of them starts or stops an emote, or after 25 seconds with nothing. With
 * no other Icey player nearby nothing is asked at all.
 */
final class EmoteNet {
    private EmoteNet() {}

    private static final double NEAR = 64 * 64;
    private static volatile Set<UUID> near = Set.of();
    private static volatile boolean running;
    private static volatile CompletableFuture<HttpResponse<String>> asked;
    private static final Map<UUID, Long> SEEN = new ConcurrentHashMap<>();
    /** When a player was last known to use Icey Client: one missed sign of life does not cut them off. */
    private static final Map<UUID, Long> ICEY = new ConcurrentHashMap<>();
    private static final long KEEP_MS = 180_000;
    /** Everything up to here has been heard. Kept while nobody is near, so that an end is not missed either. */
    private static long heard;
    private static int ticks;

    static void nobody() { SEEN.clear(); set(Set.of()); }
    /** Out of sight: what they do is shown again when they are back. */
    static void forget(UUID who) { if (SEEN.remove(who) != null) again = true; }
    private static boolean again;

    static void tick(Minecraft mc) {
        if (++ticks % 20 != 0) return;
        Set<UUID> real = new HashSet<>(), icey = new HashSet<>();
        for (Player p : mc.level.players()) {
            UUID u = p.getUUID();
            // Only real accounts (version 4 ids); bots and offline names have no emotes.
            if (p != mc.player && u.version() == 4 && p.distanceToSqr(mc.player) < NEAR && real.size() < 100) real.add(u);
        }
        IceyNetwork.warmPresence(real);
        long now = System.currentTimeMillis();
        for (UUID u : real) {
            if (IceyNetwork.isOnline(u)) ICEY.put(u, now);
            Long last = ICEY.get(u);
            if (last != null && now - last < KEEP_MS) icey.add(u);
        }
        set(icey);
    }

    private static void set(Set<UUID> now) {
        if (!now.equals(near) || again) {
            again = false;
            near = new HashSet<>(now);                   // a new set, so the listener asks from the start
            CompletableFuture<?> f = asked;
            if (f != null) f.cancel(true);               // ask again, for the ones who are here now
        }
        // Looked at every second: a listener that was just ending when someone came is started again.
        if (now.isEmpty() || running) return;
        running = true;
        Thread t = new Thread(EmoteNet::listen, "icey-emotes");
        t.setDaemon(true);
        t.start();
    }

    private static void listen() {
        try {
            int failed = 0;
            boolean all = true;                  // first what everyone is doing now, then only what is new
            Set<UUID> of = Set.of();
            while (!near.isEmpty()) {
                Set<UUID> who = near;
                if (who != of) { of = who; all = true; }
                long wait = 0;
                try {
                    CompletableFuture<HttpResponse<String>> f = asked = IceyNetwork.askEmotes(who, all ? 0 : heard);
                    if (near != who) f.cancel(true);
                    HttpResponse<String> res = f.get(40, TimeUnit.SECONDS);
                    if (res.statusCode() == 200) {
                        JsonObject o = JsonParser.parseString(res.body()).getAsJsonObject();
                        failed = 0;
                        // After asking for everyone: once more from where it left off, for the ends that came meanwhile.
                        if (!all || heard == 0) heard = o.get("seq").getAsLong();
                        all = false;
                        for (Map.Entry<String, JsonElement> en : o.getAsJsonObject("emotes").entrySet()) take(UUID.fromString(en.getKey()), en.getValue().getAsJsonObject());
                    } else wait = res.statusCode() == 404 ? 300_000 : pause(++failed);          // a server without emotes yet
                } catch (java.util.concurrent.CancellationException e) {
                    continue;
                } catch (Throwable t) {
                    if (near == who) wait = pause(++failed);
                } finally { asked = null; }
                if (wait > 0) Thread.sleep(wait);
            }
        } catch (InterruptedException ignored) {
        } finally { running = false; }
    }

    /** One, two, four ... at most 15 seconds: a short hiccup costs no emote. */
    private static long pause(int failed) { return Math.min(15_000L, 500L << Math.min(failed, 5)); }

    private static void take(UUID who, JsonObject o) {
        long seq = o.get("seq").getAsLong();
        Long before = SEEN.put(who, seq);
        if (before != null && before >= seq) return;
        Emotes.Emote e = o.has("id") && o.get("id").isJsonPrimitive() ? Emotes.get(o.get("id").getAsString()) : null;
        float ago = o.get("ago").getAsLong() / 1000f;
        Minecraft.getInstance().execute(() -> Emotes.remote(who, e, ago));
    }
}
