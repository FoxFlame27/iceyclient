package com.iceymod.network;

import com.mojang.blaze3d.platform.NativeImage;
import java.io.ByteArrayInputStream;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;

/**
 * Per-player cape registry. When the cape mixin asks for another
 * player's cape Identifier:
 *   - cache hit → return it.
 *   - none found a moment ago → return null (looked for again after a while).
 *   - otherwise → schedule a background fetch from the Icey network,
 *     decode the PNG, register it as a texture on the render thread,
 *     and populate the cache.
 *
 * <p>The first render after a player joins is a no-op while the fetch
 * is in flight; the next frame after the texture lands picks it up.
 */
public final class RemoteCapeManager {

    private static final ConcurrentHashMap<UUID, Identifier> capes = new ConcurrentHashMap<>();
    private static final Set<UUID> pending = ConcurrentHashMap.newKeySet();
    private static final long AGAIN_MS = 120_000L;
    private static final Map<UUID, Long> failed = new ConcurrentHashMap<>();
    /** Counts a player's changes, so a picture asked for before the last one is not kept. */
    private static final Map<UUID, Integer> changes = new ConcurrentHashMap<>();

    private RemoteCapeManager() {}

    /** The player changed capes: look again. */
    public static void forget(UUID uuid) { changes.merge(uuid, 1, Integer::sum); capes.remove(uuid); failed.remove(uuid); }

    public static Identifier getCapeIdentifier(UUID uuid) {
        if (uuid == null) return null;
        Identifier cached = capes.get(uuid);
        if (cached != null) return cached;
        Long none = failed.get(uuid);
        if (none != null && System.currentTimeMillis() - none < AGAIN_MS) return null;
        scheduleFetch(uuid);
        return null;
    }

    private static void scheduleFetch(UUID uuid) {
        if (!pending.add(uuid)) return;
        int change = changes.getOrDefault(uuid, 0);
        Thread.ofVirtual().name("icey-cape-fetch-" + uuid).start(() -> {
            try {
                byte[] png = IceyNetwork.fetchCape(uuid);
                if (change != changes.getOrDefault(uuid, 0)) return;
                if (png == null || png.length == 0) {
                    failed.put(uuid, System.currentTimeMillis());
                    return;
                }
                Minecraft mc = Minecraft.getInstance();
                if (mc == null) {
                    failed.put(uuid, System.currentTimeMillis());
                    return;
                }
                mc.execute(() -> {
                    if (change != changes.getOrDefault(uuid, 0)) return;
                    try (ByteArrayInputStream in = new ByteArrayInputStream(png)) {
                        NativeImage img = NativeImage.read(in);
                        String slug = uuid.toString().replace("-", "_").toLowerCase();
                        Identifier texId = Identifier.fromNamespaceAndPath("iceymod", "remote_cape_" + slug);
                        com.iceymod.compat.Textures.register(texId, () -> "iceymod_remote_cape_" + uuid, img);
                        capes.put(uuid, texId);
                        System.out.println("[IceyMod] RemoteCapeManager: registered cape for " + uuid);
                    } catch (Throwable t) {
                        System.out.println("[IceyMod] RemoteCapeManager: register failed for " + uuid + ": " + t);
                        failed.put(uuid, System.currentTimeMillis());
                    }
                });
            } catch (Throwable t) {
                failed.put(uuid, System.currentTimeMillis());
            } finally {
                pending.remove(uuid);
            }
        });
    }
}
