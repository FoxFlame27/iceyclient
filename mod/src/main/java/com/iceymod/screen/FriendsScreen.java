package com.iceymod.screen;

import com.iceymod.compat.Gfx;
import com.iceymod.compat.IceyScreen;
import com.iceymod.compat.Input;
import com.iceymod.menu.MenuBridge;
import com.mojang.blaze3d.platform.InputConstants;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.network.chat.Component;

/**
 * Friends and their messages, while playing: the list on the left, the
 * conversation with the chosen one on the right. Opened from the pause
 * menu, with the friends key, or with Enter right after a message came in.
 *
 * The game is not signed in to the friends service; the launcher is. Both
 * the list and the messages travel through MenuBridge's small files, so
 * Icey Client has to be open.
 */
public class FriendsScreen extends IceyScreen {
    private static final int W = 380, H = 214, LW = 124, ROWS = 8;

    private String chatUuid = "", chatName = "";
    private EditBox input;
    private String shownList = "";
    private int page;
    private boolean prevEnter = true;          // Enter held while opening does not send
    private final long openedAt = System.currentTimeMillis();
    private final List<String> pending = new ArrayList<>();
    private long pendingAt;
    private long seenNotice = MenuBridge.noticeAt;
    private String note = "";
    private long noteAt;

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

    private String listKey(List<MenuBridge.Friend> list) {
        StringBuilder sb = new StringBuilder(chatUuid).append('|').append(page).append('|').append(MenuBridge.live());
        for (MenuBridge.Friend f : list) sb.append(f.uuid).append(f.online ? '1' : '0').append(f.unread).append(',');
        return sb.toString();
    }

    @Override
    protected void init() {
        int x0 = (this.width - W) / 2, y0 = (this.height - H) / 2;
        List<MenuBridge.Friend> list = sorted();
        shownList = listKey(list);
        int pages = Math.max(1, (list.size() + ROWS - 1) / ROWS);
        page = Math.max(0, Math.min(page, pages - 1));
        int y = y0 + 26;
        for (int i = page * ROWS; i < Math.min(list.size(), page * ROWS + ROWS); i++) {
            MenuBridge.Friend f = list.get(i);
            boolean sel = f.uuid.equals(chatUuid);
            String label = (f.online ? "§a● §r" : "§8● §r") + (sel ? "§b" : "") + f.name
                    + (f.unread > 0 ? " §e(" + f.unread + ")" : "");
            addRenderableWidget(Button.builder(Component.literal(label), b -> open(f.uuid, f.name))
                    .bounds(x0 + 6, y, LW - 12, 18).build());
            y += 20;
        }
        if (pages > 1) {
            addRenderableWidget(Button.builder(Component.literal("<"), b -> { page--; rebuild(); }).bounds(x0 + 6, y0 + H - 26, 30, 20).build());
            addRenderableWidget(Button.builder(Component.literal(">"), b -> { page++; rebuild(); }).bounds(x0 + LW - 36, y0 + H - 26, 30, 20).build());
        }
        String keep = input != null ? input.getValue() : "";
        input = null;
        if (!chatUuid.isEmpty()) {
            int ix = x0 + LW + 8, iw = W - LW - 16 - 52;
            input = new EditBox(this.font, ix, y0 + H - 26, iw, 20, Component.literal(""));
            input.setMaxLength(200);
            input.setValue(keep);
            input.setFocused(true);
            addRenderableWidget(input);
            setInitialFocus(input);
            addRenderableWidget(Button.builder(Component.literal("§aSend"), b -> send()).bounds(ix + iw + 4, y0 + H - 26, 48, 20).build());
        }
    }

    private void rebuild() {
        this.clearWidgets();
        this.init();
    }

    private void open(String uuid, String name) {
        if (uuid.equals(chatUuid)) return;
        chatUuid = uuid; chatName = name;
        pending.clear();
        if (input != null) input.setValue("");
        rebuild();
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
    }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {
        Glass.backdrop(g, this.width, this.height);
        int x0 = (this.width - W) / 2, y0 = (this.height - H) / 2;
        g.fill(x0, y0, x0 + W, y0 + H, 0xE00E1424);
        g.fill(x0, y0, x0 + W, y0 + 1, 0xFF5BC8F5);
        g.fill(x0 + LW, y0 + 22, x0 + LW + 1, y0 + H - 4, 0x30FFFFFF);
    }

    private List<String> wrap(String text, int max) {
        List<String> out = new ArrayList<>();
        String rest = text;
        while (!rest.isEmpty() && out.size() < 6) {
            if (this.font.width(rest) <= max) { out.add(rest); break; }
            String cut = this.font.plainSubstrByWidth(rest, max);
            int sp = cut.lastIndexOf(' ');
            if (sp > cut.length() / 2) cut = cut.substring(0, sp);
            if (cut.isEmpty()) break;
            out.add(cut);
            rest = rest.substring(cut.length()).trim();
        }
        return out;
    }

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        long now = System.currentTimeMillis();
        MenuBridge.poll(chatUuid);
        MenuBridge.State st = MenuBridge.state();
        boolean live = MenuBridge.live();
        if (!listKey(sorted()).equals(shownList)) rebuild();
        // The key that opened this screen must not end up as the first letter.
        if (input != null && now - openedAt < 120 && !input.getValue().isEmpty()) input.setValue("");
        try {
            boolean down = Input.keyDown(InputConstants.KEY_RETURN);
            if (down && !prevEnter) send();
            prevEnter = down;
        } catch (Throwable ignored) {}
        if (MenuBridge.noticeAt != seenNotice && MenuBridge.notice != null) {
            seenNotice = MenuBridge.noticeAt;
            note = MenuBridge.notice[0] + (MenuBridge.notice[1].isEmpty() ? "" : ": " + MenuBridge.notice[1]);
            noteAt = now;
        }

        superRender(g, mouseX, mouseY, delta);

        int x0 = (this.width - W) / 2, y0 = (this.height - H) / 2;
        g.drawString(this.font, "§b§lFriends", x0 + 8, y0 + 8, 0xFFFFFFFF);
        if (!note.isEmpty() && now - noteAt < 5000) {
            String n = this.font.width(note) > W - LW - 20 ? this.font.plainSubstrByWidth(note, W - LW - 30) + "..." : note;
            g.drawString(this.font, n, x0 + W - 8 - this.font.width(n), y0 + 8, 0xFFFFD27A);
        }
        int cx = x0 + LW + 8, cw = W - LW - 16;
        if (!live) {
            g.drawString(this.font, "Icey Client has to be open", cx, y0 + 40, 0xFFB8C4D6);
            g.drawString(this.font, "to see friends and write to them.", cx, y0 + 52, 0xFFB8C4D6);
            if (st.friends.isEmpty()) return;
        }
        if (st.friends.isEmpty()) {
            if (live) {
                g.drawString(this.font, "No friends yet.", x0 + 8, y0 + 30, 0xFFB8C4D6);
                g.drawString(this.font, "Add them in the Friends tab", cx, y0 + 40, 0xFFB8C4D6);
                g.drawString(this.font, "of Icey Client.", cx, y0 + 52, 0xFFB8C4D6);
            }
            return;
        }
        if (chatUuid.isEmpty()) {
            if (live) g.drawString(this.font, "Pick a friend on the left.", cx, y0 + 40, 0xFFB8C4D6);
            return;
        }
        g.drawString(this.font, "§l" + chatName, cx, y0 + 8 + 14, 0xFFFFFFFF);

        // The conversation, newest at the bottom.
        List<String[]> lines = new ArrayList<>();          // { text, "1" when mine, "1" when not sent yet }
        if (st.chatWith.equals(chatUuid)) {
            for (MenuBridge.Message m : st.chat) {
                if (m.mine && !pending.isEmpty() && pending.get(0).equals(m.text) && m.at >= pendingAt - 30000) pending.remove(0);
                for (String l : wrap(m.text, cw - 30)) lines.add(new String[] { l, m.mine ? "1" : "", "" });
                lines.add(null);
            }
        }
        if (!pending.isEmpty() && now - pendingAt > 15000) pending.clear();
        for (String p : pending) { for (String l : wrap(p, cw - 30)) lines.add(new String[] { l, "1", "1" }); lines.add(null); }
        int y = y0 + H - 34, top = y0 + 36;
        for (int i = lines.size() - 1; i >= 0 && y - 9 >= top; i--) {
            String[] l = lines.get(i);
            if (l == null) { y -= 3; continue; }
            y -= 10;
            boolean mine = !l[1].isEmpty();
            int lx = mine ? cx + cw - this.font.width(l[0]) : cx;
            g.drawString(this.font, l[0], lx, y, !l[2].isEmpty() ? 0xFF7C8AA0 : mine ? 0xFF8FDBFA : 0xFFFFFFFF);
        }
        if (lines.isEmpty() && live) g.drawString(this.font, "Say hi. Enter sends.", cx, y0 + 52, 0xFF7C8AA0);
    }

    @Override
    public boolean isPauseScreen() { return false; }
}
