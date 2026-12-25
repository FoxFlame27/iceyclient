package com.iceymod.mixin;

import com.iceymod.hud.modules.ItemPhysicsModule;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.entity.ItemEntityRenderer;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.item.ItemStack;
import org.joml.Matrix4f;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Item Physics up to 1.21.1: undoes the bob and the turn the game is about to add, and lays the item down (see the newer version in src/main). */
@Mixin(ItemEntityRenderer.class)
public abstract class ItemEntityRendererMixin {
    private static final String RENDER = "render(Lnet/minecraft/world/entity/item/ItemEntity;FFLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V";
    private boolean iceymod$laid;

    @Inject(method = RENDER, at = @At("HEAD"), require = 0, expect = 0)
    private void iceymod$lay(ItemEntity e, float yRot, float partial, PoseStack ps, MultiBufferSource out, int light, CallbackInfo ci) {
        iceymod$laid = false;
        ItemStack stack = e.getItem();
        if (!ItemPhysicsModule.on() || stack.isEmpty()) return;
        try {
            boolean ground = e.onGround() || (Math.abs(e.getY() - e.yOld) < 0.0005 && Math.abs(e.getDeltaMovement().y) < 0.05 && !e.isInWater());
            boolean block = Minecraft.getInstance().getItemRenderer().getModel(stack, e.level(), null, e.getId()).usesBlockLight();
            float yaw = (e.getId() * 2.399963f) % 6.2831855f, lift = block ? 0.19f : 0.31f;
            Matrix4f m = new Matrix4f();
            if (ground && block) m.rotateY(yaw);
            else {
                int n = stack.getCount(), shown = n > 48 ? 5 : n > 32 ? 4 : n > 16 ? 3 : n > 1 ? 2 : 1;
                float fall = ItemPhysicsModule.INSTANCE.tumble.get() ? (e.tickCount + partial) * 0.42f : 0f;
                m.translate(0f, ground ? 0.02f + (shown - 1) * 0.024f : 0.25f, 0f).rotateY(yaw).rotateX(ground ? 1.5707964f : fall).translate(0f, -lift, 0f);
            }
            float bob = (float) Math.sin((e.getAge() + partial) / 10f + e.bobOffs) * 0.1f + 0.1f;
            m.rotateY(-e.getSpin(partial)).translate(0f, -bob, 0f);
            ps.pushPose();
            ps.mulPose(m);
            iceymod$laid = true;
        } catch (Throwable ignored) {}
    }
    @Inject(method = RENDER, at = @At("RETURN"), require = 0, expect = 0)
    private void iceymod$layEnd(ItemEntity e, float yRot, float partial, PoseStack ps, MultiBufferSource out, int light, CallbackInfo ci) {
        if (iceymod$laid) { iceymod$laid = false; ps.popPose(); }
    }
}
