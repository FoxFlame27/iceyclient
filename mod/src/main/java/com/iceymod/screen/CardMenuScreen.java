package com.iceymod.screen;

import com.iceymod.Branding;
import com.iceymod.IceyMod;
import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.IceyScreen;
import com.iceymod.compat.MC;
import com.iceymod.hud.HudManager;
import com.iceymod.hud.HudModule;
import com.iceymod.hud.ModuleInfo;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The Y menu in its "Cards" style: the groups and the other pages on the
 * left, and a card per module with its icon, what it does and a switch.
 *
 * Click a card to switch its module; right click, or the gear on the
 * card, opens its settings. Drawn on the fine canvas of
 * {@link VirtualScreen}, with the mouse polled (click callbacks differ
 * between game versions).
 */
public class CardMenuScreen extends ModulesScreen {
    private static final int SIDE_W = 178;
    private static final int PAD = 20;
    private static final int GAP = 8;
    private static final int CARD_H = 62;
    private static final int GRID_Y = 60;

    private static final PanelMenuScreen.Group[] GROUPS = PanelMenuScreen.Group.values();
    static final char[] GROUP_ICONS = { Icons.G_HUD, Icons.G_COMBAT, Icons.G_WORLD, Icons.G_PLAYER, Icons.G_PERFORMANCE };

    // Kept between openings so the menu comes back the way it was left.
    private static float scrollTo;
    private static int filter = -1;                 // -1 = all, else a Group ordinal

    private float scroll = scrollTo;
    private float maxScroll;
    private final Map<String, String[]> wrapped = new HashMap<>();
    private int wrappedFor;

    public CardMenuScreen() { super(Component.literal(Branding.name())); }

    /** The Y menu in whichever style is chosen. */
    public static IceyScreen current() {
        if (MenuPrefs.isCards()) return new CardMenuScreen();
        return MenuPrefs.isPanels() ? new PanelMenuScreen() : new IceyModScreen();
    }

    @Override
    protected void searched() { scrollTo = 0; }

    @Override
    protected void draw(Gfx g, int accent, float t, float delta) {
        float in = outCubic(span(t, 0f, 0.22f));
        int[] on = new int[GROUPS.length], all = new int[GROUPS.length];
        for (HudModule m : HudManager.getModules()) {
            int i = PanelMenuScreen.groupOf(m).ordinal();
            all[i]++;
            if (m.isEnabled()) on[i]++;
        }
        sidebar(g, accent, in, on, all);
        header(g, accent, in, on, all, delta);
        grid(g, accent, t, on, all);
    }

    private void go(Screen next) {
        HudManager.save();
        MC.setScreen(minecraft, next);
    }

    // ── Sidebar ──────────────────────────────────────────────────────────

    private void sidebar(Gfx g, int accent, float in, int[] on, int[] all) {
        float off = (1f - in) * -14f, x = 14 + off;
        boolean tight = VH < 455;
        float step = tight ? 22 : 27;
        g.fill(0, 0, SIDE_W, VH, a(0x59060B18, in));

        logo(g, x, 14, in);
        float y = tight ? 50 : 58;
        int sumOn = 0, sumAll = 0;
        for (int i = 0; i < on.length; i++) { sumOn += on[i]; sumAll += all[i]; }
        for (int i = -1; i < GROUPS.length; i++) {
            String label = i < 0 ? "All mods" : GROUPS[i].title;
            if (row(g, i < 0 ? Icons.CARDS : GROUP_ICONS[i], label, (i < 0 ? sumOn : on[i]) + "/" + (i < 0 ? sumAll : all[i]), y, step - 2, filter == i, accent, in, off)) { filter = i; scrollTo = 0; scroll = 0; }
            y += step;
        }
        y += tight ? 3 : 7;
        g.fill(14, Math.round(y), SIDE_W - 14, Math.round(y) + 1, a(0x1FFFFFFF, in));
        y += tight ? 5 : 9;
        if (row(g, Icons.HUD, "Edit HUD", null, y, step - 2, false, accent, in, off)) { go(new HudEditScreen(this)); return; }
        y += step;
        if (row(g, Icons.COSMETICS, "Cosmetics", null, y, step - 2, false, accent, in, off)) { go(new CosmeticsScreen(this)); return; }
        y += step;
        if (row(g, Icons.PACKS, "Installed mods", null, y, step - 2, false, accent, in, off)) { go(new ModListScreen(this)); return; }
        y += step;

        // From the bottom up: the player, the look of the menu, its colour.
        float by = VH - 14;
        if (by - 34 - 76 > y) {
            by -= 26;
            try {
                com.iceymod.menu.MenuTextures.Tex skin = com.iceymod.menu.MenuTextures.skin(minecraft.getUser().getProfileId().toString());
                Doll.face(g, skin.id, skin.height, x + 2, by, 24, a(0xFFFFFFFF, in));
            } catch (Throwable ignored) {}
            text(g, "§l" + fit(minecraft.getUser().getName(), SIDE_W - 66, 1f), x + 34, by + 3, 1f, a(0xFFFFFFFF, in));
            text(g, IceyMod.BUILD, x + 34, by + 14, 1f, a(MUTED, in));
            by -= 14;
        }
        by -= 26;
        if (by - 24 < y) return;
        float w = (SIDE_W - 28) / 3f;
        rect(g, x, by, SIDE_W - 28, 26, 8, a(0x14FFFFFF, in));
        char[] ic = { Icons.CARDS, Icons.PANELS, Icons.CLASSIC };
        String[] tips = { "Cards look", "Panels look", "Classic look" };
        for (int i = 0; i < 3; i++) {
            float bx = x + i * w;
            boolean hov = over(bx, by, w, 26);
            float hv = ease("look" + i, hov && i > 0, 16f);
            if (i == 0) rect(g, bx + 2, by + 2, w - 4, 22, 6, a(0x33FFFFFF, in));
            icon(g, ic[i], bx + w / 2f, by + 13, 13, a(i == 0 ? 0xFFFFFFFF : mix(MUTED, 0xFFFFFFFF, hv), in));
            if (hov) tooltip = tips[i];
            if (hov && clicked && i > 0) {
                click(); swallowClick();
                MenuPrefs.setStyle(i == 1 ? MenuPrefs.STYLE_PANELS : MenuPrefs.STYLE_GRID);
                go(i == 1 ? new PanelMenuScreen() : new IceyModScreen());
                return;
            }
        }
        by -= 25;
        if (by - 4 > y) colourDots(g, x + (SIDE_W - 28 - colourDotsW()) / 2f, by, accent, in);
    }

    /** One row of the sidebar, filled when it is the one chosen. True when it was clicked. */
    private boolean row(Gfx g, char icon, String label, String count, float y, float h, boolean here, int accent, float in, float off) {
        float x = 10 + off, w = SIDE_W - 20;
        boolean hover = over(x, y, w, h);
        float hv = ease("row" + label, hover, 16f), sv = ease("rowon" + label, here, 18f);
        rect(g, x, y, w, h, 8, a(mix(a(0xFFFFFFFF, 0.09f * hv), 0xFF000000 | accent, sv), in));
        int ink = mix(mix(TEXT, 0xFFFFFFFF, hv), onInk(accent), sv);
        icon(g, icon, x + 17, y + h / 2f, 13, a(ink, in));
        text(g, (here ? "§l" : "") + label, x + 32, y + h / 2f - 4, 1f, a(ink, in));
        if (count != null) textR(g, count, x + w - 10, y + h / 2f - 4, 1f, a(mix(MUTED, onInk(accent), sv), in * (1f - 0.25f * sv)));
        if (!hover || !clicked) return false;
        click(); swallowClick();
        return true;
    }

    // ── Title and search ─────────────────────────────────────────────────

    private void header(Gfx g, int accent, float in, int[] on, int[] all, float delta) {
        float x0 = SIDE_W + PAD;
        String title = filter < 0 ? "All mods" : GROUPS[filter].title;
        text(g, "§l" + title, x0, 19 - (1f - in) * 6f, 2f, a(0xFFFFFFFF, in));
        float cx = VW - PAD - 28;
        if (closeButton(g, cx, 14, 28, in)) { onClose(); return; }
        float sw = Math.min(230, cx - 8 - x0 - textW("§l" + title, 2f) - 20);
        if (sw >= 90) searchField(g, cx - 8 - sw, 14, sw, 28, accent, in, delta);
    }

    // ── Cards ────────────────────────────────────────────────────────────

    private void grid(Gfx g, int accent, float t, int[] on, int[] all) {
        float x0 = SIDE_W + PAD, areaW = VW - x0 - PAD, viewH = VH - GRID_Y;
        if (areaW < 120 || viewH < 40) return;
        int cols = Math.max(1, (int) ((areaW + GAP) / (206 + GAP)));
        float cardW = (areaW - (cols - 1) * GAP) / cols;
        if (wrappedFor != Math.round(cardW * 8) + px) { wrapped.clear(); wrappedFor = Math.round(cardW * 8) + px; }

        String q = searchQuery == null ? "" : searchQuery.toLowerCase().trim();
        List<List<HudModule>> lists = new ArrayList<>();
        for (int i = 0; i < GROUPS.length; i++) lists.add(new ArrayList<>());
        int found = 0;
        for (HudModule m : HudManager.getModules()) {
            int i = PanelMenuScreen.groupOf(m).ordinal();
            if (filter >= 0 && i != filter) continue;
            if (!q.isEmpty() && !m.getName().toLowerCase().contains(q)) continue;
            lists.get(i).add(m);
            found++;
        }
        if (found == 0) {
            icon(g, Icons.SEARCH, x0 + areaW / 2f, GRID_Y + 60, 24, MUTED);
            textC(g, "No mod is called that", x0 + areaW / 2f, GRID_Y + 84, 1f, TEXT);
            maxScroll = 0;
            return;
        }

        float contentH = 14;
        for (List<HudModule> l : lists) if (!l.isEmpty()) contentH += (filter < 0 ? 24 : 0) + ((l.size() + cols - 1) / cols) * (CARD_H + GAP) + (filter < 0 ? 8 : 0);
        maxScroll = Math.max(0, contentH - viewH);
        scrollTo = Math.max(0, Math.min(scrollTo, maxScroll));
        scroll += (scrollTo - scroll) * (1f - (float) Math.exp(-dt * 18f));
        if (Math.abs(scrollTo - scroll) < 0.3f) scroll = scrollTo;
        boolean inView = over(x0, GRID_Y, areaW, viewH);

        g.enableScissor(Math.round(x0) - 2, GRID_Y - 4, Math.round(x0 + areaW) + 2, VH);
        try {
            float y = GRID_Y - scroll;
            int line = 0;
            for (int gi = 0; gi < GROUPS.length; gi++) {
                List<HudModule> l = lists.get(gi);
                if (l.isEmpty()) continue;
                if (filter < 0) {
                    float in = outCubic(span(t, 0.03f + line * 0.03f, 0.26f + line * 0.03f));
                    if (y > GRID_Y - 24 && y < VH) {
                        icon(g, GROUP_ICONS[gi], x0 + 7, y + 8, 13, a(Glass.lighten(accent, 0.25f), in));
                        text(g, "§l" + GROUPS[gi].title, x0 + 20, y + 4, 1f, a(0xFFFFFFFF, in));
                        text(g, on[gi] + " of " + all[gi] + " on", x0 + 28 + textW("§l" + GROUPS[gi].title, 1f), y + 4, 1f, a(MUTED, in));
                    }
                    y += 24;
                }
                for (int i = 0; i < l.size(); i++) {
                    float cx = x0 + (i % cols) * (cardW + GAP), cy = y + (i / cols) * (CARD_H + GAP);
                    if (cy + CARD_H <= GRID_Y - 4 || cy >= VH) continue;
                    // The cards come up row by row when the menu opens.
                    int r = Math.min(9, line + i / cols);
                    float in = outCubic(span(t, 0.03f + r * 0.03f, 0.26f + r * 0.03f));
                    if (in > 0.01f) card(g, l.get(i), GROUPS[gi], cx, cy + (1f - in) * 10f, cardW, inView, accent, in);
                }
                int rows = (l.size() + cols - 1) / cols;
                line += rows;
                y += rows * (CARD_H + GAP) + (filter < 0 ? 8 : 0);
            }
        } finally {
            g.disableScissor();
        }
        if (maxScroll > 0) {
            float track = viewH - 14, bar = Math.max(24, track * viewH / contentH);
            rect(g, VW - 10, GRID_Y + (track - bar) * scroll / maxScroll, 4, bar, 2, 0x66FFFFFF);
        }
    }

    private void card(Gfx g, HudModule m, PanelMenuScreen.Group group, float x, float y, float w, boolean inView, int accent, float in) {
        boolean hover = inView && over(x, y, w, CARD_H);
        float hv = ease("card" + m.getId(), hover, 16f), k = ease("on" + m.getId(), m.isEnabled(), 14f);
        rect(g, x, y, w, CARD_H, 10, a(0xFFFFFFFF, (0.075f + 0.055f * hv) * in));
        if (k > 0.02f) rect(g, x, y, w, CARD_H, 10, a(0xFF000000 | accent, 0.15f * k * in));

        // The icon on its own small tile.
        float iy = y + (CARD_H - 38) / 2f;
        rect(g, x + 11, iy, 38, 38, 9, a(mix(0x1AFFFFFF, Glass.alpha(accent, 0x4D), k), in));
        if (iconsUsable()) moduleIcon(g, m.getId(), x + 30, iy + 19, 21, a(mix(0xFFC3CDDD, 0xFFFFFFFF, Math.max(k, hv)), in));
        else textC(g, "§l" + m.getName().substring(0, 1).toUpperCase(), x + 30, iy + 11, 2f, a(0xFFFFFFFF, in));

        String label = PanelMenuScreen.labelOf(m, group);
        float tx = x + 59, room = w - 59 - 48;
        String[] lines = wrapped.computeIfAbsent(m.getId(), id -> wrap(ModuleInfo.of(id), room));
        float ty = y + CARD_H / 2f - (lines.length == 0 ? 4 : lines.length == 1 ? 11 : 17);
        text(g, fit("§l" + label, room, 1f), tx, ty, 1f, a(0xFFFFFFFF, in));
        for (int i = 0; i < lines.length; i++) text(g, lines[i], tx, ty + 13 + i * 11, 1f, a(0xFFA9B5C9, in));

        knob(g, x + w - 39, y + 12, 28, 15, k, accent, in);
        boolean gear = hover && over(x + w - 36, y + CARD_H - 29, 22, 22);
        float gv = ease("gear" + m.getId(), gear, 18f);
        if (gv > 0.02f) rect(g, x + w - 36, y + CARD_H - 29, 22, 22, 6, a(0x30FFFFFF, gv * in));
        icon(g, Icons.SETTINGS, x + w - 25, y + CARD_H - 18, 13, a(mix(mix(0xFF7F8CA4, 0xFFC3CDDD, hv), 0xFFFFFFFF, gv), in));

        if (!hover) return;
        if (gear) tooltip = "Settings";
        else if (lines.length > 0 && lines[lines.length - 1].endsWith("…")) tooltip = ModuleInfo.of(m.getId());
        if (clicked) {
            click(); swallowClick();
            if (gear) go(new HudEditScreen(this, m));
            else { m.toggle(); HudManager.save(); }
        } else if (rightClicked) {
            rightClicked = false;
            click();
            go(new HudEditScreen(this, m));
        }
    }

    /** What a module does, on at most two lines. */
    private String[] wrap(String str, float room) {
        if (str == null || str.isEmpty()) return new String[0];
        if (textW(str, 1f) <= room) return new String[] { str };
        String first = "";
        String[] words = str.split(" ");
        int i = 0;
        for (; i < words.length; i++) {
            String next = first.isEmpty() ? words[i] : first + " " + words[i];
            if (textW(next, 1f) > room && !first.isEmpty()) break;
            first = next;
        }
        String rest = String.join(" ", java.util.Arrays.copyOfRange(words, i, words.length));
        return rest.isEmpty() ? new String[] { fit(first, room, 1f) } : new String[] { first, fit(rest, room, 1f) };
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
        if (mouseX / s >= SIDE_W) {
            scrollTo = Math.max(0, Math.min(maxScroll, scrollTo - (float) verticalAmount * 50f));
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontalAmount, verticalAmount);
    }
}
