package com.iceymod.screen;

import com.iceymod.compat.Gfx;
import com.iceymod.menu.MenuTextures;
import com.iceymod.menu.ServerPing;
import java.util.List;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import net.minecraft.client.multiplayer.resolver.ServerAddress;

/**
 * The Servers page of the scene menu: the game's own server list (the
 * same servers.dat the vanilla screen edits), with live status, and
 * adding, editing, removing and connecting by address in place.
 */
final class ServersPage {
    private final SceneMenuScreen s;
    private float scroll;
    // 0 = the list, 1 = add, 2 = edit, 3 = direct connect
    private int form;
    private ServerData editing;
    private ServerData confirmDelete;
    private long lastClick;
    private int lastIndex = -1;

    ServersPage(SceneMenuScreen s) { this.s = s; }

    boolean back() {
        if (form != 0) { form = 0; return true; }
        if (confirmDelete != null) { confirmDelete = null; return true; }
        return false;
    }

    void scroll(float step) { scroll -= step; }

    /** 5847 as 5,847. */
    static String count(long n) { return String.format(java.util.Locale.ROOT, "%,d", n); }

    private void openForm(int kind, ServerData d) {
        form = kind; editing = d;
        s.fields[1].setValue(d != null ? d.name : "");
        s.fields[2].setValue(d != null ? d.ip : "");
        s.focus = kind == 3 ? 2 : 1;
    }

    private void save() {
        String name = s.fields[1].getValue().trim(), address = s.fields[2].getValue().trim();
        if (!ServerAddress.isValidAddress(address)) { s.toast("Not a server address", address); return; }
        try {
            if (form == 3) {
                ServerData d = new ServerData(name.isEmpty() ? address : name, address, ServerData.Type.OTHER);
                form = 0;
                s.join(d);
                return;
            }
            ServerList list = new ServerList(s.mc());
            list.load();
            if (form == 2 && editing != null) {
                for (int i = 0; i < list.size(); i++) {
                    ServerData d = list.get(i);
                    if (d.ip.equals(editing.ip) && d.name.equals(editing.name)) { d.name = name.isEmpty() ? address : name; d.ip = address; break; }
                }
            } else {
                list.add(new ServerData(name.isEmpty() ? address : name, address, ServerData.Type.OTHER), false);
            }
            list.save();
            s.loadServers();
            form = 0;
        } catch (Throwable t) {
            s.toast("Could not save the server", String.valueOf(t.getMessage()));
        }
    }

    private void delete(ServerData target) {
        try {
            ServerList list = new ServerList(s.mc());
            list.load();
            for (int i = 0; i < list.size(); i++) {
                ServerData d = list.get(i);
                if (d.ip.equals(target.ip) && d.name.equals(target.name)) { list.remove(d); break; }
            }
            list.save();
            s.loadServers();
        } catch (Throwable t) {
            s.toast("Could not remove the server", String.valueOf(t.getMessage()));
        }
        confirmDelete = null;
    }

    void draw(Gfx g, float x, float y, float w, float h, float al, int accent, float delta) {
        List<SceneMenuScreen.Entry> list = s.servers;
        s.pageHead(g, x, y, form == 1 ? "Add a server" : form == 2 ? "Edit server" : form == 3 ? "Direct connect" : "Servers",
                form == 3 ? "Join a server once, without saving it" : form != 0 ? "Saved to the game's own server list"
                : list.isEmpty() ? "Nothing saved yet" : list.size() == 1 ? "1 saved server" : list.size() + " saved servers", al);
        if (form != 0) { form(g, x, y + 48, w, h - 48, al, accent, delta); return; }
        float bx = x + w, aw = s.buttonW(Icons.PLUS, "Add server"), dw = s.buttonW(Icons.PLUG, "Direct connect");
        if (s.button(g, bx - aw, y + 6, aw, 28, Icons.PLUS, "Add server", 1, al)) { openForm(1, null); return; }
        if (s.button(g, bx - aw - 8 - dw, y + 6, dw, 28, Icons.PLUG, "Direct connect", 0, al)) { openForm(3, null); return; }
        if (s.iconButton(g, bx - aw - 8 - dw - 8 - 28, y + 6, 28, Icons.REFRESH, "Refresh", false, 1f, al)) { ServerPing.forget(); s.loadServers(); }

        float top = y + 50, bottom = y + h, gap = 10, ch = 84;
        if (list.isEmpty()) {
            float cy = (top + bottom) / 2f - 40;
            s.textC(g, "§lNo servers yet", x + w / 2f, cy, 2f, SceneMenuScreen.a(0xFFFFFFFF, al));
            s.textC(g, "Save the servers you play on and join them from here.", x + w / 2f, cy + 24, 1f, SceneMenuScreen.a(0xFFC3CEDF, al));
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
                float hv = s.ease("srow" + i, hov, 16f);
                s.card(g, cx, cy, cw, ch, hv, al);
                ServerPing.Result ping = ServerPing.get(e.server.ip);
                if (e.icon == null && ping.icon != null) e.icon = MenuTextures.fromBytes(e.server.ip, ping.icon);
                s.icon(g, e, cx + 12, cy + 12, 60, al);
                float tx = cx + 84, right = cx + cw - 12, tw = right - tx, low = cy + ch - 12 - 24;
                if (confirmDelete == e.server) {
                    s.text(g, s.fit("§l" + e.title(), tw, 1.25f), tx, cy + 14, 1.25f, SceneMenuScreen.a(0xFFFFFFFF, al));
                    s.text(g, s.fit("Remove it from the list?", tw, 1f), tx, cy + 30, 1f, SceneMenuScreen.a(0xFFFFC09A, al));
                    float rw = s.buttonW(Icons.TRASH, "Remove"), kw = s.buttonW((char) 0, "Keep");
                    if (s.button(g, right - rw, low, rw, 24, Icons.TRASH, "Remove", 2, al)) { delete(e.server); return; }
                    if (s.button(g, right - rw - 6 - kw, low, kw, 24, (char) 0, "Keep", 0, al)) confirmDelete = null;
                    continue;
                }
                // Edit and remove: there once the mouse is on the card.
                float tools = 0;
                if (hv > 0.05f) {
                    tools = 48 * hv;
                    if (s.iconButton(g, right - 20, cy + 10, 20, Icons.TRASH, "Remove", true, hv, al)) confirmDelete = e.server;
                    if (s.iconButton(g, right - 44, cy + 10, 20, Icons.PENCIL, "Edit", false, hv, al)) { openForm(2, e.server); return; }
                }
                String motd = ping.state == 1 && ping.motd != null ? ping.motd.replaceAll("§.", "").replaceAll("\\s+", " ").trim() : "";
                s.text(g, s.fit("§l" + e.title(), tw - tools, 1.25f), tx, cy + 14, 1.25f, SceneMenuScreen.a(0xFFFFFFFF, al));
                s.text(g, s.fit(motd.isEmpty() ? e.server.ip : motd, tw - tools, 1f), tx, cy + 30, 1f, SceneMenuScreen.a(0xFFC3CEDF, al));
                // How it is doing, and Join
                float jw = s.buttonW(Icons.PLAY, "Join");
                int dot = ping.state == 1 ? (ping.ms < 120 ? 0xFF4ADE80 : ping.ms < 250 ? 0xFFF0CE5A : 0xFFF0805A) : ping.state == 2 ? 0xFFF0705A : 0xFFA0AEC4;
                String state = ping.state == 0 ? "Checking…" : ping.state == 2 ? "No answer" : count(ping.online) + " online  ·  " + ping.ms + " ms";
                s.rect(g, tx, low + 10, 5, 5, 2, SceneMenuScreen.a(dot, al));
                s.text(g, s.fit(state, tw - jw - 18, 1f), tx + 9, low + 8.5f, 1f, SceneMenuScreen.a(0xFFE2E9F4, al));
                if (s.button(g, right - jw, low, jw, 24, Icons.PLAY, "Join", 1, al)) { s.join(e.server); return; }
                if (hov && s.clicked) {
                    long now = System.currentTimeMillis();
                    if (lastIndex == i && now - lastClick < 350) { s.click(); s.join(e.server); return; }
                    lastIndex = i; lastClick = now;
                }
            }
        } finally { g.disableScissor(); }
        s.scrollBar(g, x + w + 5, top, bottom - top, scroll, max, al);
    }

    private void form(Gfx g, float x, float y, float w, float h, float al, int accent, float delta) {
        float fw = Math.min(400, w - 40), fh = form == 3 ? 110 : 158;
        float fx = x + (w - fw) / 2f, fy = y + Math.max(0, (h - fh - 40) / 2f - 24);
        s.card(g, fx - 20, fy - 18, fw + 40, fh + 36, 0f, al);
        float cy = fy;
        if (form != 3) {
            s.text(g, "NAME", fx, cy, 1f, SceneMenuScreen.a(0xFFC3CEDF, al));
            input(g, 1, Icons.PENCIL, fx, cy + 12, fw, "Minecraft Server", accent, al, delta);
            cy += 48;
        }
        s.text(g, "ADDRESS", fx, cy, 1f, SceneMenuScreen.a(0xFFC3CEDF, al));
        input(g, 2, Icons.LINK, fx, cy + 12, fw, "play.example.net", accent, al, delta);
        cy += 52;
        String ok = form == 3 ? "Join" : "Save";
        float ow = Math.max(84, s.buttonW(form == 3 ? Icons.PLAY : Icons.CHECK, ok)), cw = s.buttonW((char) 0, "Cancel");
        if (s.button(g, fx + fw - ow, cy, ow, 26, form == 3 ? Icons.PLAY : Icons.CHECK, ok, 1, al) || (s.enterHit && (s.focus == 1 || s.focus == 2))) { save(); return; }
        if (s.button(g, fx + fw - ow - 8 - cw, cy, cw, 26, (char) 0, "Cancel", 0, al)) form = 0;
    }

    private void input(Gfx g, int slot, char icon, float x, float y, float w, String hint, int accent, float al, float delta) {
        boolean on = s.focus == slot;
        float fv = s.ease("in" + slot, on, 16f);
        s.rect(g, x, y, w, 26, 8, SceneMenuScreen.a(SceneMenuScreen.mix(0x1FFFFFFF, 0x33FFFFFF, fv), al));
        if (fv > 0.02f) s.ring(g, x, y, w, 26, 8, SceneMenuScreen.a(0xFF000000 | accent, fv * al));
        boolean icons = s.iconsUsable();
        if (icons) s.icon(g, icon, x + 14, y + 13, 12, SceneMenuScreen.a(SceneMenuScreen.mix(0xFF8E9AB0, 0xFFFFFFFF, fv), al));
        s.field(g, slot, x + (icons ? 28 : 9), y + 9, w - (icons ? 36 : 18), hint, delta);
    }
}
