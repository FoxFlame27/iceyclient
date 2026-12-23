package com.iceymod.compat;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/** A picture made in memory, given to the game under an id. Up to 26.3: a DynamicTexture. */
public final class Textures {
    private Textures() {}
    private static final Map<Identifier, DynamicTexture> MADE = new ConcurrentHashMap<>();

    private static final java.nio.ByteBuffer PAD = java.nio.ByteBuffer.allocateDirect(4);

    /**
     * The game copies a picture to the graphics card from wherever its upload memory happens to stand, also
     * when that is not a multiple of four bytes (after a text glyph, say). On a Mac the copy then starts up
     * to three bytes early and every colour of the picture lands in the next channel: black turns
     * see-through, blue turns red. A four-byte block, itself placed on a multiple of four, goes in first so
     * the picture that follows starts on one.
     */
    private static void align() {
        try { com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder().transientMemory().uploadStaging(PAD.duplicate().clear(), 4L, 16); }
        catch (Throwable ignored) {}
    }

    public static void register(Identifier id, Supplier<String> label, NativeImage img) {
        align();
        DynamicTexture tex = new DynamicTexture(label, img);
        Minecraft.getInstance().getTextureManager().register(id, tex);
        MADE.put(id, tex);
    }

    /** Like register, but smoothed when drawn at another size. */
    public static void registerSmooth(Identifier id, Supplier<String> label, NativeImage img) {
        align();
        DynamicTexture tex = new SmoothTexture(label, img);
        Minecraft.getInstance().getTextureManager().register(id, tex);
        MADE.put(id, tex);
    }

    /** The image's pixels changed: send them to the graphics card again. */
    public static void refresh(Identifier id, Supplier<String> label, NativeImage img) {
        DynamicTexture tex = MADE.get(id);
        if (tex != null) { align(); tex.upload(); } else register(id, label, img);
    }
}
