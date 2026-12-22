package com.iceymod.mixin;

import com.iceymod.cosmetics.CosmeticLayer;
import java.util.List;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Gives the player renderer its cosmetics layer when it is made. */
@Mixin(LivingEntityRenderer.class)
@SuppressWarnings({"rawtypes", "unchecked"})
public abstract class CosmeticLayerMixin {
    @Shadow @Final protected List layers;

    @Inject(method = "<init>", at = @At("TAIL"), require = 0)
    private void iceymod$addCosmetics(CallbackInfo ci) {
        try {
            RenderLayer<?, ?> layer = CosmeticLayer.make((LivingEntityRenderer<?, ?, ?>) (Object) this);
            if (layer != null) layers.add(layer);
        } catch (Throwable t) {
            System.out.println("[IceyMod] cosmetics layer not added: " + t);
        }
    }
}
