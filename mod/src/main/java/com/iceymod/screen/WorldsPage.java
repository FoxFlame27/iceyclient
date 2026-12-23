package com.iceymod.screen;

import com.iceymod.compat.Gfx;
import com.iceymod.compat.MC;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.worldselection.CreateWorldScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;

/** The Worlds page of the scene menu: the saved worlds, newest first, to play or delete, and a way to make a new one. */
final class WorldsPage {
    private final SceneMenuScreen s;
    private float scroll;
    private String confirmDelete;
    private long lastClick;
    private int lastIndex = -1;

    WorldsPage(SceneMenuScreen s) { this.s = s; }

    boolean back() {
        if (confirmDelete != null) { confirmDelete = null; return true; }
        return false;
    }

    void scroll(float step) { scroll -= step; }

    /** The game's own "create world" screen (how it is opened changed between game versions). */
    private void create() {
        s.leave(() -> {
            Minecraft mc = s.mc();
            try {
                for (Method m : CreateWorldScreen.class.getMethods()) {
                    if (!Modifier.isStatic(m.getModifiers()) || m.getParameterCount() != 2 || m.getParameterTypes()[0] != Minecraft.class) continue;
                    Class<?> second = m.getParameterTypes()[1];
                    if (second == Screen.class) { m.invoke(null, mc, s); return; }
                    if (second == Runnable.class) { m.invoke(null, mc, (Runnable) () -> MC.setScreen(mc, s)); return; }
                }
            } catch (Throwable ignored) {}
            MC.setScreen(mc, new SelectWorldScreen(s));
        }, 0.14f);
    }

    private void delete(String id) {
        try (var access = s.mc().getLevelSource().createAccess(id)) {
            access.deleteLevel();
        } catch (Throwable t) {
            s.toast("Could not delete the world", String.valueOf(t.getMessage()));
        }
        confirmDelete = null;
        try { s.loadWorlds(); } catch (Throwable ignored) {}
    }

    void draw(Gfx g, float x, float y, float w, float h, float al, int accent, float delta) {
        List<SceneMenuScreen.Entry> list = s.worlds;
        s.pageHead(g, x, y, "Worlds", !s.worldsLoaded ? "Looking for your worlds…" : list.isEmpty() ? "Nothing here yet" : list.size() == 1 ? "1 world" : list.size() + " worlds", al);
        float nw = s.buttonW(Icons.PLUS, "Create new world");
        if (s.button(g, x + w - nw, y + 6, nw, 28, Icons.PLUS, "Create new world", 1, al)) { create(); return; }

        float top = y + 50, bottom = y + h, gap = 10, ch = 84;
        if (list.isEmpty()) {
            float cy = (top + bottom) / 2f - 40;
            s.textC(g, s.worldsLoaded ? "§lNo worlds yet" : "§lLoading worlds…", x + w / 2f, cy, 2f, SceneMenuScreen.a(0xFFFFFFFF, al));
            if (s.worldsLoaded) s.textC(g, "Your singleplayer worlds show up here.", x + w / 2f, cy + 24, 1f, SceneMenuScreen.a(0xFFC3CEDF, al));
            return;
        }
        int cols = w > 560 ? 2 : 1, rows = (list.size() + cols - 1) / cols;
        float cw = (w - gap * (cols - 1)) / cols;
        float max = Math.max(0, rows * (ch + gap) - gap - (bottom - top));
        scroll = Math.max(0, Math.min(max, scroll));
        g.enableScissor(Math.round(x - 2), Math.round(top), Math.round(x + w + 2), Math.round(bottom));
        try {
            for (int i = 0; i < list.size(); i++) {
                SceneMenuScreen.Entry e = list.get(i);
                float cx = x + (i % cols) * (cw + gap), cy = top + (i / cols) * (ch + gap) - scroll;
                if (cy + ch < top || cy > bottom) continue;
                boolean hov = s.my >= top && s.my < bottom && s.over(cx, cy, cw, ch) && !s.accountOpen;
                float hv = s.ease("wrow" + i, hov, 16f);
                s.card(g, cx, cy, cw, ch, hv, al);
                s.icon(g, e, cx + 12, cy + 12, 60, al);
                float tx = cx + 84, right = cx + cw - 12, tw = right - tx, low = cy + ch - 12 - 24;
                if (e.worldId.equals(confirmDelete)) {
                    s.text(g, s.fit("§l" + e.name, tw, 1.25f), tx, cy + 14, 1.25f, SceneMenuScreen.a(0xFFFFFFFF, al));
                    s.text(g, s.fit("Delete this world for good?", tw, 1f), tx, cy + 30, 1f, SceneMenuScreen.a(0xFFFFC09A, al));
                    float dw = s.buttonW(Icons.TRASH, "Delete"), kw = s.buttonW((char) 0, "Keep");
                    if (s.button(g, right - dw, low, dw, 24, Icons.TRASH, "Delete", 2, al)) { delete(e.worldId); return; }
                    if (s.button(g, right - dw - 6 - kw, low, kw, 24, (char) 0, "Keep", 0, al)) confirmDelete = null;
                    continue;
                }
                float tools = 0;
                if (hv > 0.05f) {
                    tools = 26 * hv;
                    if (s.iconButton(g, right - 20, cy + 10, 20, Icons.TRASH, "Delete", true, hv, al)) confirmDelete = e.worldId;
                }
                s.text(g, s.fit("§l" + e.name, tw - tools, 1.25f), tx, cy + 14, 1.25f, SceneMenuScreen.a(e.disabled ? 0xFFA0A9B8 : 0xFFFFFFFF, al));
                String sub = e.disabled ? "Cannot be opened by this game version" : e.sub;
                s.text(g, s.fit(sub, tw - tools, 1f), tx, cy + 30, 1f, SceneMenuScreen.a(e.disabled ? 0xFFFFC09A : 0xFFC3CEDF, al));
                if (!e.disabled) {
                    float pw = s.buttonW(Icons.PLAY, "Play");
                    if (s.button(g, right - pw, low, pw, 24, Icons.PLAY, "Play", 1, al)) { s.playWorld(e); return; }
                }
                if (hov && s.clicked && !e.disabled) {
                    long now = System.currentTimeMillis();
                    if (lastIndex == i && now - lastClick < 350) { s.click(); s.playWorld(e); return; }
                    lastIndex = i; lastClick = now;
                }
            }
        } finally { g.disableScissor(); }
        s.scrollBar(g, x + w + 5, top, bottom - top, scroll, max, al);
    }
}
