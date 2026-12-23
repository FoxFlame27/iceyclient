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

    public static void register(Identifier id, Supplier<String> label, NativeImage img) {
        DynamicTexture tex = new DynamicTexture(label, img);
        Minecraft.getInstance().getTextureManager().register(id, tex);
        MADE.put(id, tex);
    }

    /** Like register, but smoothed when drawn at another size. */
    public static void registerSmooth(Identifier id, Supplier<String> label, NativeImage img) {
        DynamicTexture tex = new SmoothTexture(label, img);
        Minecraft.getInstance().getTextureManager().register(id, tex);
        MADE.put(id, tex);
    }

    /** The image's pixels changed: send them to the graphics card again. */
    public static void refresh(Identifier id, Supplier<String> label, NativeImage img) {
        DynamicTexture tex = MADE.get(id);
        if (tex != null) tex.upload(); else register(id, label, img);
    }
}
