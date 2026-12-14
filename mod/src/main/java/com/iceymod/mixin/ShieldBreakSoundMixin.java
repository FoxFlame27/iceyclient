package com.iceymod.mixin;

import com.iceymod.hud.modules.ShieldModule;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundSoundPacket;
import net.minecraft.sounds.SoundEvents;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Shield Status: hears the shield-break sound the server sends when a shield is disabled. */
@Mixin(ClientPacketListener.class)
public abstract class ShieldBreakSoundMixin {
    @Inject(method = "handleSoundEvent", at = @At("HEAD"), require = 0, expect = 0)
    private void iceymod$shieldBreak(ClientboundSoundPacket packet, CallbackInfo ci) {
        try {
            if (packet.getSound().value() == SoundEvents.SHIELD_BREAK.value()) {
                ShieldModule.onShieldBreakSound(packet.getX(), packet.getY(), packet.getZ());
            }
        } catch (Throwable ignored) {}
    }
}
