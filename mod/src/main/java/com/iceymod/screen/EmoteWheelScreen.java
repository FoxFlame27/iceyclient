package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.Input;
import com.iceymod.compat.MC;
import com.iceymod.emote.Emotes;
import com.iceymod.hud.ToggleKeys;
import com.iceymod.menu.MenuBridge;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.network.chat.Component;

/**
 * The emote wheel: your own figure doing the eight emotes you chose, in a
 * ring. Hold the key, point and let go; or tap the key and click one, or
 * press its number.
 */
public class EmoteWheelScreen extends VirtualScreen {
    private static final int[] NUMBERS = { InputConstants.KEY_1, InputConstants.KEY_2, InputConstants.KEY_3, InputConstants.KEY_4,
            InputConstants.KEY_5, InputConstants.KEY_6, InputConstants.KEY_7, InputConstants.KEY_8 };
    private final long openedAt = System.currentTimeMillis();
    private final int key;
    private final boolean[] held = new boolean[NUMBERS.length];
    private boolean holding = true, failed;
    private int last = -1;
    private long since;

    /** @param key the name of the key that opened it ("key.keyboard.z") */
    public EmoteWheelScreen(String key) {
        super(Component.literal("Emotes"));
        this.key = ToggleKeys.code(key);
        for (int i = 0; i < held.length; i++) held[i] = true;           // a number held while it opens does not count
    }

    @Override
    protected void init() { swallowClick(); }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {}

    @Override
    public void tick() {
        super.tick();
        if (failed) onClose();
    }

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        if (failed) return;
        beginFrame(mouseX, mouseY);
        g.pose().pushMatrix();
        try {
            g.pose().scale(s, s);
            draw(g);
        } catch (Throwable t) {
            System.out.println("[IceyMod] emote wheel failed: " + t);
            t.printStackTrace();
            failed = true;
        } finally { g.pose().popMatrix(); }
    }

    private void play(Emotes.Emote e) {
        click();
        MC.setScreen(minecraft, null);
        Emotes.start(minecraft, e);
    }

    private void draw(Gfx g) {
        long now = System.currentTimeMillis();
        float in = outCubic((now - openedAt) / 180f);
        int accent = 0xFF000000 | MenuPrefs.accent();
        MenuBridge.poll("");
        g.fill(0, 0, VW, VH, a(0x8C070B16, in));
        float k = Math.min(1f, VH / 440f), cx = VW / 2f, cy = VH / 2f - 6 * k, ring = 152 * k * (0.86f + 0.14f * in), w = 92 * k, h = 100 * k;
        String[] wheel = Emotes.wheel();

        // Pointing in a direction is enough, the tile itself need not be hit.
        float dx = mx - cx, dy = my - cy, far = (float) Math.sqrt(dx * dx + dy * dy);
        int at = far < 46 * k || far > 270 * k ? -1 : Math.floorMod(Math.round((float) Math.toDegrees(Math.atan2(dx, -dy)) / 45f), 8);
        float pw = textW("§lAll emotes", 1f) + 26, px0 = cx - pw / 2f, py0 = Math.min(VH - 28, cy + ring + h / 2f + 12);
        boolean more = over(px0, py0, pw, 22);
        if (more) at = -1;
        if (at != last) { last = at; since = now; }

        for (int i = 0; i < Emotes.PLACES; i++) {
            double r = Math.toRadians(i * 45);
            float tx = cx + (float) Math.sin(r) * ring - w / 2f, ty = cy - (float) Math.cos(r) * ring - h / 2f;
            Emotes.Emote e = Emotes.get(wheel[i]);
            boolean on = at == i;
            float hv = ease("t" + i, on, 16f);
            rect(g, tx, ty, w, h, 6, a(mix(0xE0141C2E, 0xF22A3A5C, hv), in));
            if (hv > 0.02f) ring(g, tx, ty, w, h, 6, a(accent, in * hv));
            text(g, "§l" + (i + 1), tx + 6, ty + 5, 1f, a(on ? accent : 0xFF8FA0BA, in));
            if (e == null) {
                textC(g, "§l+", tx + w / 2f, ty + h / 2f - 8, 2f, a(0xFF6F809C, in));
                continue;
            }
            CosmeticsScreen.figure(this, g, e, on ? CosmeticsScreen.moment(e, since) : e.at, tx + w / 2f, ty + h - 22 * k, h * 0.58f, e.yaw, a(0xFFFFFFFF, in), null, null);
            textC(g, fit("§l" + e.name, w - 8, 1f), tx + w / 2f, ty + h - 14, 1f, a(0xFFFFFFFF, in));
        }
        if (at < 0) {
            textC(g, "§lEmotes", cx, cy - 12, 2f, a(0xFFFFFFFF, in));
            textC(g, "Point and let go", cx, cy + 10, 1f, a(0xFFB4C2D6, in));
        } else {
            Emotes.Emote e = Emotes.get(wheel[at]);
            textC(g, fit("§l" + (e == null ? "Empty" : e.name), 150 * k, 1.5f), cx, cy - 6, 1.5f, a(0xFFFFFFFF, in));
            if (e != null && e.move) textC(g, "You can move", cx, cy + 12, 1f, a(accent, in));
        }
        float mv = ease("more", more, 14f);
        rect(g, px0, py0, pw, 22, 4, a(mix(0xE0141C2E, 0xF0263450, mv), in));
        textC(g, "§lAll emotes", cx, py0 + 7, 1f, a(0xFFFFFFFF, in));

        // The key let go after a moment: that one. A short tap leaves the wheel open for a click.
        boolean let = false;
        if (holding && !Input.keyDown(key)) { holding = false; let = now - openedAt > 260; }
        int number = -1;
        for (int i = 0; i < NUMBERS.length; i++) {
            boolean d = Input.keyDown(NUMBERS[i]);
            if (d && !held[i]) number = i;
            held[i] = d;
        }
        if (more && (clicked || let)) { click(); MC.setScreen(minecraft, CosmeticsScreen.emotes(null)); return; }
        int pick = number >= 0 ? number : clicked || let ? at : -1;
        if (pick >= 0) {
            Emotes.Emote e = Emotes.get(wheel[pick]);
            if (e != null) play(e); else if (!let) MC.setScreen(minecraft, CosmeticsScreen.emotes(null));
            if (e != null || !let) return;
        }
        if (clicked || let) onClose();
    }
}
