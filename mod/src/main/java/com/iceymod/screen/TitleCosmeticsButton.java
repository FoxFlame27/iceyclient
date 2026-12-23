package com.iceymod.screen;

import com.iceymod.compat.MC;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;

/**
 * The crown at the end of the title screen's row of small square buttons
 * (language on the left, accessibility on the right): opens Cosmetics.
 * The crown is the button's own text, a glyph of assets/iceymod/font/
 * title.json, so it fades in and is lit together with the button.
 */
public final class TitleCosmeticsButton {
    private static final int SIZE = 20, GAP = 4;

    private TitleCosmeticsButton() {}

    /** Made while the title screen builds itself; {@link #place} puts it in its spot afterwards. */
    public static Button create(Screen title) {
        Component crown = Component.literal("\ue000").withStyle(Style.EMPTY
                .withFont(new net.minecraft.network.chat.FontDescription.Resource(Identifier.fromNamespaceAndPath("iceymod", "title")))
                .withShadowColor(0));
        return Button.builder(crown, b -> MC.setScreen(Minecraft.getInstance(), new CosmeticsScreen(title)))
                .bounds(title.width / 2 + 128, title.height / 4 + 132, SIZE, SIZE)
                .tooltip(Tooltip.create(Component.literal("Cosmetics")))
                .build();
    }

    /**
     * Right of the last small square button, on its height. Looked up, not
     * calculated: the row sits differently from version to version, and
     * other mods add buttons of their own to it.
     */
    public static void place(Screen title, Button crown) {
        AbstractWidget last = null;
        for (GuiEventListener e : title.children()) {
            if (e == crown || !(e instanceof AbstractWidget w)) continue;
            if (w.getWidth() != SIZE || w.getHeight() != SIZE || w.getX() < title.width / 2) continue;
            if (last == null || w.getY() > last.getY() || (w.getY() == last.getY() && w.getX() > last.getX())) last = w;
        }
        if (last == null) return;
        int x = last.getX() + SIZE + GAP;
        // No room left on a very narrow window: above that button instead.
        if (x + SIZE > title.width) crown.setPosition(last.getX(), last.getY() - SIZE - GAP);
        else crown.setPosition(x, last.getY());
    }
}
