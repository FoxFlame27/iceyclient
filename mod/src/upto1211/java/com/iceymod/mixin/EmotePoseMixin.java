package com.iceymod.mixin;

import com.iceymod.cosmetics.CosmeticLayer;
import com.iceymod.emote.Emotes;
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** An emote moves the player's body; sleeves, armor and the rest are copied from it afterwards. */
@Mixin(HumanoidModel.class)
public abstract class EmotePoseMixin {
    @Inject(method = "setupAnim(Lnet/minecraft/world/entity/LivingEntity;FFFFF)V", at = @At("RETURN"), require = 0)
    private void iceymod$emote(LivingEntity e, float limb, float limbAmount, float age, float yaw, float pitch, CallbackInfo ci) {
        int id = CosmeticLayer.playerId(e);
        if (id < 0) return;
        try {
            HumanoidModel<?> m = (HumanoidModel<?>) (Object) this;
            Emotes.pose(m, id, limbAmount);
            m.hat.copyFrom(m.head);
        } catch (Throwable ignored) {}
    }
}
