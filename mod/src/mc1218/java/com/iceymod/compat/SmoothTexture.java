package com.iceymod.compat;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.function.Supplier;
import net.minecraft.client.renderer.texture.DynamicTexture;

/** A picture that is smoothed when it is drawn larger or smaller than it is (the game's own GUI pictures stay blocky). */
final class SmoothTexture extends DynamicTexture {
    SmoothTexture(Supplier<String> label, NativeImage img) {
        super(label, img);
        setFilter(true, false);
    }
}
