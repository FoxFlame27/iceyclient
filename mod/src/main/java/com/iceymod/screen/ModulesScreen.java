package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.Input;
import com.iceymod.hud.HudManager;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.network.chat.Component;

/**
 * What the three looks of the Y menu (Cards, Panels and Classic) share: the
 * blurred game behind them, the search field, switches, small buttons,
 * the colour dots and the tooltip.
 */
abstract class ModulesScreen extends VirtualScreen {
    static final int TEXT = 0xFFD9E1ED;
    static final int PANEL = 0xF2111929;
    static final int MUTED = 0xFF93A0B8;

    protected static String searchQuery = "";
    protected EditBox search;
    protected boolean searchOn;
    protected boolean rightClicked;
    private boolean prevRight = true;
    protected String tooltip;
    private final long openedAt = System.currentTimeMillis();

    protected ModulesScreen(Component title) { super(title); }

    /** One frame; {@code t} is the time since the menu opened, in seconds. */
    protected abstract void draw(Gfx g, int accent, float t, float delta);
    protected abstract void searched();

    @Override
    protected void init() {
        String keep = search != null ? search.getValue() : searchQuery;
        search = new EditBox(this.font, 0, 0, 100, 10, Component.literal(""));
        search.setBordered(false);
        search.setMaxLength(32);
        search.setTextColor(0xFFFFFFFF);
        search.setValue(keep);
        try {
            if (UiFont.usable(this.font)) search.addFormatter((text, start) -> net.minecraft.util.FormattedCharSequence.forward(text, UiFont.style(false)));
        } catch (Throwable ignored) {}
        search.setResponder(v -> { if (!v.equals(searchQuery)) { searchQuery = v; searched(); } });
        addWidget(search);
    }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {
        // The game goes soft, so nothing in it competes with the menu.
        try { g.blurBehind(); } catch (Throwable ignored) {}
        g.fill(0, 0, this.width, this.height, 0xD00A1120);
    }

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        beginFrame(mouseX, mouseY);
        boolean right = false;
        try { right = Input.mouseDown(InputConstants.MOUSE_BUTTON_RIGHT); } catch (Throwable ignored) {}
        rightClicked = right && !prevRight;
        prevRight = right;
        tooltip = null;
        g.pose().pushMatrix();
        try {
            g.pose().scale(s, s);
            draw(g, MenuPrefs.accent(), (System.currentTimeMillis() - openedAt) / 1000f, delta);
            if (tooltip != null) {
                try { g.nextStratum(); } catch (Throwable ignored) {}
                String tip = fit(tooltip, VW - 24, 1f);
                float w = textW(tip, 1f) + 16;
                float x = Math.max(4, Math.min(mx + 12, VW - w - 4)), y = my - 24 < 4 ? my + 16 : my - 24;
                rect(g, x, y, w, 19, 6, 0xF5101828);
                ring(g, x, y, w, 19, 6, 0x33FFFFFF);
                text(g, tip, x + 8, y + 6, 1f, 0xFFFFFFFF);
            }
        } finally {
            g.pose().popMatrix();
        }
        // A click that landed on nothing takes the keyboard away from the search field.
        if (clicked) searchOn = false;
        search.setFocused(searchOn);
        if (searchOn) { if (getFocused() != search) setFocused(search); }
        else if (getFocused() == search) setFocused(null);
    }

    /** Ink that reads on the accent colour: dark on a light accent, white on a deep one. */
    static int onInk(int accent) {
        float lum = (0.299f * ((accent >> 16) & 0xFF) + 0.587f * ((accent >> 8) & 0xFF) + 0.114f * (accent & 0xFF)) / 255f;
        return lum > 0.56f ? 0xFF06121D : 0xFFFFFFFF;
    }

    protected void searchField(Gfx g, float x, float y, float w, float h, int accent, float in, float delta) {
        boolean hov = over(x, y, w, h);
        if (clicked && hov) { searchOn = true; swallowClick(); }
        float fv = ease("search", searchOn, 16f), hv = ease("searchh", hov, 16f);
        rect(g, x, y, w, h, 8, a(0xFFFFFFFF, (0.08f + 0.05f * hv) * in));
        if (fv > 0.02f) ring(g, x, y, w, h, 8, a(0xFF000000 | accent, fv * in));
        icon(g, Icons.SEARCH, x + 15, y + h / 2f, 12, a(mix(MUTED, 0xFFFFFFFF, fv), in));
        search.setX(Math.round(x + 28)); search.setY(Math.round(y + h / 2f - 4)); search.setWidth(Math.round(w - 36));
        search.setHint(UiFont.usable(this.font) ? Component.literal("Search mods").withStyle(UiFont.style(false).withColor(0x93A0B8)) : Component.literal("§7Search mods"));
        g.enableScissor(Math.round(x + 26), Math.round(y + 2), Math.round(x + w - 6), Math.round(y + h - 2));
        try { g.drawWidget(search, Math.round(mx), Math.round(my), delta); } finally { g.disableScissor(); }
    }

    /** The cross that closes the menu. True when it was clicked. */
    protected boolean closeButton(Gfx g, float x, float y, float size, float in) {
        boolean hov = over(x, y, size, size);
        float hv = ease("close", hov, 16f);
        rect(g, x, y, size, size, 8, a(0xFFFFFFFF, (0.08f + 0.12f * hv) * in));
        icon(g, Icons.CLOSE, x + size / 2f, y + size / 2f, 12, a(mix(TEXT, 0xFFFFFFFF, hv), in));
        if (!hov || !clicked) return false;
        click(); swallowClick();
        return true;
    }

    /** A switch; {@code k} runs from 0 (off) to 1 (on). */
    protected void knob(Gfx g, float x, float y, int w, int h, float k, int accent, float in) {
        Glass.round(g, x, y, w, h, a(mix(0x38FFFFFF, 0xFF000000 | accent, k), in));
        int d = h - 4;
        Glass.round(g, x + 2 + k * (w - d - 4), y + 2, d, d, a(mix(0xFFC6CFDD, 0xFFFFFFFF, k), in));
    }

    protected float colourDotsW() { return MenuPrefs.ACCENTS.length * 20 - 6; }
    protected void colourDots(Gfx g, float x, float y, int accent, float in) {
        for (int i = 0; i < MenuPrefs.ACCENTS.length; i++) {
            int c = MenuPrefs.ACCENTS[i];
            float cx = x + i * 20;
            boolean selected = (c & 0xFFFFFF) == (accent & 0xFFFFFF), hover = over(cx - 3, y - 3, 20, 20);
            float hv = ease("sw" + i, hover || selected, 16f);
            if (hv > 0.02f) {
                Glass.round(g, cx - 3, y - 3, 20, 20, a(selected ? 0xFFFFFFFF : 0x99FFFFFF, hv * in));
                Glass.round(g, cx - 1.5f, y - 1.5f, 17, 17, a(0xFF111A2C, hv * in));
            }
            Glass.round(g, cx, y, 14, 14, a(0xFF000000 | c, in));
            if (hover) {
                tooltip = MenuPrefs.ACCENT_NAMES[i];
                if (clicked) { click(); swallowClick(); MenuPrefs.setAccent(c); }
            }
        }
    }

    /** Opens another screen, with what was switched here saved. */
    protected void go(net.minecraft.client.gui.screens.Screen next) {
        HudManager.save();
        com.iceymod.compat.MC.setScreen(minecraft, next);
    }

    // ── The other pages, and the looks ───────────────────────────────────

    /** The bar along the bottom; {@code now} is the entry of the look that is open. */
    protected void footer(Gfx g, int now, int accent, float in) {
        String[] labels = { "Edit HUD", "Cosmetics", "Installed mods", "Cards", "Panels", "Classic" };
        char[] ic = { Icons.HUD, Icons.COSMETICS, Icons.PACKS, Icons.CARDS, Icons.PANELS, Icons.CLASSIC };
        float[] w = new float[labels.length];
        float total = 6 + 13;
        for (int i = 0; i < labels.length; i++) { w[i] = textW((i == now ? "§l" : "") + labels[i], 1f) + (iconsUsable() ? 38 : 22); total += w[i]; }
        float x = (VW - total) / 2f, y = VH - 44 + (1f - in) * 10f, h = 32;
        rect(g, x, y, total, h, 10, a(PANEL, in));
        ring(g, x, y, total, h, 10, a(0x17FFFFFF, in));
        x += 3;
        for (int i = 0; i < labels.length; i++) {
            if (i == 3) { g.fill(Math.round(x + 6), Math.round(y + 9), Math.round(x + 7), Math.round(y + h - 9), a(0x33FFFFFF, in)); x += 13; }
            boolean here = i == now, hov = over(x, y + 3, w[i], h - 6);
            float hv = ease("foot" + i, hov, 16f);
            if (here) rect(g, x, y + 3, w[i], h - 6, 8, a(0xFF000000 | accent, in));
            else if (hv > 0.02f) rect(g, x, y + 3, w[i], h - 6, 8, a(0xFFFFFFFF, 0.12f * hv * in));
            int ink = here ? onInk(accent) : mix(TEXT, 0xFFFFFFFF, hv);
            icon(g, ic[i], x + 17, y + h / 2f, 13, a(ink, in));
            text(g, (here ? "§l" : "") + labels[i], x + (iconsUsable() ? 28 : 11), y + h / 2f - 4, 1f, a(ink, in));
            if (hov && clicked && !here) {
                click(); swallowClick();
                switch (i) {
                    case 0 -> go(new HudEditScreen(this));
                    case 1 -> go(new CosmeticsScreen(this));
                    case 2 -> go(new ModListScreen(this));
                    case 3 -> { MenuPrefs.setStyle(MenuPrefs.STYLE_CARDS); go(new CardMenuScreen()); }
                    case 4 -> { MenuPrefs.setStyle(MenuPrefs.STYLE_PANELS); go(new PanelMenuScreen()); }
                    default -> { MenuPrefs.setStyle(MenuPrefs.STYLE_GRID); go(new IceyModScreen()); }
                }
                return;
            }
            x += w[i];
        }
    }

    @Override
    public void onClose() {
        HudManager.save();
        super.onClose();
    }
}
