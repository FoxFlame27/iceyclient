package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.Input;
import com.iceymod.menu.MenuBridge;
import com.iceymod.menu.MenuTextures;
import com.mojang.blaze3d.platform.InputConstants;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.network.chat.Component;

/**
 * Friends and their messages, while playing: the list on the left (face,
 * name, whether they are on), the conversation with the chosen one on the
 * right. Opened from the pause menu, with the friends key, or with Enter
 * right after a message came in.
 *
 * The message line keeps the keyboard for as long as a conversation is
 * open: nothing has to be clicked before typing, not after sending and
 * not after a new message redraws the list.
 *
 * The game is not signed in to the friends service; the launcher is. Both
 * the list and the messages travel through MenuBridge's small files, so
 * Icey Client has to be open.
 */
public class FriendsScreen extends VirtualScreen {
    private String chatUuid = "", chatName = "";
    private EditBox input;
    private boolean prevEnter = true;          // Enter held while opening does not send
    private final long openedAt = System.currentTimeMillis();
    private final List<String> pending = new ArrayList<>();
    private long pendingAt;
    private long seenNotice = MenuBridge.noticeAt;
    private String note = "";
    private long noteAt;
    private float listScroll, listMax, chatScroll, chatMax;
    private float splitX;                      // where the conversation begins (for the wheel)

    public FriendsScreen() { super(Component.literal("Friends")); }

    /** Opens on the conversation with this friend. */
    public FriendsScreen(String uuid, String name) {
        this();
        chatUuid = uuid == null ? "" : uuid;
        chatName = name == null ? "" : name;
    }

    private List<MenuBridge.Friend> sorted() {
        List<MenuBridge.Friend> list = new ArrayList<>(MenuBridge.state().friends);
        list.sort((a, b) -> a.unread != b.unread ? b.unread - a.unread
                : a.online != b.online ? (a.online ? -1 : 1) : a.name.compareToIgnoreCase(b.name));
        return list;
    }

    @Override
    protected void init() {
        swallowClick();
        String keep = input != null ? input.getValue() : "";
        input = new EditBox(this.font, 0, 0, 100, 10, Component.literal(""));
        input.setBordered(false);
        input.setMaxLength(200);
        input.setTextColor(0xFFFFFFFF);
        input.setValue(keep);
        try {
            if (UiFont.usable(this.font)) input.addFormatter((text, start) -> net.minecraft.util.FormattedCharSequence.forward(text, UiFont.style(false)));
        } catch (Throwable ignored) {}
        addWidget(input);
    }

    private void open(String uuid, String name) {
        if (uuid.equals(chatUuid)) return;
        chatUuid = uuid; chatName = name;
        pending.clear();
        chatScroll = 0;
        if (input != null) input.setValue("");
    }

    private void send() {
        if (input == null || chatUuid.isEmpty()) return;
        String text = input.getValue().trim();
        if (text.isEmpty()) return;
        if (!MenuBridge.live()) { note = "Not sent: open Icey Client first"; noteAt = System.currentTimeMillis(); return; }
        MenuBridge.sendMessage(chatUuid, chatName, text);
        pending.add(text);
        pendingAt = System.currentTimeMillis();
        input.setValue("");
        chatScroll = 0;
    }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {
        if (minecraft.level == null) panorama(g, delta);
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

    /** The text in lines no wider than {@code max}, broken at spaces where it can be. */
    private List<String> wrap(String text, float max) {
        List<String> out = new ArrayList<>();
        String line = "";
        for (String word : text.split(" ")) {
            String tryLine = line.isEmpty() ? word : line + " " + word;
            if (textW(tryLine, 1f) <= max) { line = tryLine; continue; }
            if (!line.isEmpty()) { out.add(line); line = ""; }
            while (textW(word, 1f) > max && word.length() > 1) {        // one word wider than the bubble
                int n = word.length() - 1;
                while (n > 1 && textW(word.substring(0, n), 1f) > max) n--;
                out.add(word.substring(0, n));
                word = word.substring(n);
            }
            line = word;
            if (out.size() > 40) break;
        }
        if (!line.isEmpty()) out.add(line);
        return out;
    }

    private void face(Gfx g, String uuid, float x, float y, float size, float alpha) {
        rect(g, x - 1, y - 1, size + 2, size + 2, 4, 0x30FFFFFF);
        try {
            MenuTextures.Tex skin = MenuTextures.skin(uuid);
            if (skin != null) Doll.face(g, skin.id, skin.height, x, y, size, a(0xFFFFFFFF, alpha));
        } catch (Throwable ignored) {}
    }

    private static String status(MenuBridge.Friend f) {
        return f.inGame ? "In game" : f.online ? "Online" : "Offline";
    }

    private void draw(Gfx g, float delta) {
        long now = System.currentTimeMillis();
        MenuBridge.poll(chatUuid);
        MenuBridge.State st = MenuBridge.state();
        boolean live = MenuBridge.live();
        int accent = 0xFF000000 | MenuPrefs.accent();
        List<MenuBridge.Friend> list = sorted();
        if (chatUuid.isEmpty() && !list.isEmpty()) open(list.get(0).uuid, list.get(0).name);   // straight into a conversation
        MenuBridge.Friend chatFriend = null;
        int nOn = 0;
        for (MenuBridge.Friend f : list) { if (f.online) nOn++; if (f.uuid.equals(chatUuid)) chatFriend = f; }

        if (MenuBridge.noticeAt != seenNotice && MenuBridge.notice != null) {
            seenNotice = MenuBridge.noticeAt;
            note = MenuBridge.notice[0] + (MenuBridge.notice[1].isEmpty() ? "" : ": " + MenuBridge.notice[1]);
            noteAt = now;
        }

        float w = Math.min(600, VW - 40), h = Math.min(380, VH - 44), x = (VW - w) / 2f, y = (VH - h) / 2f;
        rect(g, x, y, w, h, 10, 0xF00E121C);
        ring(g, x, y, w, h, 10, 0x30FFFFFF);

        // Head
        text(g, "§lFriends", x + 18, y + 15, 1.5f, 0xFFFFFFFF);
        if (live) text(g, list.size() + (list.size() == 1 ? " friend" : " friends") + "  ·  " + nOn + " online", x + 18, y + 33, 1f, 0xFF8E9AB0);
        else text(g, "Icey Client has to be open to see friends and write to them", x + 18, y + 33, 1f, 0xFFF0A878);
        float cbx = x + w - 18 - 24;
        boolean chov = over(cbx, y + 14, 24, 24);
        float chv = ease("close", chov, 16f);
        rect(g, cbx, y + 14, 24, 24, 6, a(0xFFFFFFFF, 0.07f + 0.10f * chv));
        icon(g, Icons.CLOSE, cbx + 12, y + 26, 12, mix(0xFFD3DAE6, 0xFFFFFFFF, chv));
        if (chov && clicked) { click(); swallowClick(); onClose(); return; }
        if (!note.isEmpty() && now - noteAt < 5000) {
            String n = fit(note, w * 0.45f, 1f);
            float nw = textW(n, 1f) + 30;
            rect(g, cbx - 8 - nw, y + 14, nw, 24, 6, a(accent, 0.18f));
            icon(g, Icons.BELL, cbx - 8 - nw + 13, y + 26, 11, Glass.lighten(accent, 0.3f));
            text(g, n, cbx - 8 - nw + 23, y + 22, 1f, 0xFFE2E9F4);
        }

        float top = y + 54, bottom = y + h - 14;
        float lx = x + 14, lw = Math.min(180, w * 0.34f);
        float cx = lx + lw + 17, cw = x + w - 14 - cx;
        splitX = cx;

        // The list
        float rowH = 38;
        if (list.isEmpty()) {
            if (live) {
                text(g, "No friends yet.", lx + 6, top + 6, 1f, 0xFFB8C4D6);
                text(g, "Add them in the Friends", lx + 6, top + 22, 1f, 0xFF8E9AB0);
                text(g, "tab of Icey Client.", lx + 6, top + 33, 1f, 0xFF8E9AB0);
            }
        }
        listMax = Math.max(0, list.size() * rowH - 4 - (bottom - top));
        listScroll = Math.max(0, Math.min(listMax, listScroll));
        g.enableScissor(Math.round(lx - 2), Math.round(top), Math.round(lx + lw + 2), Math.round(bottom));
        try {
            for (int i = 0; i < list.size(); i++) {
                float ry = top + i * rowH - listScroll;
                if (ry + rowH < top || ry > bottom) continue;
                MenuBridge.Friend f = list.get(i);
                boolean sel = f.uuid.equals(chatUuid);
                boolean hov = over(lx, ry, lw, rowH - 4) && my >= top && my < bottom;
                float hv = ease("fr" + f.uuid, hov, 16f);
                rect(g, lx, ry, lw, rowH - 4, 8, sel ? a(accent, 0.20f) : a(0xFFFFFFFF, 0.04f + 0.06f * hv));
                if (sel) ring(g, lx, ry, lw, rowH - 4, 8, a(accent, 0.65f));
                face(g, f.uuid, lx + 6, ry + 5, 24, f.online ? 1f : 0.5f);
                rect(g, lx + 23, ry + 22, 9, 9, 4, 0xFF0E121C);
                rect(g, lx + 24.5f, ry + 23.5f, 6, 6, 3, f.online ? 0xFF4ADE80 : 0xFF5B6678);
                float bw = 0;
                if (f.unread > 0) {
                    String c = f.unread > 9 ? "9+" : String.valueOf(f.unread);
                    bw = Math.max(16, textW("§l" + c, 1f) + 9);
                    rect(g, lx + lw - 7 - bw, ry + 9, bw, 16, 8, accent);
                    textC(g, "§l" + c, lx + lw - 7 - bw / 2f, ry + 13, 1f, SceneMenuScreen.ink(accent));
                    bw += 6;
                }
                text(g, fit("§l" + f.name, lw - 46 - bw, 1f), lx + 38, ry + 7, 1f, a(0xFFFFFFFF, f.online ? 1f : 0.7f));
                text(g, status(f), lx + 38, ry + 19, 1f, f.inGame ? Glass.lighten(accent, 0.3f) : f.online ? 0xFF7FD9A0 : 0xFF7F8CA3);
                if (hov && clicked) { click(); swallowClick(); open(f.uuid, f.name); }
            }
        } finally { g.disableScissor(); }
        if (listMax > 0) {
            float view = bottom - top, bar = Math.max(18, view * view / (view + listMax));
            rect(g, lx + lw + 4, top + (view - bar) * (listScroll / listMax), 3, bar, 1, 0x66FFFFFF);
        }
        g.fill(Math.round(cx - 9), Math.round(top), Math.round(cx - 8), Math.round(bottom), 0x1FFFFFFF);

        // The conversation
        boolean chatOpen = !chatUuid.isEmpty();
        if (!chatOpen) {
            if (live && !list.isEmpty()) textC(g, "Pick a friend on the left", cx + cw / 2f, (top + bottom) / 2f - 4, 1f, 0xFF8E9AB0);
        } else {
            face(g, chatUuid, cx + 2, top + 1, 20, 1f);
            text(g, fit("§l" + chatName, cw - 40, 1.15f), cx + 30, top + 1, 1.15f, 0xFFFFFFFF);
            String stLine = chatFriend == null ? "" : status(chatFriend);
            text(g, stLine, cx + 30, top + 13, 1f, chatFriend != null && chatFriend.online ? 0xFF7FD9A0 : 0xFF7F8CA3);

            // Message line and Send
            float ih = 26, iy = bottom - ih, sendW = 30, iw = cw - sendW - 6;
            rect(g, cx, iy, iw, ih, 8, 0x8C0A0E1A);
            ring(g, cx, iy, iw, ih, 8, a(accent, 0.8f));
            input.setX(Math.round(cx + 10)); input.setY(Math.round(iy + 9)); input.setWidth(Math.round(iw - 18));
            String hint = live ? "Message " + chatName : "Open Icey Client to write";
            input.setHint(UiFont.usable(this.font) ? Component.literal(hint).withStyle(UiFont.style(false).withColor(0x8792A8)) : Component.literal("§7" + hint));
            g.enableScissor(Math.round(cx + 8), Math.round(iy + 2), Math.round(cx + iw - 4), Math.round(iy + ih - 2));
            try { g.drawWidget(input, Math.round(mx), Math.round(my), delta); } finally { g.disableScissor(); }
            float sx = cx + iw + 6;
            boolean has = !input.getValue().trim().isEmpty();
            boolean shov = over(sx, iy, sendW, ih);
            float shv = ease("send", shov, 16f);
            rect(g, sx, iy, sendW, ih, 8, has ? mix(accent, Glass.lighten(accent, 0.2f), shv) : a(0xFFFFFFFF, 0.08f + 0.06f * shv));
            if (iconsUsable()) icon(g, Icons.SEND, sx + sendW / 2f, iy + ih / 2f, 13, has ? SceneMenuScreen.ink(accent) : 0xFF8E9AB0);
            else textC(g, "§l>", sx + sendW / 2f, iy + 9, 1f, has ? SceneMenuScreen.ink(accent) : 0xFF8E9AB0);
            if (shov && clicked) { click(); swallowClick(); send(); }

            // Bubbles, newest at the bottom
            List<Object[]> bubbles = new ArrayList<>();          // { lines, mine, not sent yet }
            float maxBubble = cw * 0.74f;
            if (st.chatWith.equals(chatUuid)) {
                for (MenuBridge.Message m : st.chat) {
                    if (m.mine && !pending.isEmpty() && pending.get(0).equals(m.text) && m.at >= pendingAt - 30000) pending.remove(0);
                    bubbles.add(new Object[] { wrap(m.text, maxBubble - 18), m.mine, false });
                }
            }
            if (!pending.isEmpty() && now - pendingAt > 15000) pending.clear();
            for (String p : pending) bubbles.add(new Object[] { wrap(p, maxBubble - 18), true, true });
            float aTop = top + 30, aBottom = iy - 8, total = 0;
            for (Object[] b : bubbles) total += ((List<?>) b[0]).size() * 11 + 9 + 5;
            chatMax = Math.max(0, total - (aBottom - aTop));
            chatScroll = Math.max(0, Math.min(chatMax, chatScroll));
            g.fill(Math.round(cx), Math.round(aTop - 5), Math.round(cx + cw), Math.round(aTop - 4), 0x1FFFFFFF);
            if (bubbles.isEmpty() && live) textC(g, "Say hi. Enter sends.", cx + cw / 2f, (aTop + aBottom) / 2f - 4, 1f, 0xFF7C8AA0);
            g.enableScissor(Math.round(cx), Math.round(aTop), Math.round(cx + cw), Math.round(aBottom));
            try {
                float yb = aBottom + chatScroll;
                for (int i = bubbles.size() - 1; i >= 0; i--) {
                    @SuppressWarnings("unchecked") List<String> lines = (List<String>) bubbles.get(i)[0];
                    boolean mine = (Boolean) bubbles.get(i)[1], waiting = (Boolean) bubbles.get(i)[2];
                    float bh = lines.size() * 11 + 9;
                    yb -= bh;
                    if (yb < aBottom && yb + bh > aTop) {
                        float bwid = 0;
                        for (String l : lines) bwid = Math.max(bwid, textW(l, 1f));
                        bwid += 18;
                        float bx = mine ? cx + cw - bwid - (chatMax > 0 ? 7 : 0) : cx;
                        rect(g, bx, yb, bwid, bh, 8, mine ? a(accent, waiting ? 0.45f : 0.92f) : a(0xFFFFFFFF, 0.10f));
                        int ink = mine ? a(SceneMenuScreen.ink(accent), waiting ? 0.7f : 1f) : 0xFFF2F5FA;
                        for (int k = 0; k < lines.size(); k++) text(g, lines.get(k), bx + 9, yb + 5 + k * 11, 1f, ink);
                    }
                    yb -= 5;
                    if (yb < aTop - 200) break;
                }
            } finally { g.disableScissor(); }
            if (chatMax > 0) {
                float view = aBottom - aTop, bar = Math.max(18, view * view / (view + chatMax));
                rect(g, cx + cw - 3, aTop + (view - bar) * (1f - chatScroll / chatMax), 3, bar, 1, 0x66FFFFFF);
            }
        }

        // The message line keeps the keyboard while a conversation is open.
        input.setFocused(chatOpen);
        if (chatOpen) { if (getFocused() != input) setFocused(input); }
        else if (getFocused() == input) setFocused(null);
        // The key that opened this screen must not end up as the first letter.
        if (now - openedAt < 120 && !input.getValue().isEmpty()) input.setValue("");
        try {
            boolean down = Input.keyDown(InputConstants.KEY_RETURN);
            if (down && !prevEnter) send();
            prevEnter = down;
        } catch (Throwable ignored) {}
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        if (mouseX / s < splitX) listScroll = Math.max(0, Math.min(listMax, listScroll - (float) vertical * 38f));
        else chatScroll = Math.max(0, Math.min(chatMax, chatScroll + (float) vertical * 33f));
        return true;
    }
}
