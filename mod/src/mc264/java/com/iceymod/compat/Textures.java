package com.iceymod.compat;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.commands.CommandEncoder;
import com.mojang.renderpearl.api.textures.GpuTexture;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.ExternalTextureProvider;
import net.minecraft.client.renderer.texture.TextureManager;
import net.minecraft.client.renderer.texture.TextureResources;
import net.minecraft.resources.Identifier;

import java.nio.ByteBuffer;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/** 26.4: DynamicTexture is gone; a picture is handed over as ready-made GPU resources. */
public final class Textures {
    private Textures() {}
    private static final Map<Identifier, TextureResources> MADE = new ConcurrentHashMap<>();
    private static final ByteBuffer PAD = ByteBuffer.allocateDirect(4);

    /** Like register, but smoothed when drawn at another size. */
    public static void registerSmooth(Identifier id, Supplier<String> label, NativeImage img) {
        register(id, img, TextureResources.from2dImage(label, img, RenderSystem.getSamplerCache().getClampToEdge(com.mojang.renderpearl.api.textures.FilterMode.LINEAR)));
    }

    public static void register(Identifier id, Supplier<String> label, NativeImage img) {
        register(id, img, TextureResources.from2dImage(label, img));
    }

    private static void register(Identifier id, NativeImage img, TextureResources res) {
        TextureManager tm = Minecraft.getInstance().getTextureManager();
        if (MADE.remove(id) != null) { try { tm.release(id); } catch (Throwable ignored) {} }
        upload(img, res.texture());
        tm.registerProvider(id, new ExternalTextureProvider(res));
        MADE.put(id, res);
    }

    /** The image's pixels changed: send them to the graphics card again. */
    public static void refresh(Identifier id, Supplier<String> label, NativeImage img) {
        TextureResources res = MADE.get(id);
        if (res == null) { register(id, label, img); return; }
        try { upload(img, res.texture()); }
        catch (Throwable t) { register(id, label, img); }
    }

    /**
     * The game copies a picture to the graphics card from wherever its upload memory happens to stand, also
     * when that is not a multiple of four bytes (after a text glyph, say). On a Mac the copy then starts up
     * to three bytes early and every colour of the picture lands in the next channel: black turns
     * see-through, blue turns red. A four-byte block, itself placed on a multiple of four, goes in first so
     * the picture that follows starts on one.
     */
    private static void upload(NativeImage img, GpuTexture texture) {
        CommandEncoder enc = RenderSystem.getDevice().createCommandEncoder();
        try { enc.transientMemory().uploadStaging(PAD.duplicate().clear(), 4L, 16); } catch (Throwable ignored) {}
        img.writeToGpuTexture(enc, texture);
    }
}
