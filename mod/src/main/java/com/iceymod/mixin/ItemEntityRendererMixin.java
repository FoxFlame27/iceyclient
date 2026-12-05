package com.iceymod.mixin;

import com.iceymod.hud.modules.ItemPhysicsModule;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.entity.ItemEntityRenderer;
import net.minecraft.client.renderer.entity.state.ItemEntityRenderState;
import net.minecraft.world.entity.item.ItemEntity;
import org.joml.Matrix4f;
import org.joml.Quaternionf;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Item Physics: a dropped item lies flat on the ground and tumbles while
 * it falls.
 *
 * The game draws a dropped item bobbing up and down and turning; both
 * come from two numbers of its render state. Here those are set so that
 * the bob and the turn are exactly zero, and the item is laid down (or
 * tumbled) by a rotation put on the stack before the game draws it. The
 * drawing method is called "render" up to 1.21.8 and "submit" after;
 * both start with the same two arguments, which is all that is taken.
 */
@Mixin(ItemEntityRenderer.class)
public abstract class ItemEntityRendererMixin {

    @Inject(method = "extractRenderState(Lnet/minecraft/world/entity/item/ItemEntity;Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;F)V",
            at = @At("TAIL"), require = 0, expect = 0)
    private void iceymod$physExtract(ItemEntity entity, ItemEntityRenderState state, float partial, CallbackInfo ci) {
        try {
            if (!ItemPhysicsModule.on()) { ItemPhysicsModule.POSE.remove(state); return; }
            // The client is not told reliably that a dropped item has landed: one that no longer moves up or down lies on something.
            boolean ground = entity.onGround() || (Math.abs(entity.getY() - entity.yOld) < 0.0005 && Math.abs(entity.getDeltaMovement().y) < 0.05 && !entity.isInWater());
            float yaw = (entity.getId() * 2.399963f) % 6.2831855f;
            float pitch = 0f;
            if (!ground && ItemPhysicsModule.INSTANCE.tumble.get()) pitch = (entity.tickCount + partial) * 0.42f;
            ItemPhysicsModule.POSE.put(state, new float[] { yaw, pitch, ground ? 1f : 0f });
            // bob = sin(age / 10 + offset) * 0.1 + 0.1 and turn = age / 20 + offset: both zero with these two.
            state.ageInTicks = -31.415926f;
            state.bobOffset = 1.5707964f;
        } catch (Throwable ignored) {}
    }

    @Inject(method = {
            "render(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V",
            "submit(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/CameraRenderState;)V",
            "submit(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V"
    }, at = @At("HEAD"), require = 0, expect = 0)
    private void iceymod$physBefore(ItemEntityRenderState state, PoseStack pose, CallbackInfo ci) {
        pose.pushPose();
        try {
            float[] p = ItemPhysicsModule.POSE.get(state);
            if (p == null || state.item.isEmpty()) return;
            boolean block = state.item.usesBlockLight();      // a block: stands on the ground as it is, a flat item is laid down
            boolean ground = p[2] > 0.5f;
            // How far the game lifts the model so that it stands on the ground (taken back before turning it, put on after).
            float lift = block ? 0.19f : 0.31f;
            if (ground && block) {
                pose.mulPose(new Matrix4f().rotation(new Quaternionf().rotationY(p[0])));
                return;
            }
            float up = ground ? 0.02f + Math.max(0, state.count - 1) * 0.024f : 0.25f;
            pose.translate(0f, up, 0f);
            pose.mulPose(new Matrix4f().rotation(new Quaternionf().rotationY(p[0])));
            pose.mulPose(new Matrix4f().rotation(new Quaternionf().rotationX(ground ? 1.5707964f : p[1])));
            pose.translate(0f, -lift, 0f);
        } catch (Throwable ignored) {}
    }

    @Inject(method = {
            "render(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V",
            "submit(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/CameraRenderState;)V",
            "submit(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V"
    }, at = @At("RETURN"), require = 0, expect = 0)
    private void iceymod$physAfter(ItemEntityRenderState state, PoseStack pose, CallbackInfo ci) {
        pose.popPose();
    }
}
