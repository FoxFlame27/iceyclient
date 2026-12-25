package com.iceymod.compat;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.function.Supplier;
import net.minecraft.client.renderer.texture.DynamicTexture;

/** A picture that is smoothed when it is drawn larger or smaller than it is. Up to 1.21.1 every upload sets it back to blocky. */
final class SmoothTexture extends DynamicTexture {
    SmoothTexture(Supplier<String> label, NativeImage img) {
        super(img);
        smooth();
    }
    @Override public void upload() { super.upload(); smooth(); }
    private void smooth() { boolean blur = true; setFilter(blur, false); }
}
