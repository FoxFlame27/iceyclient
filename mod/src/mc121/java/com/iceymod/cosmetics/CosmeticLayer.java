package com.iceymod.cosmetics;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.resources.Identifier;
import org.joml.Matrix4f;

/** Hangs the cosmetics on the player model, like the game's CapeLayer. 1.21.11. */
public final class CosmeticLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
    private CosmeticLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) { super(parent); }

    /** The layer for this renderer, or null if it does not draw players. */
    @SuppressWarnings("unchecked")
    public static RenderLayer<?, ?> make(LivingEntityRenderer<?, ?, ?> renderer) {
        if (!(renderer instanceof AvatarRenderer)) return null;
        return new CosmeticLayer((RenderLayerParent<AvatarRenderState, PlayerModel>) (Object) renderer);
    }

    /** The entity number of the player this state belongs to, -1 for anything else. */
    public static int playerId(Object state) { return state instanceof AvatarRenderState p ? p.id : -1; }

    public static RenderType solid(Identifier texture) { return RenderTypes.entityCutoutNoCull(texture); }
    public static RenderType seeThrough(Identifier texture) { return RenderTypes.entityTranslucent(texture); }

    @Override
    public void submit(PoseStack ps, SubmitNodeCollector out, int light, AvatarRenderState state, float a, float b) {
        try {
            // This layer runs before the game's own cape layer, so it can still say no cape.
            if (CosmeticRenderer.draw(ps, light, state.id, (part, draw) -> {
                ps.pushPose();
                getParentModel().root().translateAndRotate(ps);
                if (part == 'h') getParentModel().head.translateAndRotate(ps);
                else if (part == 'b') getParentModel().body.translateAndRotate(ps);
                // From the game's model space (y down, facing -z, blocks) to skin pixels, y up, facing +z.
                ps.mulPose(new Matrix4f().rotationX((float) Math.PI));
                ps.scale(1 / 16f, 1 / 16f, 1 / 16f);
                try { draw.run(); } finally { ps.popPose(); }
            }, (type, after, r) -> out.order(after ? 1 : 0).submitCustomGeometry(ps, type, (pose, vc) -> r.render(pose, vc)))) state.showCape = false;
        } catch (Throwable t) {
            if (!warned) { warned = true; System.out.println("[IceyMod] cosmetics not drawn: " + t); }
        }
    }
    private static boolean warned;
}
