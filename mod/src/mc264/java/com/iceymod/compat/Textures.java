package com.iceymod.compat;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.ExternalTextureProvider;
import net.minecraft.client.renderer.texture.TextureManager;
import net.minecraft.client.renderer.texture.TextureResources;
import net.minecraft.resources.Identifier;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/** 26.4: DynamicTexture is gone; a picture is handed over as ready-made GPU resources. */
public final class Textures {
    private Textures() {}
    private static final Map<Identifier, TextureResources> MADE = new ConcurrentHashMap<>();

    public static void register(Identifier id, Supplier<String> label, NativeImage img) {
        TextureManager tm = Minecraft.getInstance().getTextureManager();
        if (MADE.remove(id) != null) { try { tm.release(id); } catch (Throwable ignored) {} }
        TextureResources res = TextureResources.from2dImage(label, img);
        tm.registerProvider(id, new ExternalTextureProvider(res));
        MADE.put(id, res);
    }

    /** The image's pixels changed: send them to the graphics card again. */
    public static void refresh(Identifier id, Supplier<String> label, NativeImage img) {
        TextureResources res = MADE.get(id);
        if (res == null) { register(id, label, img); return; }
        try { img.writeToGpuTexture(RenderSystem.getDevice().createCommandEncoder(), res.texture()); }
        catch (Throwable t) { register(id, label, img); }
    }
}
