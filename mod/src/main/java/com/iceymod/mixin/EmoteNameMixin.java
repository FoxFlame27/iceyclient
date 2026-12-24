package com.iceymod.mixin;

import com.iceymod.emote.Emotes;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.client.renderer.entity.state.EntityRenderState;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** An emote that lifts a player off the ground lifts the name above the head with it. */
@Mixin(EntityRenderer.class)
public abstract class EmoteNameMixin {
    @Inject(method = "extractRenderState", at = @At("RETURN"), require = 0)
    private void iceymod$emoteName(Entity e, EntityRenderState state, float partial, CallbackInfo ci) {
        if (!(e instanceof Player p) || state.nameTagAttachment == null) return;
        float up = Emotes.raised(p.getUUID());
        if (up > 0f) state.nameTagAttachment = state.nameTagAttachment.add(0, up, 0);
    }
}
