package com.iceymod.screen;

import com.iceymod.Branding;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.Input;
import com.iceymod.hud.HudManager;
import com.iceymod.hud.HudModule;
import com.iceymod.hud.ModuleInfo;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The Y menu in its "Classic" style: one window in the middle with the
 * groups as tabs and pages of buttons that say On or Off.
 *
 * Click a button to switch its module; right click, or its gear, opens the
 * settings. The arrow keys walk over the buttons, Enter or Space switches,
 * Page Up and Page Down (or the wheel) turn the page.
 */
public class IceyModScreen extends ModulesScreen {
    private static final PanelMenuScreen.Group[] GROUPS = PanelMenuScreen.Group.values();
    private static final int PAD = 18, GAP = 7, TILE_H = 33;

    // Kept between openings so the menu comes back the way it was left.
    private static int filter = -1;                 // -1 = all, else a Group ordinal
    private static int page;

    private int selected = -1;                      // the button the arrow keys are on, -1 until they are used
    private int cols = 4, perPage = 24, pages = 1;
    private List<HudModule> shown = new ArrayList<>();
    private final Map<Integer, Boolean> heldKeys = new HashMap<>();

    public IceyModScreen() { super(Component.literal(Branding.name())); }

    @Override
    protected void searched() { page = 0; selected = -1; }

    private void turn(int to) {
        int next = Math.max(0, Math.min(pages - 1, to));
        if (next == page) return;
        page = next;
        if (selected >= 0) selected = page * perPage;
    }

    @Override
    protected void draw(Gfx g, int accent, float t, float delta) {
        float in = outCubic(span(t, 0f, 0.22f));
        float w = Math.min(VW - 32, 780), room = VH - 14 - 58;
        // As many rows as fit, up to seven: the window is as high as its buttons.
        int rows = Math.max(1, Math.min(7, (int) ((room - 96 - 44 + GAP) / (TILE_H + GAP))));
        float h = 96 + rows * (TILE_H + GAP) - GAP + 44;
        float x = Math.round((VW - w) / 2f), y = Math.round(14 + Math.max(0, (room - h) / 2f) + (1f - in) * 12f);
        cols = Math.max(2, (int) ((w - 2 * PAD + GAP) / (160 + GAP)));
        perPage = cols * rows;

        String q = searchQuery == null ? "" : searchQuery.toLowerCase().trim();
        List<List<HudModule>> lists = new ArrayList<>();
        for (int i = 0; i < GROUPS.length; i++) lists.add(new ArrayList<>());
        int on = 0, all = 0;
        for (HudModule m : HudManager.getModules()) {
            int i = PanelMenuScreen.groupOf(m).ordinal();
            if (filter >= 0 && i != filter) continue;
            all++;
            if (m.isEnabled()) on++;
            if (q.isEmpty() || m.getName().toLowerCase().contains(q)) lists.get(i).add(m);
        }
        shown = new ArrayList<>();
        for (List<HudModule> l : lists) shown.addAll(l);
        pages = Math.max(1, (shown.size() + perPage - 1) / perPage);
        page = Math.max(0, Math.min(page, pages - 1));
        try { keys(); } catch (Throwable ignored) {}

        rect(g, x, y, w, h, 12, a(PANEL, in));
        ring(g, x, y, w, h, 12, a(0x1FFFFFFF, in));

        float end = logo(g, x + PAD, y + 14, in);
        float cx = x + w - 14 - 28;
        if (closeButton(g, cx, y + 14, 28, in)) { onClose(); return; }
        float sw = Math.min(220, cx - 8 - end - 20);
        if (sw >= 80) searchField(g, cx - 8 - sw, y + 14, sw, 28, accent, in, delta);

        tabs(g, x + PAD, y + 56, w - 2 * PAD, accent, in);

        float tileW = (w - 2 * PAD - (cols - 1) * GAP) / cols, gy = y + 96;
        if (shown.isEmpty()) {
            icon(g, Icons.SEARCH, x + w / 2f, gy + 40, 24, a(MUTED, in));
            textC(g, "No mod is called that", x + w / 2f, gy + 64, 1f, a(TEXT, in));
        }
        for (int i = page * perPage; i < Math.min(shown.size(), (page + 1) * perPage); i++) {
            int r = i - page * perPage;
            tile(g, i, x + PAD + (r % cols) * (tileW + GAP), gy + (r / cols) * (TILE_H + GAP), tileW, accent, in);
        }

        // Along the bottom of the window: how many are on, the pages, the colour.
        float by = y + h - 33;
        text(g, on + " of " + all + " on", x + PAD, by + 8, 1f, a(MUTED, in));
        if (pages > 1) {
            String n = (page + 1) + " / " + pages;
            float half = 28;
            textC(g, n, x + w / 2f, by + 8, 1f, a(TEXT, in));
            if (arrow(g, Icons.CHEVRON_LEFT, "prev", x + w / 2f - half - 24, by, page > 0, in)) turn(page - 1);
            if (arrow(g, Icons.CHEVRON, "next", x + w / 2f + half, by, page < pages - 1, in)) turn(page + 1);
        }
        colourDots(g, x + w - PAD - colourDotsW(), by + 5, accent, in);

        footer(g, 5, accent, in);
    }

    private void tabs(Gfx g, float x, float y, float w, int accent, float in) {
        float each = w / (GROUPS.length + 1);
        rect(g, x, y, w, 28, 8, a(0x0FFFFFFF, in));
        for (int i = -1; i < GROUPS.length; i++) {
            String label = i < 0 ? "All" : GROUPS[i].title;
            float tx = x + (i + 1) * each;
            boolean here = filter == i, hov = over(tx, y, each, 28);
            float hv = ease("tab" + i, hov, 16f), sv = ease("tabon" + i, here, 18f);
            rect(g, tx + 2, y + 2, each - 4, 24, 7, a(mix(a(0xFFFFFFFF, 0.08f * hv), 0xFF000000 | accent, sv), in));
            int ink = mix(mix(TEXT, 0xFFFFFFFF, hv), onInk(accent), sv);
            String str = (here ? "§l" : "") + label;
            boolean pic = iconsUsable() && each > 90;
            float tw = textW(str, 1f) + (pic ? 18 : 0), sx = tx + (each - tw) / 2f;
            if (pic) icon(g, i < 0 ? Icons.CARDS : CardMenuScreen.GROUP_ICONS[i], sx + 6, y + 14, 12, a(ink, in));
            text(g, str, sx + (pic ? 18 : 0), y + 10, 1f, a(ink, in));
            if (hov && clicked && !here) { click(); swallowClick(); filter = i; page = 0; selected = -1; }
        }
    }

    private boolean arrow(Gfx g, char ic, String key, float x, float y, boolean usable, float in) {
        boolean hov = usable && over(x, y, 24, 24);
        float hv = ease(key, hov, 16f);
        rect(g, x, y, 24, 24, 7, a(0xFFFFFFFF, (usable ? 0.08f + 0.10f * hv : 0.03f) * in));
        icon(g, ic, x + 12, y + 12, 13, a(usable ? mix(TEXT, 0xFFFFFFFF, hv) : 0x59FFFFFF, in));
        if (!hov || !clicked) return false;
        click(); swallowClick();
        return true;
    }

    private void tile(Gfx g, int index, float x, float y, float w, int accent, float in) {
        HudModule m = shown.get(index);
        boolean hover = over(x, y, w, TILE_H);
        float hv = ease("tile" + m.getId(), hover, 16f), k = ease("on" + m.getId(), m.isEnabled(), 14f);
        int bright = Glass.lighten(accent, 0.25f);
        rect(g, x, y, w, TILE_H, 8, a(0xFFFFFFFF, (0.055f + 0.06f * hv) * in));
        if (k > 0.02f) rect(g, x, y, w, TILE_H, 8, a(0xFF000000 | accent, 0.17f * k * in));
        if (index == selected) ring(g, x, y, w, TILE_H, 8, a(0xFF000000 | accent, in));

        float mid = y + TILE_H / 2f, left = x + 12, right = x + w - 12;
        if (iconsUsable()) {
            icon(g, Icons.of(m.getId()), left + 6, mid, 14, a(mix(mix(0xFF8794AC, 0xFFFFFFFF, hv), bright, k), in));
            left += 22;
        }
        textR(g, m.isEnabled() ? "§lOn" : "Off", right, mid - 4, 1f, a(mix(0xFF7D8AA3, bright, k), in));
        right -= 24;
        boolean gear = false;
        if (hover) {
            gear = over(right - 19, y + 6, 21, 21);
            if (gear) rect(g, right - 19, y + 6, 21, 21, 6, a(0x29FFFFFF, in));
            icon(g, Icons.SETTINGS, right - 8.5f, mid, 12, a(gear ? 0xFFFFFFFF : 0xFFB4C0D2, in));
            right -= 20;
        }
        String label = PanelMenuScreen.labelOf(m, PanelMenuScreen.groupOf(m)), cut = fit(label, right - 3 - left, 1f);
        text(g, cut, left, mid - 4, 1f, a(mix(mix(0xFFBAC5D7, 0xFFFFFFFF, hv), 0xFFFFFFFF, k), in));

        if (!hover) return;
        String what = ModuleInfo.of(m.getId());
        tooltip = gear ? "Settings" : what == null ? (cut.equals(label) ? null : label) : cut.equals(label) ? what : label + ": " + what;
        if (rightClicked || (clicked && gear)) {
            if (clicked) swallowClick();
            rightClicked = false;
            click();
            go(new HudEditScreen(this, m));
        } else if (clicked) {
            click(); swallowClick();
            m.toggle();
            HudManager.save();
        }
    }

    // ── Keyboard (polled: the key callbacks differ between game versions) ──

    private boolean pressed(int key) {
        boolean now = Input.keyDown(key);
        Boolean before = heldKeys.put(key, now);
        // A key already held when the menu opens is not a press.
        return now && before != null && !before;
    }

    private void keys() {
        boolean up = pressed(InputConstants.KEY_UP), down = pressed(InputConstants.KEY_DOWN);
        boolean left = pressed(InputConstants.KEY_LEFT), right = pressed(InputConstants.KEY_RIGHT);
        boolean enter = pressed(InputConstants.KEY_RETURN), space = pressed(InputConstants.KEY_SPACE);
        boolean pageUp = pressed(InputConstants.KEY_PAGEUP), pageDown = pressed(InputConstants.KEY_PAGEDOWN);
        if (searchOn || shown.isEmpty()) return;
        if (pageUp) turn(page - 1);
        if (pageDown) turn(page + 1);
        int step = up ? -cols : down ? cols : left ? -1 : right ? 1 : 0;
        if (step != 0) {
            int next = selected < 0 || selected >= shown.size() ? page * perPage : selected + step;
            if (next >= 0 && next < shown.size()) { selected = next; page = next / perPage; }
        }
        if ((enter || space) && selected >= 0 && selected < shown.size()) {
            click();
            shown.get(selected).toggle();
            HudManager.save();
        }
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
        if (verticalAmount == 0) return super.mouseScrolled(mouseX, mouseY, horizontalAmount, verticalAmount);
        turn(page + (verticalAmount < 0 ? 1 : -1));
        return true;
    }
}
