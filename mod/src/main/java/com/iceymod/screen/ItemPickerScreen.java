package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.MC;
import com.iceymod.hud.HudManager;
import com.iceymod.hud.settings.ItemListSetting;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;

/**
 * Pick items out of every item in the game: a search field and a grid of
 * their icons; a click adds an item to the list or takes it out again.
 * Used by Auto Drop.
 */
public class ItemPickerScreen extends VirtualScreen {
    private static final class Entry { String id, name, lower; ItemStack stack; }
    private static List<Entry> all;

    private final ItemListSetting setting;
    private final String heading;
    private final Screen parent;
    private EditBox search;
    private boolean searchOn = true, onlyChosen;
    private float scroll, maxScroll;
    private float gx, gy, gw, gh;

    public ItemPickerScreen(ItemListSetting setting, String heading, Screen parent) {
        super(Component.literal(heading));
        this.setting = setting; this.heading = heading; this.parent = parent;
    }

    private static List<Entry> items() {
        if (all != null) return all;
        List<Entry> list = new ArrayList<>();
        for (Item item : BuiltInRegistries.ITEM) {
            try {
                ItemStack stack = new ItemStack(item);
                if (stack.isEmpty()) continue;
                Entry e = new Entry();
                e.id = String.valueOf(BuiltInRegistries.ITEM.getKey(item));
                e.name = stack.getHoverName().getString();
                e.lower = e.name.toLowerCase() + " " + e.id;
                e.stack = stack;
                list.add(e);
            } catch (Throwable ignored) {}
        }
        all = list;
        return list;
    }

    @Override
    protected void init() {
        swallowClick();
        String keep = search != null ? search.getValue() : "";
        search = new EditBox(this.font, 0, 0, 100, 10, Component.literal(""));
        search.setBordered(false);
        search.setMaxLength(40);
        search.setTextColor(0xFFFFFFFF);
        search.setValue(keep);
        try {
            if (UiFont.usable(this.font)) search.addFormatter((text, start) -> net.minecraft.util.FormattedCharSequence.forward(text, UiFont.style(false)));
        } catch (Throwable ignored) {}
        search.setResponder(v -> scroll = 0);
        addWidget(search);
    }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {
        if (minecraft.level == null) g.fill(0, 0, this.width, this.height, 0xFF0B0F1A);
        Glass.veil(g, this.width, this.height);
    }

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        beginFrame(mouseX, mouseY);
        g.pose().pushMatrix();
        try {
            g.pose().scale(s, s);
            draw(g, delta);
        } finally { g.pose().popMatrix(); }
    }

    private void draw(Gfx g, float delta) {
        int accent = 0xFF000000 | MenuPrefs.accent();
        float w = Math.min(560, VW - 40), h = VH - 50, x = (VW - w) / 2f, y = 25;
        rect(g, x, y, w, h, 10, 0xF00E121C);
        ring(g, x, y, w, h, 10, 0x30FFFFFF);
        text(g, "§l" + heading, x + 18, y + 15, 1.5f, 0xFFFFFFFF);
        text(g, setting.size() + " chosen  ·  click an item to add it or take it out", x + 18, y + 33, 1f, 0xFF8E9AB0);

        // Close
        float cx = x + w - 18 - 24;
        boolean chov = over(cx, y + 14, 24, 24);
        float chv = ease("close", chov, 16f);
        rect(g, cx, y + 14, 24, 24, 6, a(0xFFFFFFFF, 0.07f + 0.10f * chv));
        icon(g, Icons.CLOSE, cx + 12, y + 26, 12, mix(0xFFD3DAE6, 0xFFFFFFFF, chv));
        if (chov && clicked) { click(); swallowClick(); onClose(); return; }

        // Search, and the two small buttons beside it
        float sy = y + 52, sw = w - 36 - 150;
        boolean shov = over(x + 18, sy, sw, 24);
        if (clicked && shov) { searchOn = true; swallowClick(); }
        float fv = ease("search", searchOn, 16f);
        rect(g, x + 18, sy, sw, 24, 6, 0x8C0A0E1A);
        ring(g, x + 18, sy, sw, 24, 6, mix(0x33FFFFFF, accent, fv));
        icon(g, Icons.SEARCH, x + 31, sy + 12, 12, mix(0xFF8792A8, 0xFFFFFFFF, fv));
        search.setX(Math.round(x + 44)); search.setY(Math.round(sy + 8)); search.setWidth(Math.round(sw - 34));
        search.setHint(UiFont.usable(this.font) ? Component.literal("Search every item").withStyle(UiFont.style(false).withColor(0x8792A8)) : Component.literal("§7Search every item"));
        g.enableScissor(Math.round(x + 42), Math.round(sy + 2), Math.round(x + 18 + sw - 4), Math.round(sy + 22));
        try { g.drawWidget(search, Math.round(mx), Math.round(my), delta); } finally { g.disableScissor(); }
        if (chip(g, x + w - 18 - 142, sy, 68, "Chosen", onlyChosen, accent)) { onlyChosen = !onlyChosen; scroll = 0; }
        if (chip(g, x + w - 18 - 68, sy, 68, "Clear all", false, accent)) { setting.set(new java.util.LinkedHashSet<>()); HudManager.save(); }

        // The grid
        String q = search.getValue().toLowerCase().trim();
        List<Entry> shown = new ArrayList<>();
        for (Entry e : items()) {
            if (onlyChosen && !setting.has(e.id)) continue;
            if (!q.isEmpty() && !e.lower.contains(q)) continue;
            shown.add(e);
        }
        gx = x + 18; gy = sy + 34; gw = w - 36; gh = y + h - 14 - gy;
        int tile = 26, gap = 4;
        int cols = Math.max(1, (int) ((gw + gap) / (tile + gap)));
        float left = gx + (gw - (cols * (tile + gap) - gap)) / 2f;
        int rows = (shown.size() + cols - 1) / cols;
        maxScroll = Math.max(0, rows * (tile + gap) - gap - gh);
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        Entry tip = null;
        if (shown.isEmpty()) textC(g, onlyChosen ? "Nothing chosen yet" : "No item with that name", x + w / 2f, gy + gh / 2f - 4, 1f, 0xFF8E9AB0);
        g.enableScissor(Math.round(gx), Math.round(gy), Math.round(gx + gw), Math.round(gy + gh));
        try {
            int first = Math.max(0, (int) (scroll / (tile + gap))) * cols;
            for (int i = first; i < shown.size(); i++) {
                float tx = left + (i % cols) * (tile + gap), ty = gy + (i / cols) * (tile + gap) - scroll;
                if (ty > gy + gh) break;
                Entry e = shown.get(i);
                boolean on = setting.has(e.id);
                boolean hov = over(tx, ty, tile, tile) && my >= gy && my < gy + gh;
                rect(g, tx, ty, tile, tile, 5, on ? a(accent, 0.38f) : hov ? 0x2AFFFFFF : 0x12FFFFFF);
                if (on) ring(g, tx, ty, tile, tile, 5, accent);
                try { g.renderItem(e.stack, Math.round(tx + 5), Math.round(ty + 5)); } catch (Throwable ignored) {}
                if (hov) {
                    tip = e;
                    if (clicked) { click(); swallowClick(); setting.toggle(e.id); HudManager.save(); }
                }
            }
        } finally { g.disableScissor(); }
        if (maxScroll > 0) {
            float bar = Math.max(18, gh * gh / (gh + maxScroll));
            rect(g, gx + gw + 5, gy + (gh - bar) * (scroll / maxScroll), 3, bar, 1, 0x66FFFFFF);
        }
        if (tip != null) {
            g.nextStratum();
            float tw = textW(tip.name, 1f) + 14;
            float px2 = Math.max(4, Math.min(mx + 12, VW - tw - 4)), py2 = my - 22 < 4 ? my + 16 : my - 22;
            rect(g, px2, py2, tw, 17, 5, 0xF20A0E1A);
            ring(g, px2, py2, tw, 17, 5, 0x40FFFFFF);
            text(g, tip.name, px2 + 7, py2 + 5, 1f, 0xFFFFFFFF);
        }
        if (clicked) searchOn = false;
        search.setFocused(searchOn);
        if (searchOn) { if (getFocused() != search) setFocused(search); }
        else if (getFocused() == search) setFocused(null);
    }

    private boolean chip(Gfx g, float x, float y, float w, String label, boolean on, int accent) {
        boolean hov = over(x, y, w, 24);
        float hv = ease("chip" + label, hov, 16f);
        rect(g, x, y, w, 24, 6, on ? accent : a(0xFFFFFFFF, 0.08f + 0.08f * hv));
        if (!on) ring(g, x, y, w, 24, 6, 0x26FFFFFF);
        textC(g, "§l" + label, x + w / 2f, y + 8, 1f, on ? SceneMenuScreen.ink(accent) : 0xFFE2E9F4);
        if (hov && clicked) { click(); swallowClick(); return true; }
        return false;
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        scroll = Math.max(0, Math.min(maxScroll, scroll - (float) vertical * 45f));
        return true;
    }

    @Override
    public void onClose() {
        HudManager.save();
        MC.setScreen(minecraft, parent);
    }
}
