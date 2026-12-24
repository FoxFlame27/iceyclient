package com.iceymod.mixin;

import com.iceymod.cosmetics.CosmeticLayer;
import com.iceymod.emote.Emotes;
import net.minecraft.client.model.Model;
import net.minecraft.client.model.object.equipment.ElytraModel;
import net.minecraft.client.renderer.entity.state.HumanoidRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The elytra stays on the back during an emote. */
@Mixin(ElytraModel.class)
public abstract class EmoteElytraMixin {
    @Inject(method = "setupAnim(Lnet/minecraft/client/renderer/entity/state/HumanoidRenderState;)V", at = @At("RETURN"), require = 0)
    private void iceymod$emote(HumanoidRenderState state, CallbackInfo ci) {
        try { Emotes.poseBack(((Model) (Object) this).root(), CosmeticLayer.playerId(state)); } catch (Throwable ignored) {}
    }
}
