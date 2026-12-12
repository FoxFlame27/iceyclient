package com.iceymod.legacy;

import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import org.lwjgl.input.Keyboard;

/** Opened with Y: switch modules on and off, drag them where you want. */
public final class HudScreen extends Screen {
    private static final int SPRINT = 100, DONE = 200;
    private Hud.Module dragging;
    private int grabX, grabY;

    @Override
    public void init() {
        this.buttons.clear();
        int bw = 150, x = this.width - bw - 8, y = 30;
        for (int i = 0; i < Hud.MODULES.size(); i++) {
            this.buttons.add(new ButtonWidget(i, x, y, bw, 20, label(Hud.MODULES.get(i))));
            y += 22;
        }
        this.buttons.add(new ButtonWidget(SPRINT, x, y + 6, bw, 20, sprintLabel()));
        this.buttons.add(new ButtonWidget(DONE, x, this.height - 28, bw, 20, "Done"));
    }

    private static String label(Hud.Module m) { return m.name + ": " + (m.on ? "On" : "Off"); }
    private static String sprintLabel() { return "Always sprint: " + (Config.alwaysSprint ? "On" : "Off"); }

    @Override
    protected void buttonClicked(ButtonWidget b) {
        if (b.id == DONE) { this.client.setScreen(null); return; }
        if (b.id == SPRINT) { Config.alwaysSprint = !Config.alwaysSprint; b.message = sprintLabel(); }
        else if (b.id >= 0 && b.id < Hud.MODULES.size()) {
            Hud.Module m = Hud.MODULES.get(b.id);
            m.on = !m.on;
            b.message = label(m);
        }
        Config.save();
    }

    @Override
    public void render(int mouseX, int mouseY, float tickDelta) {
        this.renderBackground();
        Hud.drawAll(this.client);
        this.drawWithShadow(this.textRenderer, "Icey Client", this.width - 158, 8, 0xFFFFFFFF);
        this.drawWithShadow(this.textRenderer, "Drag a box to move it", this.width - 158, 19, 0xFFA0A0A0);
        super.render(mouseX, mouseY, tickDelta);
    }

    @Override
    protected void mouseClicked(int mouseX, int mouseY, int button) {
        if (button == 0) {
            for (int i = Hud.MODULES.size() - 1; i >= 0; i--) {
                Hud.Module m = Hud.MODULES.get(i);
                if (m.on && mouseX >= m.x && mouseX < m.x + m.w && mouseY >= m.y && mouseY < m.y + m.h) {
                    dragging = m; grabX = mouseX - m.x; grabY = mouseY - m.y;
                    return;
                }
            }
        }
        super.mouseClicked(mouseX, mouseY, button);
    }

    @Override
    protected void mouseDragged(int mouseX, int mouseY, int button, long held) {
        if (dragging != null) { dragging.x = mouseX - grabX; dragging.y = mouseY - grabY; }
    }

    @Override
    protected void mouseReleased(int mouseX, int mouseY, int button) {
        if (dragging != null) { dragging = null; Config.save(); return; }
        super.mouseReleased(mouseX, mouseY, button);
    }

    @Override
    protected void keyPressed(char ch, int code) {
        if (code == Keyboard.KEY_ESCAPE || code == Keyboard.KEY_Y) { this.client.setScreen(null); }
    }

    @Override
    public void removed() { Config.save(); }

    @Override
    public boolean shouldPauseGame() { return false; }
}
