package com.iceymod.screen;

import com.iceymod.compat.Input;
import com.iceymod.compat.MC;
import com.iceymod.compat.ScreenHook;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

/** "Message a friend" in the top right corner of the pause menu: opens the friends screen. */
public final class FriendsPill {
    private FriendsPill() {}

    public static void attach(Screen screen) {
        final boolean[] wasDown = { true };
        final float[] glow = { 0f };
        ScreenHook.afterRender(screen, (g, mouseX, mouseY, delta) -> {
            try {
                Minecraft mc = Minecraft.getInstance();
                if (mc.font == null || MC.screen(mc) != screen) return;
                String label = "Message a friend";
                int w = mc.font.width(label) + 14, h = 16;
                int x = g.guiWidth() - w - 4, y = 4;
                boolean hov = mouseX >= x && mouseX < x + w && mouseY >= y && mouseY < y + h;
                glow[0] += ((hov ? 1f : 0f) - glow[0]) * 0.25f;
                g.fill(x, y, x + w, y + h, (Math.round(150 + 80 * glow[0]) << 24) | 0x0C1220);
                g.fill(x, y, x + 2, y + h, 0xFF5BC8F5);
                g.drawString(mc.font, label, x + 8, y + 4, (Math.round(190 + 65 * glow[0]) << 24) | 0xFFFFFF, false);
                boolean down = Input.mouseDown(InputConstants.MOUSE_BUTTON_LEFT);
                if (hov && down && !wasDown[0]) MC.setScreen(mc, new FriendsScreen());
                wasDown[0] = down;
            } catch (Throwable ignored) {}
        });
    }
}
