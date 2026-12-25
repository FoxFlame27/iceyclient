package com.iceymod.mixin;

import com.iceymod.emote.Emotes;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** An emote that lifts a player off the ground lifts the name above the head with it. */
@Mixin(EntityRenderer.class)
public abstract class EmoteNameMixin {
    private boolean iceymod$up;

    @Inject(method = "renderNameTag", at = @At("HEAD"), require = 0)
    private void iceymod$emoteName(Entity e, Component name, PoseStack ps, MultiBufferSource out, int light, float partial, CallbackInfo ci) {
        float up = e instanceof Player p ? Emotes.raised(p.getUUID()) : 0f;
        iceymod$up = up > 0f;
        if (iceymod$up) { ps.pushPose(); ps.translate(0f, up, 0f); }
    }
    @Inject(method = "renderNameTag", at = @At("RETURN"), require = 0)
    private void iceymod$emoteNameEnd(Entity e, Component name, PoseStack ps, MultiBufferSource out, int light, float partial, CallbackInfo ci) {
        if (iceymod$up) { iceymod$up = false; ps.popPose(); }
    }
}
