package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.MC;
import com.iceymod.hud.HudManager;
import com.iceymod.hud.HudModule;
import com.iceymod.hud.settings.BoolSetting;
import com.iceymod.hud.settings.ColorSetting;
import com.iceymod.hud.settings.DoubleSetting;
import com.iceymod.hud.settings.EnumSetting;
import com.iceymod.hud.settings.IntSetting;
import com.iceymod.hud.settings.ItemListSetting;
import com.iceymod.hud.settings.Setting;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/**
 * The HUD editor: every HUD box can be dragged to where it should be,
 * and a click on one opens its settings in a panel at the side, with
 * the boxes still there to drag. The same panel is the settings of every
 * module (the Y menu opens this screen with that module chosen), so a
 * change shows on the HUD at once.
 *
 * The mouse is polled each frame (see VirtualScreen): the click
 * callbacks of Screen differ between game versions.
 */
public class HudEditScreen extends VirtualScreen {
    private static final int PW = 240;
    private static final int TEXT = 0xFFE4E9F2, MUTED = 0xFF8E9AB0;

    private final Screen parent;
    private HudModule selected, pressed;
    private int offX, offY, pressX, pressY;
    private boolean moved, panelLeft, overPanel;
    private int tab;
    private float scroll, maxScroll;
    private String slider;                 // the slider held right now
    private Setting<?> openColor;
    private float listTop, listBottom;
    private boolean listening;             // waiting for the key that will switch the chosen module
    private boolean escHeld;

    public HudEditScreen(Screen parent) { this(parent, null); }

    /** Opens with the settings of {@code open} showing. */
    public HudEditScreen(Screen parent, HudModule open) {
        super(Component.literal("Edit HUD"));
        this.parent = parent;
        if (open != null) select(open);
    }

    @Override
    protected void init() { swallowClick(); }

    private void select(HudModule m) {
        selected = m; scroll = 0; openColor = null; slider = null; listening = false;
        tab = own(m).isEmpty() ? 1 : 0;
        placePanel();
    }

    /** The panel goes to the side the chosen box is not on. */
    private void placePanel() {
        if (selected == null || !boxed(selected) || this.width <= 0) { panelLeft = false; return; }
        panelLeft = selected.getX() + selected.getWidth() / 2f > this.width * 0.52f;
    }

    /** Modules that draw nothing (Full Bright, Auto Totem, the FPS tweaks) have no box to drag. */
    private static boolean boxed(HudModule m) {
        return m.getCategory() != HudModule.Category.OPTIMIZATION && m.getSettings().contains(m.textColor);
    }

    private static boolean isStyle(HudModule m, Setting<?> s) {
        return s == m.textColor || s == m.barColor || s == m.scale || s == m.background || s == m.backgroundColor
                || s == m.backgroundOpacity || s == m.accentBar || s == m.textShadow || s == m.rainbow || s == m.padding;
    }
    private static List<Setting<?>> own(HudModule m) {
        List<Setting<?>> out = new ArrayList<>();
        for (Setting<?> s : m.getSettings()) if (!isStyle(m, s)) out.add(s);
        return out;
    }
    private static List<Setting<?>> style(HudModule m) {
        List<Setting<?>> out = new ArrayList<>();
        for (Setting<?> s : m.getSettings()) if (isStyle(m, s)) out.add(s);
        return out;
    }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {}

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        beginFrame(mouseX, mouseY);
        if (escHeld && !com.iceymod.compat.Input.keyDown(com.mojang.blaze3d.platform.InputConstants.KEY_ESCAPE)) escHeld = false;
        if (minecraft.level == null) panorama(g, delta);
        g.fill(0, 0, this.width, this.height, 0x70060912);
        int accent = 0xFF000000 | MenuPrefs.accent();

        float open = ease("panel", selected != null, 14f);
        float pX = panelLeft ? 10 - (1f - open) * 30 : VW - 10 - PW + (1f - open) * 30, pY = 10, pH = VH - 20;
        overPanel = selected != null && over(pX, pY, PW, pH);
        float doneX = (VW - 84) / 2f, doneY = VH - 36;
        boolean overDone = over(doneX, doneY, 84, 24);

        // ── The boxes (in the game's own GUI units, where they really are) ──
        try { boxes(g, mouseX, mouseY, accent, overPanel || overDone); } catch (Throwable ignored) {}

        g.nextStratum();
        g.pose().pushMatrix();
        try {
            g.pose().scale(s, s);
            String hint = "Drag a box to move it  ·  click it for its settings";
            float hw = textW(hint, 1f) + 20;
            rect(g, (VW - hw) / 2f, 8, hw, 19, 6, 0xB00A0E1A);
            textC(g, hint, VW / 2f, 14, 1f, 0xFFD3DAE6);
            float dv = ease("done", overDone, 16f);
            rect(g, doneX, doneY, 84, 24, 6, mix(accent, 0xFFFFFFFF, 0.16f * dv));
            textC(g, "§lDone", doneX + 42, doneY + 8, 1f, SceneMenuScreen.ink(accent));
            if (overDone && clicked) { click(); swallowClick(); onClose(); return; }
            if (selected != null && open > 0.02f) panel(g, pX, pY, pH, open, accent);
        } finally { g.pose().popMatrix(); }
        if (!down && slider != null) { slider = null; HudManager.save(); }
    }

    private void boxes(Gfx g, int mouseX, int mouseY, int accent, boolean blocked) {
        List<HudModule> modules = HudManager.getModules();
        HudModule hover = null;
        if (!blocked && slider == null) for (int i = modules.size() - 1; i >= 0 && hover == null; i--) {
            HudModule m = modules.get(i);
            if (!m.isEnabled() || !boxed(m)) continue;
            if (mouseX >= m.getX() - 2 && mouseX <= m.getX() + m.getWidth() + 2 && mouseY >= m.getY() - 2 && mouseY <= m.getY() + m.getHeight() + 2) hover = m;
        }
        if (clicked && hover != null && pressed == null) {
            pressed = hover; moved = false;
            offX = mouseX - hover.getX(); offY = mouseY - hover.getY(); pressX = mouseX; pressY = mouseY;
        }
        if (down && pressed != null) {
            if (Math.abs(mouseX - pressX) > 2 || Math.abs(mouseY - pressY) > 2) moved = true;
            if (moved) {
                pressed.setX(Math.max(0, Math.min(mouseX - offX, this.width - pressed.getWidth())));
                pressed.setY(Math.max(0, Math.min(mouseY - offY, this.height - pressed.getHeight())));
            }
        }
        if (!down && pressed != null) {
            if (!moved) { click(); select(pressed); }
            else { HudManager.save(); if (pressed == selected) placePanel(); }
            pressed = null;
        }
        for (HudModule m : modules) {
            if (!m.isEnabled() || !boxed(m)) continue;
            try { m.renderScaled(g, minecraft); } catch (Throwable ignored) {}
            int x = m.getX() - 2, y = m.getY() - 2, w = m.getWidth() + 4, h = m.getHeight() + 4;
            boolean sel = m == selected, drag = m == pressed && moved, hov = m == hover;
            int c = sel || drag ? accent : hov ? 0xCCFFFFFF : 0x40FFFFFF;
            g.fill(x, y, x + w, y + 1, c); g.fill(x, y + h - 1, x + w, y + h, c);
            g.fill(x, y + 1, x + 1, y + h - 1, c); g.fill(x + w - 1, y + 1, x + w, y + h - 1, c);
            if (sel || drag || hov) {
                int ly = y - 11 < 0 ? y + h + 2 : y - 11;
                g.fill(x, ly - 1, x + font.width(m.getName()) + 4, ly + 9, 0xB0000000);
                g.drawString(font, m.getName(), x + 2, ly, sel || drag ? accent : 0xFFFFFFFF, false);
            }
        }
    }

    // ───────────────────────── the settings panel ─────────────────────────

    private void panel(Gfx g, float x, float y, float h, float al, int accent) {
        HudModule m = selected;
        rect(g, x, y, PW, h, 10, a(0xF20E121C, al));
        ring(g, x, y, PW, h, 10, a(0x33FFFFFF, al));
        // Head: icon, name, what kind of module, close.
        rect(g, x + 12, y + 12, 28, 28, 7, a(accent, 0.22f * al));
        moduleIcon(g, m.getId(), x + 26, y + 26, 16, a(Glass.lighten(accent, 0.35f), al));
        text(g, fit("§l" + m.getName(), PW - 90, 1.5f), x + 48, y + 13, 1.5f, a(0xFFFFFFFF, al));
        String kind = m.getCategory() == HudModule.Category.OPTIMIZATION ? "Performance" : boxed(m) ? "HUD" : "Gameplay";
        String what = com.iceymod.hud.ModuleInfo.of(m.getId());
        text(g, what == null ? kind : fit(what, PW - 60, 1f), x + 48, y + 30, 1f, a(MUTED, al));
        float cx = x + PW - 12 - 22;
        boolean chov = over(cx, y + 14, 22, 22);
        float chv = ease("pclose", chov, 16f);
        rect(g, cx, y + 14, 22, 22, 6, a(0xFFFFFFFF, (0.06f + 0.10f * chv) * al));
        icon(g, Icons.CLOSE, cx + 11, y + 25, 11, a(mix(TEXT, 0xFFFFFFFF, chv), al));
        if (chov && clicked) { click(); swallowClick(); selected = null; listening = false; return; }

        float cy = y + 52;
        List<Setting<?>> mine = own(m), look = style(m);
        if (!mine.isEmpty() && !look.isEmpty()) {
            String[] tabs = { "Settings", "Style" };
            char[] icons = { Icons.SETTINGS, Icons.PALETTE };
            float tx = x + 12;
            for (int i = 0; i < 2; i++) {
                float tw = textW("§l" + tabs[i], 1f) + 34;
                boolean hov = over(tx, cy, tw, 22);
                float on = ease("tab" + i, tab == i, 16f), hv = ease("tabh" + i, hov, 16f);
                rect(g, tx, cy, tw, 22, 6, a(mix(mix(0x14FFFFFF, 0x26FFFFFF, hv), accent, on), al));
                if (on < 0.5f) ring(g, tx, cy, tw, 22, 6, a(0x26FFFFFF, al));
                int ink = mix(TEXT, SceneMenuScreen.ink(accent), on);
                icon(g, icons[i], tx + 13, cy + 11, 11, a(ink, al));
                text(g, "§l" + tabs[i], tx + 24, cy + 7, 1f, a(ink, al));
                if (hov && clicked && tab != i) { click(); swallowClick(); tab = i; scroll = 0; openColor = null; listening = false; }
                tx += tw + 6;
            }
            cy += 30;
        } else tab = mine.isEmpty() ? 1 : 0;

        listTop = cy; listBottom = y + h - 44;
        List<Setting<?>> list = tab == 0 ? mine : look;
        g.enableScissor(Math.round(x + 1), Math.round(listTop), Math.round(x + PW - 1), Math.round(listBottom));
        float ry = listTop - scroll;
        try {
            // On / off first, always.
            if (tab == 0 || mine.isEmpty()) {
                boolean hov = card(g, x, ry, 30, "Enabled", al);
                toggle(g, x, ry, 30, m.isEnabled(), "on:" + m.getId(), accent, al);
                if (hov && clicked) { click(); swallowClick(); m.toggle(); HudManager.save(); }
                ry += 35;
                ry += keyRow(g, m, x, ry, accent, al) + 5;
            }
            for (Setting<?> st : list) ry += row(g, m, st, x, ry, accent, al) + 5;
            if (list.isEmpty() && tab == 0 && mine.isEmpty() && look.isEmpty()) text(g, "Nothing else to set here.", x + 14, ry + 6, 1f, a(MUTED, al));
        } finally { g.disableScissor(); }
        maxScroll = Math.max(0, (ry + scroll) - listBottom + 4);
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        if (maxScroll > 0) {
            float view = listBottom - listTop, bar = Math.max(18, view * view / (view + maxScroll));
            rect(g, x + PW - 5, listTop + (view - bar) * (scroll / maxScroll), 2, bar, 1, a(0x66FFFFFF, al));
        }

        // Foot
        float by = y + h - 34;
        boolean rh = over(x + 12, by, PW - 24, 22);
        float rv = ease("reset", rh, 16f);
        rect(g, x + 12, by, PW - 24, 22, 6, a(0xFFFFFFFF, (0.06f + 0.08f * rv) * al));
        ring(g, x + 12, by, PW - 24, 22, 6, a(0x26FFFFFF, al));
        textC(g, "Reset to defaults", x + PW / 2f, by + 7, 1f, a(mix(TEXT, 0xFFFFFFFF, rv), al));
        if (rh && clicked) { click(); swallowClick(); reset(m); }
        if (clicked && over(x, y, PW, h)) swallowClick();
    }

    @SuppressWarnings({ "rawtypes", "unchecked" })
    private void reset(HudModule m) {
        for (Setting st : m.getSettings()) st.set(st.getDefault());
        HudManager.save();
    }

    /** The key that switches this module while playing: click, then press the key. Escape takes it away. */
    private float keyRow(Gfx g, HudModule m, float x, float y, int accent, float al) {
        boolean hov = card(g, x, y, 30, "Toggle key", al);
        boolean esc = com.iceymod.compat.Input.keyDown(com.mojang.blaze3d.platform.InputConstants.KEY_ESCAPE);
        if (listening) {
            if (esc) { m.setToggleKey(""); listening = false; escHeld = true; HudManager.save(); }
            else {
                String k = com.iceymod.hud.ToggleKeys.pressed();
                if (k != null) { click(); m.setToggleKey(k); listening = false; HudManager.save(); }
            }
        }
        if (!esc) escHeld = false;
        String cur = listening ? "Press a key" : fit(com.iceymod.hud.ToggleKeys.label(m.getToggleKey()), 90, 1f);
        float w = textW("§l" + cur, 1f) + 18, bx = x + PW - 12 - 9 - w;
        rect(g, bx, y + 6, w, 18, 5, a(listening ? accent : 0xFFFFFFFF, (listening ? 1f : 0.10f) * al));
        if (!listening) ring(g, bx, y + 6, w, 18, 5, a(0x30FFFFFF, al));
        text(g, "§l" + cur, bx + 9, y + 11, 1f, a(listening ? SceneMenuScreen.ink(accent) : 0xFFFFFFFF, al));
        if (hov && clicked) {
            click(); swallowClick();
            listening = !listening;
            if (listening) com.iceymod.hud.ToggleKeys.listen();
        }
        return 30;
    }

    /** Escape takes the key away while one is being chosen; it does not close the screen then. */
    @Override
    public boolean shouldCloseOnEsc() { return !listening && !escHeld; }

    private boolean inList() { return my >= listTop && my < listBottom; }

    /** The card behind one setting and its name; true while the mouse is on it. */
    private boolean card(Gfx g, float x, float y, float h, String label, float al) {
        boolean hov = slider == null && inList() && over(x + 12, y, PW - 24, h);
        float hv = ease("card" + label, hov, 16f);
        rect(g, x + 12, y, PW - 24, h, 7, a(0xFFFFFFFF, (0.055f + 0.035f * hv) * al));
        ring(g, x + 12, y, PW - 24, h, 7, a(0x1CFFFFFF, al));
        text(g, "§l" + fit(label, PW - 24 - 90, 1f), x + 23, y + 11, 1f, a(TEXT, al));
        return hov;
    }

    private void toggle(Gfx g, float x, float y, float h, boolean on, String key, int accent, float al) {
        float k = ease("sw" + key, on, 18f);
        float sx = x + PW - 12 - 11 - 26, sy = y + (h - 14) / 2f;
        textR(g, on ? "On" : "Off", sx - 6, y + 11, 1f, a(MUTED, al));
        rect(g, sx, sy, 26, 14, 6, a(mix(0xFF4A5264, accent, k), al));
        rect(g, sx + 2 + k * 12, sy + 2, 10, 10, 5, a(0xFFFFFFFF, al));
    }

    /** A slider from x0 over {@code w}; returns the new position (0..1) while it is held, else -1. */
    private float slide(Gfx g, String key, float x0, float y, float w, float t, int accent, float al) {
        boolean hov = inList() && over(x0 - 5, y - 7, w + 10, 16);
        if (hov && clicked && slider == null) { slider = key; swallowClick(); }
        boolean held = key.equals(slider) && down;
        float hv = ease("sl" + key, hov || held, 16f);
        rect(g, x0, y, w, 3, 1, a(0xFF3A4254, al));
        rect(g, x0, y, Math.max(3, w * t), 3, 1, a(accent, al));
        float kx = x0 + w * t;
        rect(g, kx - 5 - hv, y - 4 - hv, 10 + 2 * hv, 10 + 2 * hv, 5, a(0xFFFFFFFF, al));
        return held ? clamp01((mx - x0) / w) : -1f;
    }

    /** One setting; returns how tall it is. */
    private float row(Gfx g, HudModule m, Setting<?> st, float x, float y, int accent, float al) {
        String key = m.getId() + ":" + st.id;
        if (st instanceof BoolSetting bs) {
            boolean hov = card(g, x, y, 30, st.label, al);
            toggle(g, x, y, 30, bs.get(), key, accent, al);
            if (hov && clicked) { click(); swallowClick(); bs.set(!bs.get()); HudManager.save(); }
            return 30;
        }
        if (st instanceof IntSetting is) {
            card(g, x, y, 44, st.label, al);
            textR(g, "§l" + is.get(), x + PW - 23, y + 11, 1f, a(Glass.lighten(accent, 0.35f), al));
            float t = is.max > is.min ? (is.get() - is.min) / (float) (is.max - is.min) : 0f;
            float v = slide(g, key, x + 24, y + 31, PW - 48, t, accent, al);
            if (v >= 0) is.set(is.min + Math.round(v * (is.max - is.min) / (float) is.step) * is.step);
            return 44;
        }
        if (st instanceof DoubleSetting ds) {
            card(g, x, y, 44, st.label, al);
            textR(g, "§l" + String.format("%.1f", ds.get()), x + PW - 23, y + 11, 1f, a(Glass.lighten(accent, 0.35f), al));
            float t = ds.max > ds.min ? (float) ((ds.get() - ds.min) / (ds.max - ds.min)) : 0f;
            float v = slide(g, key, x + 24, y + 31, PW - 48, t, accent, al);
            if (v >= 0) ds.set(ds.min + Math.round(v * (ds.max - ds.min) / ds.step) * ds.step);
            return 44;
        }
        if (st instanceof EnumSetting es) {
            boolean hov = card(g, x, y, 30, st.label, al);
            String cur = fit(es.getCurrentOption(), 78, 1f);
            float w = textW(cur, 1f) + 26, bx = x + PW - 12 - 9 - w;
            rect(g, bx, y + 6, w, 18, 5, a(0xFFFFFFFF, 0.10f * al));
            ring(g, bx, y + 6, w, 18, 5, a(0x30FFFFFF, al));
            text(g, cur, bx + 8, y + 11, 1f, a(0xFFFFFFFF, al));
            icon(g, Icons.CHEVRON, bx + w - 10, y + 15, 9, a(MUTED, al));
            if (hov && clicked) { click(); swallowClick(); es.cycle(); HudManager.save(); }
            return 30;
        }
        if (st instanceof ColorSetting cs) {
            boolean isOpen = openColor == st;
            float h = isOpen ? 30 + 68 : 30;
            card(g, x, y, h, st.label, al);
            boolean hov = slider == null && inList() && over(x + 12, y, PW - 24, 30);
            int c = cs.get();
            float bx = x + PW - 12 - 11 - 30;
            textR(g, String.format("#%06X", c & 0xFFFFFF), bx - 6, y + 11, 1f, a(MUTED, al));
            rect(g, bx, y + 8, 30, 14, 4, a(0xFF000000 | c, al));
            ring(g, bx, y + 8, 30, 14, 4, a(0x66FFFFFF, al));
            if (hov && clicked) { click(); swallowClick(); openColor = isOpen ? null : st; }
            if (isOpen) {
                // The ready-made colours, then red, green and blue.
                float sx = x + 23;
                for (int i = 0; i < ColorSetting.PALETTE.length; i++) {
                    int pc = ColorSetting.PALETTE[i];
                    boolean ph = inList() && over(sx, y + 31, 16, 16);
                    rect(g, sx, y + 31, 16, 16, 4, a(pc, al));
                    ring(g, sx, y + 31, 16, 16, 4, a((pc & 0xFFFFFF) == (c & 0xFFFFFF) ? 0xFFFFFFFF : ph ? 0xAAFFFFFF : 0x40FFFFFF, al));
                    if (ph && clicked) { click(); swallowClick(); cs.set(pc); HudManager.save(); }
                    sx += 19.4f;
                }
                int[] tint = { 0xFFE5484D, 0xFF46C46E, 0xFF4C8DF6 };
                for (int ch = 0; ch < 3; ch++) {
                    int shift = 16 - ch * 8;
                    float v = slide(g, key + ch, x + 24, y + 58 + ch * 13, PW - 48, ((c >> shift) & 0xFF) / 255f, tint[ch], al);
                    if (v >= 0) { c = (c & ~(0xFF << shift)) | (Math.round(v * 255) << shift) | 0xFF000000; cs.set(c); }
                }
            }
            return h;
        }
        if (st instanceof ItemListSetting ls) {
            boolean hov = card(g, x, y, 30, st.label, al);
            String cur = ls.size() == 0 ? "Choose" : ls.size() + " chosen";
            float w = textW("§l" + cur, 1f) + 26, bx = x + PW - 12 - 9 - w;
            rect(g, bx, y + 6, w, 18, 5, a(accent, al));
            int ink = SceneMenuScreen.ink(accent);
            text(g, "§l" + cur, bx + 8, y + 11, 1f, a(ink, al));
            icon(g, Icons.CHEVRON, bx + w - 10, y + 15, 9, a(ink, al));
            if (hov && clicked) { click(); swallowClick(); HudManager.save(); MC.setScreen(minecraft, new ItemPickerScreen(ls, st.label, this)); }
            return 30;
        }
        card(g, x, y, 30, st.label, al);
        return 30;
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        if (selected != null) { scroll = Math.max(0, Math.min(maxScroll, scroll - (float) vertical * 34f)); return true; }
        return super.mouseScrolled(mouseX, mouseY, horizontal, vertical);
    }

    @Override
    public void onClose() {
        HudManager.save();
        MC.setScreen(minecraft, parent);
    }
}
