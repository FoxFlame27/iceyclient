package com.iceymod.mixin;

import com.iceymod.hud.modules.ShieldModule;
import net.minecraft.world.entity.HumanoidArm;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Shield Status: the renderer asks a player what they hold in each arm;
 * a shield is answered with a green or red copy. Display only.
 */
@Mixin(LivingEntity.class)
public abstract class LivingEntityShieldMixin {
    @Inject(method = "getItemHeldByArm", at = @At("RETURN"), cancellable = true, require = 0, expect = 0)
    private void iceymod$shieldStatus(HumanoidArm arm, CallbackInfoReturnable<ItemStack> cir) {
        try {
            ItemStack r = ShieldModule.tinted((LivingEntity) (Object) this, cir.getReturnValue());
            if (r != null) cir.setReturnValue(r);
        } catch (Throwable ignored) {}
    }
}
