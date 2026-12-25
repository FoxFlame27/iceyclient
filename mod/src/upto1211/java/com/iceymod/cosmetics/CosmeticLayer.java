package com.iceymod.cosmetics;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.model.PlayerModel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.player.PlayerRenderer;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.Player;
import org.joml.Matrix4f;

/** Hangs the cosmetics on the player model, like the game's CapeLayer. Up to 1.21.1, where layers are handed the player itself. */
public final class CosmeticLayer extends RenderLayer<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> {
    private CosmeticLayer(RenderLayerParent<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> parent) { super(parent); }

    /** The layer for this renderer, or null if it does not draw players. */
    public static RenderLayer<?, ?> make(LivingEntityRenderer<?, ?> renderer) {
        return renderer instanceof PlayerRenderer p ? new CosmeticLayer(p) : null;
    }

    /** The entity number of a player, -1 for anything else. */
    public static int playerId(Object entity) { return entity instanceof Player p ? p.getId() : -1; }
    /** The player drawn right now, if what they wear leaves no room for a cape (see CapeLayerMixin), else -1. */
    public static int noCape = -1;

    public static RenderType solid(Identifier texture) { return RenderType.entityCutoutNoCull(texture); }
    public static RenderType seeThrough(Identifier texture) { return RenderType.entityTranslucent(texture); }

    @Override
    public void render(PoseStack ps, MultiBufferSource out, int light, AbstractClientPlayer player, float limb, float limbAmount, float partial, float age, float yaw, float pitch) {
        noCape = -1;
        try {
            // This layer runs before the game's own cape layer, so it can still say no cape.
            if (CosmeticRenderer.draw(ps, light, player.getId(), (part, draw) -> {
                ps.pushPose();
                if (part == 'h') getParentModel().head.translateAndRotate(ps);
                else if (part == 'b') getParentModel().body.translateAndRotate(ps);
                // From the game's model space (y down, facing -z, blocks) to skin pixels, y up, facing +z.
                ps.mulPose(new Matrix4f().rotationX((float) Math.PI));
                ps.scale(1 / 16f, 1 / 16f, 1 / 16f);
                try { draw.run(); } finally { ps.popPose(); }
            }, (type, after, r) -> r.render(ps.last(), out.getBuffer(type)))) noCape = player.getId();
        } catch (Throwable t) {
            if (!warned) { warned = true; System.out.println("[IceyMod] cosmetics not drawn: " + t); }
        }
    }
    private static boolean warned;
}
