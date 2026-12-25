package com.iceymod.mixin;

import com.iceymod.cosmetics.CosmeticLayer;
import com.iceymod.emote.Emotes;
import com.mojang.blaze3d.vertex.PoseStack;
import java.util.List;
import java.util.Map;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.entity.layers.ElytraLayer;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The elytra stays on the back during an emote. */
@Mixin(ElytraLayer.class)
public abstract class EmoteElytraMixin {
    private static final String RENDER = "render(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;ILnet/minecraft/world/entity/LivingEntity;FFFFFF)V";
    private boolean iceymod$moved;

    @Inject(method = RENDER, at = @At("HEAD"), require = 0)
    private void iceymod$emote(PoseStack ps, MultiBufferSource out, int light, LivingEntity e, float a, float b, float c, float d, float f, float g, CallbackInfo ci) {
        iceymod$moved = false;
        int id = CosmeticLayer.playerId(e);
        if (id < 0 || !Emotes.isPlaying(e.getUUID())) return;
        ModelPart back = new ModelPart(List.of(), Map.of());
        Emotes.poseBack(back, id);
        ps.pushPose();
        back.translateAndRotate(ps);
        iceymod$moved = true;
    }
    @Inject(method = RENDER, at = @At("RETURN"), require = 0)
    private void iceymod$emoteEnd(PoseStack ps, MultiBufferSource out, int light, LivingEntity e, float a, float b, float c, float d, float f, float g, CallbackInfo ci) {
        if (iceymod$moved) { iceymod$moved = false; ps.popPose(); }
    }
}
