package com.iceymod.mixin;

import com.iceymod.hud.modules.AutoBreakModule;
import com.iceymod.hud.modules.FreecamModule;
import net.minecraft.client.player.Input;
import net.minecraft.client.player.KeyboardInput;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Up to 1.21.1: Freecam keeps the real player still, Auto Break steers them (see the newer version in src/main). */
@Mixin(KeyboardInput.class)
public abstract class KeyboardInputMixin extends Input {
    @Inject(method = "tick", at = @At("TAIL"), require = 0, expect = 0)
    private void iceymod$freecamSuppressInput(boolean slow, float factor, CallbackInfo ci) {
        try {
            boolean still = FreecamModule.isActive();
            if (!still && !AutoBreakModule.steering()) return;
            float[] m = still ? new float[2] : AutoBreakModule.move();
            this.leftImpulse = m[0];
            this.forwardImpulse = m[1];
            this.up = !still;
            this.down = this.left = this.right = this.shiftKeyDown = false;
            this.jumping = !still && AutoBreakModule.jumping();
        } catch (Throwable ignored) {}
    }
}
