package com.iceymod.mixin;

import com.iceymod.cosmetics.CosmeticLayer;
import com.iceymod.emote.Emotes;
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.renderer.entity.state.HumanoidRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** An emote moves the player's body, and with it the armor and the cape, which are posed by the same method. */
@Mixin(HumanoidModel.class)
public abstract class EmotePoseMixin {
    @Inject(method = "setupAnim(Lnet/minecraft/client/renderer/entity/state/HumanoidRenderState;)V", at = @At("RETURN"), require = 0)
    private void iceymod$emote(HumanoidRenderState state, CallbackInfo ci) {
        try { Emotes.pose((HumanoidModel<?>) (Object) this, CosmeticLayer.playerId(state), state.walkAnimationSpeed); } catch (Throwable ignored) {}
    }
}
