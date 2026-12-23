package com.iceymod.screen;

import com.iceymod.Branding;
import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.MC;
import com.iceymod.hud.HudManager;
import com.iceymod.hud.HudModule;
import com.iceymod.hud.ModuleInfo;
import com.iceymod.hud.settings.BoolSetting;
import com.iceymod.hud.settings.ColorSetting;
import com.iceymod.hud.settings.DoubleSetting;
import com.iceymod.hud.settings.EnumSetting;
import com.iceymod.hud.settings.IntSetting;
import com.iceymod.hud.settings.Setting;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The Y menu in its "Panels" style: one glass column per group, with the
 * modules as rows (click to switch) and their settings unfolding in place
 * on a right click or a click on the arrow.
 */
public class PanelMenuScreen extends ModulesScreen {

    enum Group {
        HUD("HUD"), COMBAT("Combat"), WORLD("World"), PLAYER("Player"), PERFORMANCE("Performance");

        final String title;
        Group(String title) { this.title = title; }
    }

    /** Modules shown under World / Player; everything else follows its category. */
    private static final Set<String> WORLD_IDS = Set.of(
            "bedcoords", "biomelocator", "structurelocator", "waypoints", "chunk", "nethercoords",
            "lookat", "hostilecount", "nearesthostile", "mobkills", "blocksmined", "distwalked",
            "hitboxes", "itemglow", "biome", "weather", "worldtime", "daycounter", "entitycount",
            "blockunder", "itemphysics");
    private static final Set<String> PLAYER_IDS = Set.of(
            "zoom", "perspective", "freelook", "freecam", "fullbright", "autosprint", "autorespawn",
            "nohurtcam", "nobob", "nofovchange", "antiafk", "safewalk", "parkour", "automaceswap", "autototem", "autodrop", "autobreak");

    private static final Group[] GROUPS = Group.values();
    private static final int GAP = 8, HEAD_H = 34, PAD = 6, ROW_H = 23, ROW_GAP = 3, TOP = 58;

    // Kept between openings so the menu comes back the way it was left.
    private static final float[] scrollTo = new float[GROUPS.length];
    private static final Set<String> expanded = new HashSet<>();

    private final float[] scroll = scrollTo.clone(), maxScroll = new float[GROUPS.length], panelH = new float[GROUPS.length];
    private float panelX, panelW = 116;
    private Setting<?> dragging;
    private float dragX, dragW;

    public PanelMenuScreen() { super(Component.literal(Branding.name())); }

    static Group groupOf(HudModule m) {
        if (m.getCategory() == HudModule.Category.OPTIMIZATION) return Group.PERFORMANCE;
        if (WORLD_IDS.contains(m.getId())) return Group.WORLD;
        if (PLAYER_IDS.contains(m.getId())) return Group.PLAYER;
        return m.getCategory() == HudModule.Category.COMBAT ? Group.COMBAT : Group.HUD;
    }

    /** Row label. The Performance column drops the "FPS:" / "Net:" prefixes its header makes redundant. */
    static String labelOf(HudModule m, Group group) {
        String n = m.getName();
        if (group == Group.PERFORMANCE && (n.startsWith("FPS: ") || n.startsWith("Net: "))) return n.substring(5);
        return n;
    }

    @Override
    protected void searched() { Arrays.fill(scrollTo, 0); }

    private void go(Screen next) {
        HudManager.save();
        MC.setScreen(minecraft, next);
    }

    @Override
    protected void draw(Gfx g, int accent, float t, float delta) {
        float in = outCubic(span(t, 0f, 0.22f));
        topBar(g, accent, in, delta);
        panels(g, accent, t);
        footer(g, accent, in);
        if (!down && dragging != null) { dragging = null; HudManager.save(); }
        if (dragging != null) tooltip = null;
    }

    private void topBar(Gfx g, int accent, float in, float delta) {
        float end = logo(g, 16, 14, in);
        float cx = VW - 16 - 28;
        if (closeButton(g, cx, 14, 28, in)) { onClose(); return; }
        float dots = cx - 14 - colourDotsW();
        colourDots(g, dots, 21, accent, in);
        float room = dots - 16 - (end + 16), sw = Math.min(230, room);
        if (sw >= 80) searchField(g, Math.max(end + 16, Math.min((VW - sw) / 2f, dots - 16 - sw)), 14, sw, 28, accent, in, delta);
    }

    // ── Columns ──────────────────────────────────────────────────────────

    private void panels(Gfx g, int accent, float t) {
        int n = GROUPS.length;
        panelW = Math.min(196, (float) Math.floor((VW - 32 - (n - 1) * GAP) / (float) n));
        panelX = Math.round((VW - n * panelW - (n - 1) * GAP) / 2f);
        float room = VH - TOP - 54;

        String q = searchQuery == null ? "" : searchQuery.toLowerCase().trim();
        List<List<HudModule>> lists = new ArrayList<>();
        int[] all = new int[n], on = new int[n];
        for (int i = 0; i < n; i++) lists.add(new ArrayList<>());
        for (HudModule m : HudManager.getModules()) {
            int i = groupOf(m).ordinal();
            all[i]++;
            if (m.isEnabled()) on[i]++;
            if (q.isEmpty() || m.getName().toLowerCase().contains(q)) lists.get(i).add(m);
        }
        for (int i = 0; i < n; i++) {
            float in = outCubic(span(t, 0.02f + i * 0.035f, 0.26f + i * 0.035f));
            if (in > 0.01f) panel(g, i, lists.get(i), on[i], all[i], panelX + i * (panelW + GAP), TOP + (1f - in) * 12f, room, accent, in);
        }
    }

    private void panel(Gfx g, int i, List<HudModule> modules, int on, int all, float x, float top, float room, int accent, float in) {
        float contentH = 0;
        for (HudModule m : modules) contentH += ROW_H + ROW_GAP + (expanded.contains(m.getId()) ? settingsH(m) + ROW_GAP : 0);
        contentH = modules.isEmpty() ? ROW_H : contentH - ROW_GAP;
        float viewH = Math.min(contentH, Math.max(ROW_H, room - HEAD_H - PAD));
        float h = HEAD_H + viewH + PAD;
        panelH[i] = h;
        maxScroll[i] = Math.max(0, contentH - viewH);
        scrollTo[i] = Math.max(0, Math.min(scrollTo[i], maxScroll[i]));
        scroll[i] += (scrollTo[i] - scroll[i]) * (1f - (float) Math.exp(-dt * 18f));
        if (Math.abs(scrollTo[i] - scroll[i]) < 0.3f) scroll[i] = scrollTo[i];

        rect(g, x, top, panelW, h, 10, a(0x66070D1C, in));
        rect(g, x, top, panelW, h, 10, a(0x12FFFFFF, in));
        icon(g, CardMenuScreen.GROUP_ICONS[i], x + 18, top + HEAD_H / 2f, 14, a(Glass.lighten(accent, 0.25f), in));
        float tx = x + (iconsUsable() ? 31 : 12);
        String title = fit("§l" + GROUPS[i].title, panelW - (tx - x) - 10, 1f), count = on + "/" + all;
        text(g, title, tx, top + HEAD_H / 2f - 4, 1f, a(0xFFFFFFFF, in));
        if (tx + textW(title, 1f) + textW(count, 1f) + 18 < x + panelW) textR(g, count, x + panelW - 12, top + HEAD_H / 2f - 4, 1f, a(MUTED, in));

        float cx = x + PAD, cw = panelW - 2 * PAD, cy = top + HEAD_H;
        if (modules.isEmpty()) { textC(g, "Nothing here", x + panelW / 2f, cy + 7, 1f, a(MUTED, in)); return; }
        boolean inView = over(cx, cy, cw, viewH);
        g.enableScissor(Math.round(cx), Math.round(cy), Math.round(cx + cw), Math.round(cy + viewH));
        try {
            float y = cy - scroll[i];
            for (HudModule m : modules) {
                if (y + ROW_H > cy && y < cy + viewH) row(g, m, GROUPS[i], cx, y, cw, inView, accent, in);
                y += ROW_H + ROW_GAP;
                if (!expanded.contains(m.getId())) continue;
                float sh = settingsH(m);
                if (y + sh > cy && y < cy + viewH) settings(g, m, cx, y, cw, inView, accent, in);
                y += sh + ROW_GAP;
            }
        } finally {
            g.disableScissor();
        }
        if (maxScroll[i] > 0) {
            float bar = Math.max(18, viewH * viewH / contentH);
            rect(g, x + panelW - 4, cy + (viewH - bar) * scroll[i] / maxScroll[i], 2, bar, 1, a(0x73FFFFFF, in));
        }
    }

    private void row(Gfx g, HudModule m, Group group, float x, float y, float w, boolean inView, int accent, float in) {
        boolean hover = inView && over(x, y, w, ROW_H), open = expanded.contains(m.getId());
        float hv = ease("row" + m.getId(), hover, 16f), k = ease("on" + m.getId(), m.isEnabled(), 14f);
        rect(g, x, y, w, ROW_H, 7, a(0xFFFFFFFF, (0.05f + 0.08f * hv) * in));
        if (k > 0.02f) rect(g, x, y, w, ROW_H, 7, a(0xFF000000 | accent, 0.20f * k * in));

        float left = x + 9, right = x + w - 7 - 22, mid = y + ROW_H / 2f;
        knob(g, right, mid - 6, 22, 12, k, accent, in);
        // The arrow to the settings takes its room only while it shows.
        boolean arrow = false;
        if (hover || open) {
            right -= 17;
            arrow = hover && over(right, y, 16, ROW_H);
            icon(g, open ? Icons.CHEVRON_DOWN : Icons.CHEVRON, right + 7, mid, 12, a(arrow ? 0xFFFFFFFF : MUTED, in));
        }
        if (w > 135 && iconsUsable()) {
            icon(g, Icons.of(m.getId()), left + 6, mid, 12, a(mix(mix(MUTED, 0xFFFFFFFF, hv), Glass.lighten(accent, 0.45f), k), in));
            left += 18;
        }
        String label = labelOf(m, group), shown = fit(label, right - 4 - left, 1f);
        text(g, shown, left, mid - 4, 1f, a(mix(mix(0xFFC3CDDD, 0xFFFFFFFF, hv), 0xFFFFFFFF, k), in));

        if (!hover) return;
        String what = ModuleInfo.of(m.getId());
        tooltip = arrow ? "Settings" : what == null ? (shown.equals(m.getName()) ? null : m.getName()) : shown.equals(m.getName()) ? what : m.getName() + ": " + what;
        if (rightClicked || (clicked && arrow)) {
            if (clicked) swallowClick();
            rightClicked = false;
            click();
            if (!expanded.remove(m.getId())) expanded.add(m.getId());
        } else if (clicked) {
            click(); swallowClick();
            m.toggle();
            HudManager.save();
        }
    }

    // ── Settings, unfolded under a row ───────────────────────────────────

    private static boolean slides(Setting<?> st) { return st instanceof IntSetting || st instanceof DoubleSetting; }

    private static int settingsH(HudModule m) {
        int h = 8 + 17;   // the toggle key, which every module has
        for (Setting<?> st : m.getSettings()) h += slides(st) ? 28 : 17;
        return h;
    }

    private void settings(Gfx g, HudModule m, float x, float y, float w, boolean inView, int accent, float in) {
        rect(g, x, y, w, settingsH(m), 7, a(0x4D000000, in));
        float left = x + 10, right = x + w - 8, sy = y + 4;
        int value = Glass.lighten(accent, 0.35f);

        boolean hov = inView && over(x, sy, w, 17);
        String key = fit(com.iceymod.hud.ToggleKeys.label(m.getToggleKey()), (right - left) / 2, 1f);
        textR(g, key, right, sy + 5, 1f, a(value, in));
        name(g, "Toggle key", left, right - textW(key, 1f), sy, hov, in);
        if (hov && clicked) { click(); swallowClick(); go(new HudEditScreen(this, m)); return; }
        sy += 17;

        for (Setting<?> st : m.getSettings()) {
            float rh = slides(st) ? 28 : 17;
            hov = inView && over(x, sy, w, rh);
            boolean hit = hov && clicked;
            if (st instanceof BoolSetting bs) {
                knob(g, right - 20, sy + 3, 20, 11, ease("b" + m.getId() + st.label, bs.get(), 14f), accent, in);
                name(g, st.label, left, right - 20, sy, hov, in);
                if (hit) { click(); swallowClick(); bs.set(!bs.get()); HudManager.save(); }
            } else if (st instanceof EnumSetting es) {
                String v = fit(es.getCurrentOption(), (right - left) / 2, 1f);
                textR(g, v, right, sy + 5, 1f, a(value, in));
                name(g, st.label, left, right - textW(v, 1f), sy, hov, in);
                if (hit) { click(); swallowClick(); es.cycle(); HudManager.save(); }
            } else if (st instanceof ColorSetting cs) {
                Glass.round(g, right - 21, sy + 2, 22, 13, a(hov ? 0xFFFFFFFF : 0xFF6B778E, in));
                Glass.round(g, right - 20, sy + 3, 20, 11, a(0xFF000000 | cs.get(), in));
                name(g, st.label, left, right - 20, sy, hov, in);
                if (hit) { click(); swallowClick(); MC.setScreen(minecraft, new ColorPickerScreen(cs, this)); return; }
            } else if (slides(st)) {
                slider(g, st, left, right, sy, hov, value, accent, in);
            }
            sy += rh;
        }
    }

    private void name(Gfx g, String label, float left, float until, float sy, boolean hov, float in) {
        text(g, fit(label, until - 6 - left, 1f), left, sy + 5, 1f, a(hov ? 0xFFFFFFFF : 0xFFC3CDDD, in));
    }

    private void slider(Gfx g, Setting<?> st, float left, float right, float sy, boolean hov, int ink, int accent, float in) {
        float w = right - left;
        if (hov && clicked && my >= sy + 14) { swallowClick(); dragging = st; dragX = left; dragW = w; }
        double min, max, step;
        if (st instanceof IntSetting is) { min = is.min; max = is.max; step = is.step; }
        else { DoubleSetting ds = (DoubleSetting) st; min = ds.min; max = ds.max; step = ds.step; }
        if (dragging == st && down && dragW > 0 && max > min) {
            double v = min + clamp01((mx - dragX) / dragW) * (max - min);
            if (step > 0) v = min + Math.round((v - min) / step) * step;
            if (st instanceof IntSetting is) is.set((int) Math.round(v)); else ((DoubleSetting) st).set(v);
        }
        double now = st instanceof IntSetting is ? is.get() : ((DoubleSetting) st).get();
        String v = st instanceof IntSetting ? String.valueOf((int) now) : String.format("%.2f", now);
        textR(g, v, right, sy + 5, 1f, a(ink, in));
        name(g, st.label, left, right - textW(v, 1f), sy, hov, in);
        float k = max > min ? clamp01((float) ((now - min) / (max - min))) : 0, ty = sy + 20;
        Glass.round(g, left, ty, w, 4, a(0x33FFFFFF, in));
        if (k > 0.03f) Glass.round(g, left, ty, Math.max(4, w * k), 4, a(0xFF000000 | accent, in));
        Glass.round(g, left + k * (w - 8), ty - 2, 8, 8, a(0xFFFFFFFF, in));
    }

    // ── The other pages, and the looks ───────────────────────────────────

    private void footer(Gfx g, int accent, float in) {
        String[] labels = { "Edit HUD", "Cosmetics", "Installed mods", "Cards", "Panels", "Classic" };
        char[] ic = { Icons.HUD, Icons.COSMETICS, Icons.PACKS, Icons.CARDS, Icons.PANELS, Icons.CLASSIC };
        float[] w = new float[labels.length];
        float total = 6 + 13;
        for (int i = 0; i < labels.length; i++) { w[i] = textW((i == 4 ? "§l" : "") + labels[i], 1f) + (iconsUsable() ? 38 : 22); total += w[i]; }
        float x = (VW - total) / 2f, y = VH - 44 + (1f - in) * 10f, h = 32;
        rect(g, x, y, total, h, 10, a(0x66070D1C, in));
        rect(g, x, y, total, h, 10, a(0x12FFFFFF, in));
        x += 3;
        for (int i = 0; i < labels.length; i++) {
            if (i == 3) { g.fill(Math.round(x + 6), Math.round(y + 9), Math.round(x + 7), Math.round(y + h - 9), a(0x33FFFFFF, in)); x += 13; }
            boolean here = i == 4, hov = over(x, y + 3, w[i], h - 6);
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
                    default -> { MenuPrefs.setStyle(MenuPrefs.STYLE_GRID); go(new IceyModScreen()); }
                }
                return;
            }
            x += w[i];
        }
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
        float cx = (float) mouseX / s, cy = (float) mouseY / s;
        for (int i = 0; i < GROUPS.length; i++) {
            float x = panelX + i * (panelW + GAP);
            if (cx < x || cx >= x + panelW || cy < TOP || cy >= TOP + panelH[i]) continue;
            scrollTo[i] = Math.max(0, Math.min(maxScroll[i], scrollTo[i] - (float) verticalAmount * 40f));
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontalAmount, verticalAmount);
    }
}
