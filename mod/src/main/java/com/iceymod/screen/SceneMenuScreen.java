package com.iceymod.screen;

import com.google.gson.JsonObject;
import com.iceymod.Branding;
import com.iceymod.IceyMod;
import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.Input;
import com.iceymod.compat.MC;
import com.iceymod.menu.AccountSwitch;
import com.iceymod.menu.MenuBridge;
import com.iceymod.menu.MenuTextures;
import com.iceymod.menu.Scenes;
import com.mojang.blaze3d.platform.InputConstants;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.storage.LevelSummary;

/**
 * The scene main menu: the player stands in a place from a Minecraft
 * world lit like with shaders, servers and worlds are one click
 * away in a panel, the account can be switched at the top, and a click on
 * a friend opens a conversation.
 *
 * It replaces the title screen only when the player chose it (see
 * SceneMenu). Everything it offers already exists elsewhere: the server
 * list is the game's own, friends and accounts come from the launcher
 * through MenuBridge, the other screens are the vanilla ones.
 */
public class SceneMenuScreen extends VirtualScreen {

    static boolean introPlayed;
    static int lastTab;
    static final int M = 14;

    static final class Entry {
        String name = "", sub = "";
        /** What to call it: a server still carrying the default name goes by its address. */
        String title() { return server != null && (name.isBlank() || name.equals("Minecraft Server")) ? server.ip : name; }
        MenuTextures.Tex icon;
        ServerData server;
        String worldId;
        boolean disabled;
    }
    static final class Pending { String text; long at; }

    long openedAt;
    boolean intro;
    long swapAt, arrivedAt;
    boolean swapped, wantNext;

    // Play panel
    int tab = lastTab;
    final List<Entry> servers = new ArrayList<>();
    final List<Entry> worlds = new ArrayList<>();
    boolean worldsLoaded;
    int selServer, selWorld;

    // Friends panel: 0 = the small bar, 1 = the list, 2 = a conversation
    int left;
    String chatUuid = "", chatName = "";
    float chatScroll, listScroll;
    final List<Pending> pending = new ArrayList<>();
    // Text fields: 0 = friends panel (message, add a friend), 1 and 2 = the forms of the pages.
    final EditBox[] fields = new EditBox[3];
    final boolean[] fieldShown = new boolean[3];
    int focus = -1;
    boolean enterHit;
    EditBox input;
    boolean prevEnter = true;

    // Pages: 0 = home, 1 = servers, 2 = worlds, 3 = options
    int page;
    ServersPage serversPage;
    WorldsPage worldsPage;
    OptionsPage optionsPage;
    float pgX, pgY, pgW, pgH;
    private int shownPage;

    net.minecraft.client.Minecraft mc() { return minecraft; }

    // Account
    boolean accountOpen;
    long switchReq, switchAt;
    String switchName = "";

    // A line that slides in under the top bar for a few seconds
    String toastTitle = "", toastText = "";
    long toastAt, seenNoticeAt;

    // Leaving for another screen: fade out first
    Runnable leaveRun;
    long leaveAt;
    float leaveSeconds;


    // Where the friends panel is this frame
    float lX, lY, lW, lH;

    public SceneMenuScreen() { super(Component.literal(Branding.name())); }

    @Override
    protected void init() {
        swallowClick();
        prevEnter = true;
        setScene(Scenes.current());
        openedAt = arrivedAt = System.currentTimeMillis();
        intro = !introPlayed;
        introPlayed = true;
        leaveRun = null;
        try { loadServers(); } catch (Throwable t) { System.out.println("[IceyMod] menu: server list " + t); }
        try { loadWorlds(); } catch (Throwable t) { System.out.println("[IceyMod] menu: worlds " + t); }
        for (int i = 0; i < fields.length; i++) {
            String keep = fields[i] != null ? fields[i].getValue() : "";
            EditBox b = new EditBox(this.font, 0, 0, 100, 10, Component.literal(""));
            b.setBordered(false);
            b.setMaxLength(i == 0 ? 200 : 120);
            b.setTextColor(0xFFFFFFFF);
            b.setValue(keep);
            try {
                if (UiFont.usable(this.font)) b.addFormatter((text, start) -> net.minecraft.util.FormattedCharSequence.forward(text, UiFont.style(false)));
            } catch (Throwable ignored) {}
            addWidget(b);
            fields[i] = b;
        }
        input = fields[0];
        if (serversPage == null) { serversPage = new ServersPage(this); worldsPage = new WorldsPage(this); optionsPage = new OptionsPage(this); }
    }

    /** A text field at this place of the canvas (a vanilla one, drawn through our transform). A click in it gives it the keyboard. */
    void field(Gfx g, int slot, float x, float y, float w, String hint, float delta) {
        EditBox b = fields[slot];
        fieldShown[slot] = true;
        b.setX(Math.round(x)); b.setY(Math.round(y)); b.setWidth(Math.round(w));
        b.setHint(UiFont.usable(this.font) ? Component.literal(hint).withStyle(UiFont.style(false).withColor(0x8E9AB0)) : Component.literal("§7" + hint));
        if (clicked && over(x - 8, y - 8, w + 16, 24)) focus = slot;
        boolean on = focus == slot;
        if (on && getFocused() != b) setFocused(b);
        b.setFocused(on);
        g.enableScissor(Math.round(x - 2), Math.round(y - 4), Math.round(x + w + 2), Math.round(y + 14));
        try { g.drawWidget(b, Math.round(mx), Math.round(my), delta); } finally { g.disableScissor(); }
    }

    /** Fields that were not drawn this frame give the keyboard back. */
    void endFields() {
        for (int i = 0; i < fields.length; i++) {
            if (!fieldShown[i]) {
                fields[i].setFocused(false);
                if (getFocused() == fields[i]) setFocused(null);
                if (focus == i) focus = -1;
            }
            fieldShown[i] = false;
        }
    }

    void loadServers() {
        servers.clear();
        ServerList list = new ServerList(minecraft);
        list.load();
        for (int i = 0; i < list.size(); i++) {
            ServerData d = list.get(i);
            Entry e = new Entry();
            e.name = d.name == null || d.name.isBlank() ? d.ip : d.name;
            e.sub = d.ip;
            e.server = d;
            try { e.icon = MenuTextures.fromBytes(d.ip, d.getIconBytes()); } catch (Throwable ignored) {}
            servers.add(e);
        }
        if (selServer >= servers.size()) selServer = 0;
    }

    void loadWorlds() throws Exception {
        var source = minecraft.getLevelSource();
        source.loadLevelSummaries(source.findLevelCandidates()).thenAcceptAsync(list -> {
            try {
                List<LevelSummary> sorted = new ArrayList<>(list);
                sorted.sort((a, b) -> Long.compare(b.getLastPlayed(), a.getLastPlayed()));
                worlds.clear();
                for (LevelSummary sm : sorted) {
                    Entry e = new Entry();
                    e.name = sm.getLevelName();
                    String mode = sm.getGameMode().getName();
                    e.sub = Character.toUpperCase(mode.charAt(0)) + mode.substring(1) + " · " + ago(sm.getLastPlayed());
                    e.worldId = sm.getLevelId();
                    e.disabled = sm.isDisabled() || sm.isLocked();
                    try { e.icon = MenuTextures.fromFile(sm.getIcon()); } catch (Throwable ignored) {}
                    worlds.add(e);
                }
                if (selWorld >= worlds.size()) selWorld = 0;
                worldsLoaded = true;
            } catch (Throwable t) { worldsLoaded = true; }
        }, minecraft);
    }

    static String ago(long time) {
        if (time <= 0) return "never played";
        long sec = Math.max(0, (System.currentTimeMillis() - time) / 1000);
        if (sec < 90) return "just now";
        if (sec < 3600) return (sec / 60) + " min ago";
        if (sec < 86400 * 2) return (sec / 3600) + " h ago";
        return (sec / 86400) + " days ago";
    }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {}

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        try {
            beginFrame(mouseX, mouseY);
            g.pose().pushMatrix();
            try {
                g.pose().scale(s, s);
                draw(g, delta);
            } finally { g.pose().popMatrix(); }
        } catch (Throwable t) {
            // Never leave the player without a main menu: fall back to the normal one.
            System.out.println("[IceyMod] scene menu failed, showing the normal title screen: " + t);
            t.printStackTrace();
            SceneMenu.failed = true;
        }
    }

    @Override
    public void tick() {
        super.tick();
        if (SceneMenu.failed || scene == null || picture == null) {
            SceneMenu.failed = true;
            MC.setScreen(minecraft, new net.minecraft.client.gui.screens.TitleScreen());
        }
    }

    // ───────────────────────── frame ─────────────────────────

    void draw(Gfx g, float delta) {
        long now = System.currentTimeMillis();
        float t = (now - openedAt) / 1000f;
        int accent = MenuPrefs.accent();
        MenuBridge.poll(left == 2 ? chatUuid : "");
        MenuBridge.State st = MenuBridge.state();
        boolean live = MenuBridge.live();
        accountAnswer(now);
        if (MenuBridge.noticeAt != seenNoticeAt && MenuBridge.notice != null) {
            seenNoticeAt = MenuBridge.noticeAt;
            toast(MenuBridge.notice[0], MenuBridge.notice[1]);
        }

        // Leaving: fade to black, then go.
        float leave = 0f;
        if (leaveRun != null) {
            leave = clamp01((now - leaveAt) / 1000f / leaveSeconds);
            if (leave >= 1f) { Runnable r = leaveRun; leaveRun = null; openedAt = now; intro = false; r.run(); return; }
        }
        boolean busy = leaveRun != null;
        if (busy) clicked = false;
        boolean enterNow = Input.keyDown(InputConstants.KEY_RETURN);
        enterHit = enterNow && !prevEnter && !busy;
        prevEnter = enterNow;

        // On to the next place after a while, or when asked: its picture is read first, then it dips to black and back.
        if (page == 0 && left == 0 && swapAt == 0 && now - arrivedAt > 90000) wantNext = true;
        if (wantNext && swapAt == 0 && !busy && com.iceymod.menu.ScenePicture.prepare(Scenes.peekNext())) { wantNext = false; swapAt = now; swapped = false; }
        float dip = 0f;
        if (swapAt != 0) {
            float p = (now - swapAt) / 620f;
            if (p >= 0.5f && !swapped) {
                swapped = true; arrivedAt = now;
                setScene(Scenes.next());
                for (int i = 0; picture == null && i < Scenes.all().size(); i++) setScene(Scenes.next());
            }
            dip = 1f - Math.abs(2f * Math.min(1f, p) - 1f);
            if (p >= 1f) swapAt = 0;
        }
        if (scene == null || picture == null) { SceneMenu.failed = true; return; }
        float pageK = ease("page", page != 0, 11f);
        float zoom = 1f + (intro ? 0.10f * (1f - outCubic(t / 2.2f)) : 0f) + 0.012f * (float) Math.sin(System.nanoTime() / 1e9 * 0.071) + 0.05f * pageK + 0.08f * leave * leave;
        drawPlace(g, zoom, pageK);

        // Where the panels are this frame.
        float show = intro ? outCubic(span(t, 0.45f, 1.0f)) : outCubic(span(t, 0f, 0.28f));
        pgW = Math.min(736, VW - 2 * M - 16);
        pgX = (VW - pgW) / 2f; pgY = 56 + (1f - pageK) * 16f;
        pgH = VH - 56 - 12;
        float openK = ease("left", left != 0, 14f);
        lW = 216; lH = 36 + (Math.min(256, VH - 56 - M * 2) - 36) * openK;
        lX = VW - M - 4 - lW + (1f - show) * 36f; lY = VH - M - 4 - lH;

        // You, standing in the place (on a page the figure steps back with the rest of it).
        bigMe(g, show * (1f - pageK), busy);
        air(g, show * (1f - pageK));
        // A little darker at the top and the bottom, where the bar and the cards are.
        for (int i = 0; i < 64; i += 2) g.fill(0, i, VW, i + 2, a(0xFF050A14, 0.42f * (1f - i / 64f) * (1f - i / 64f)));
        for (int i = 0; i < 110; i += 2) g.fill(0, VH - 2 - i, VW, VH - i, a(0xFF050A14, 0.46f * (1f - i / 110f) * (1f - i / 110f)));

        if (pageK > 0.01f) g.fill(0, 0, VW, VH, a(0x94081020, pageK));
        topBar(g, show, accent, busy);
        account(g, show, accent, busy);
        if (pageK < 0.98f) { hero(g, show * (1f - pageK), accent, busy || page != 0); footer(g, show * (1f - pageK), accent); }
        if (pageK > 0.02f) {
            // A page stands on the softened place itself: no box around it.
            if (page != 0) shownPage = page;
            if (shownPage == 1) serversPage.draw(g, pgX, pgY, pgW, pgH, pageK * show, accent, delta);
            else if (shownPage == 2) worldsPage.draw(g, pgX, pgY, pgW, pgH, pageK * show, accent, delta);
            else if (shownPage == 3) optionsPage.draw(g, pgX, pgY, pgW, pgH, pageK * show, accent, delta);
        }
        if (page == 0 || left != 0) friendsPanel(g, st, live, show, accent, openK, delta);
        if (accountOpen) accountMenu(g, st, live, accent, now);
        drawToast(g, now);

        // Fades: in from black at the very first start, out to black when leaving.
        float black = Math.max(Math.max(leave, dip), intro ? 1f - span(t, 0f, 0.7f) : 1f - span(t, 0f, 0.18f));
        if (black > 0.003f) g.fill(0, 0, VW, VH, a(0xFF05070D, black));

        // A click that landed on nothing closes what is open.
        if (clicked && accountOpen) { accountOpen = false; }
        endFields();
    }

    // ───────────────────────── top bar ─────────────────────────

    float turn = -0.30f, turnSpeed;
    boolean turning;
    float lastTurnX;

    /**
     * You, on the ground of the place (your shadow is part of its picture): hold the mouse on the figure and move it to turn the figure
     * round; let go while moving and it turns on a little by itself.
     */
    void bigMe(Gfx g, float al, boolean busy) {
        float h = picture.figure(), x = picture.feetX(), y = picture.feetY();
        boolean on = al > 0.6f && !busy && !accountOpen && left == 0;
        if (turning && (!down || !on)) turning = false;
        if (!turning && on && clicked && over(x - h * 0.30f, y - h * 1.04f, h * 0.60f, h * 1.08f)) { turning = true; lastTurnX = mx; turnSpeed = 0; swallowClick(); }
        if (turning) {
            float d = (mx - lastTurnX) * 0.016f;
            lastTurnX = mx;
            turn += d;
            turnSpeed = dt > 0 ? turnSpeed * 0.6f + (d / dt) * 0.4f : 0;
        } else if (Math.abs(turnSpeed) > 0.01f) {
            turn += turnSpeed * dt;
            turnSpeed *= (float) Math.exp(-dt * 3.2f);
        }
        if (turn > Math.PI) turn -= 2 * (float) Math.PI;
        if (turn < -Math.PI) turn += 2 * (float) Math.PI;
        if (al <= 0.01f) return;
        float tt = (System.currentTimeMillis() % 1000000L) / 1000f;
        String uuid = minecraft.getUser().getProfileId().toString();
        MenuTextures.Tex skin = MenuTextures.skin(uuid);
        Doll.Pose p = new Doll.Pose();
        p.pitch = 0.10f;
        p.yaw = turn;
        // The head follows the mouse while the figure faces this way.
        float facing = Math.max(0f, (float) Math.cos(turn));
        float lookX = Math.max(-1f, Math.min(1f, (mx - x) / (VW * 0.4f))), lookY = Math.max(-1f, Math.min(1f, (my - (y - h * 0.85f)) / (VH * 0.5f)));
        p.headYaw = turning ? 0 : (0.55f * lookX - Math.max(-0.5f, Math.min(0.5f, turn))) * facing;
        p.headPitch = turning ? 0 : 0.28f * lookY * facing;
        float breathe = (float) Math.sin(tt * 1.7f);
        p.rArmZ = -(0.07f + 0.025f * breathe); p.lArmZ = 0.07f + 0.025f * breathe;
        p.rArmX = 0.06f * (float) Math.sin(tt * 1.1f); p.lArmX = -p.rArmX;
        Doll.draw(g, skin.id, skin.height, MenuBridge.slim(uuid), x, y, h, p, a(0xFF000000 | scene.light, al),
                com.iceymod.cosmetics.CosmeticState.local(), com.iceymod.cape.CapeLoader.getCapeIdentifier());
    }

    static final String[] TABS = { "Home", "Servers", "Worlds", "Cosmetics", "Mods", "Options" };
    private static final int[] TAB_NAV = { 0, 1, 2, 4, 5, 6 };

    /** Frosted glass, light and clear: a soft tint and a fine bright edge, no dark frame round it. */
    @Override
    protected void glass(Gfx g, float fx, float fy, float fw, float fh, int r, float alpha) {
        int x = Math.round(fx), y = Math.round(fy), w = Math.round(fw), h = Math.round(fh);
        if (w <= 2 || h <= 2 || alpha <= 0.01f) return;
        if (alpha > 0.12f) pane(x, y, w, h);
        Glass.fill(g, x, y, w, h, r, a(0x73101B30, alpha));
        Glass.fill(g, x, y, w, h, r, a(0x12FFFFFF, alpha));
        Glass.outline(g, x, y, w, h, r, a(0x2EFFFFFF, alpha));
    }

    /** A card on a page: a lighter patch of the softened place, brighter under the mouse. */
    void card(Gfx g, float x, float y, float w, float h, float hv, float al) {
        rect(g, x, y, w, h, 10, a(0x4D0B1526, al));
        rect(g, x, y, w, h, 10, a(0xFFFFFFFF, (0.085f + 0.075f * hv) * al));
    }

    /** The next or the one before: through the servers, then on into the worlds, and round. */
    void step(int d) {
        List<Entry> list = tab == 0 ? servers : worlds, other = tab == 0 ? worlds : servers;
        int sel = Math.max(0, Math.min(tab == 0 ? selServer : selWorld, list.size() - 1)) + d;
        if (sel < 0 || sel >= list.size()) {
            if (!other.isEmpty()) { tab = 1 - tab; lastTab = tab; sel = d > 0 ? 0 : other.size() - 1; }
            else sel = d > 0 ? 0 : Math.max(0, list.size() - 1);
        }
        if (tab == 0) selServer = sel; else selWorld = sel;
    }

    private static final net.minecraft.resources.Identifier WORDMARK = net.minecraft.resources.Identifier.fromNamespaceAndPath(IceyMod.MOD_ID, "menu/wordmark");
    private static int wordW, wordH;
    private static boolean wordTried;

    /** The logo, left in the bar: the head and the name. Returns where it ends. */
    float logo(Gfx g, float x, float y, float al) {
        if (!wordTried) {
            wordTried = true;
            try {
                var res = minecraft.getResourceManager().getResource(net.minecraft.resources.Identifier.fromNamespaceAndPath(IceyMod.MOD_ID, "textures/gui/title/menu_wordmark.png"));
                try (var in = res.get().open()) {
                    var img = com.mojang.blaze3d.platform.NativeImage.read(in);
                    wordW = img.getWidth(); wordH = img.getHeight();
                    com.iceymod.compat.Textures.registerSmooth(WORDMARK, () -> "icey wordmark", img);
                }
            } catch (Throwable th) { wordW = 0; System.out.println("[IceyMod] menu logo: " + th); }
        }
        if (Branding.isSkiflame() || wordW == 0) {
            text(g, "§l" + Branding.name().toUpperCase(), x, y + 6, 2f, a(0xFFFFFFFF, al));
            return x + textW("§l" + Branding.name().toUpperCase(), 2f);
        }
        float h = 28;
        MenuTextures.Tex skin = MenuTextures.skin(minecraft.getUser().getProfileId().toString());
        rect(g, x, y, h, h, 6, a(0x38FFFFFF, al));
        Doll.face(g, skin.id, skin.height, x + 3, y + 3, 22, a(0xFFFFFFFF, al));
        float k = 28f / wordH;
        g.pose().pushMatrix();
        try {
            g.pose().translate(x + h + 7, y);
            g.pose().scale(k, k);
            g.blit(WORDMARK, 0, 0, 0f, 0f, wordW, wordH, wordW, wordH, a(0xFFFFFFFF, al));
        } finally { g.pose().popMatrix(); }
        return x + h + 7 + wordW * k;
    }

    /** The bar at the top: the logo, and the tabs in the middle. */
    void topBar(Gfx g, float show, int accent, boolean busy) {
        float al = show, y = 14 - 18f * (1f - show);
        boolean free = !busy && !accountOpen;
        float end = logo(g, M + 4, y, al);
        if (free && clicked && over(M + 4, y, end - M - 4, 28)) { click(); nav(0); swallowClick(); }
        float w = 6;
        float[] tw = new float[TABS.length];
        for (int i = 0; i < TABS.length; i++) { tw[i] = textW("§l" + TABS[i], 1f) + 22; w += tw[i]; }
        // In the middle of the window, unless the logo or the account needs the room.
        float x = Math.max(end + 10, Math.min((VW - w) / 2f, accountX - 10 - w)), h = 28;
        glass(g, x, y, w, h, 12, al);
        float tx = x + 3;
        int here = page == 1 ? 1 : page == 2 ? 2 : page == 3 ? 5 : 0;
        // The marker glides from tab to tab.
        float goal = 0; for (int i = 0; i < here; i++) goal += tw[i];
        float glide = markW <= 0 ? 1f : 1f - (float) Math.exp(-dt * 16f);
        markX += (goal - markX) * glide; markW += (tw[here] - markW) * glide;
        rect(g, tx + markX, y + 3, markW, h - 6, 10, a(0xFF000000 | accent, al));
        for (int i = 0; i < TABS.length; i++) {
            boolean hov = free && over(tx, y, tw[i], h);
            float hv = ease("tab" + i, hov && i != here, 16f), on = ease("tabon" + i, i == here, 16f);
            if (hv > 0.02f) rect(g, tx, y + 3, tw[i], h - 6, 10, a(0x26FFFFFF, hv * al));
            textC(g, "§l" + TABS[i], tx + tw[i] / 2f, y + 10.5f, 1f, a(mix(mix(0xFFD6DFEC, 0xFFFFFFFF, hv), ink(accent), on), al));
            if (hov && clicked) { click(); nav(TAB_NAV[i]); swallowClick(); }
            tx += tw[i];
        }
    }
    private float markX, markW, accountX = 10000;

    /** Bottom left: what Play starts, with the arrows to choose another. */
    void hero(Gfx g, float show, int accent, boolean busy) {
        if (show <= 0.01f) return;
        float al = show, w = 278, h = 112, x = M + 4 - 24f * (1f - show), y = VH - M - 22 - h;
        boolean free = !busy && !accountOpen;
        if (servers.isEmpty() && !worlds.isEmpty() && tab == 0) tab = 1;
        if (worlds.isEmpty() && !servers.isEmpty() && tab == 1) tab = 0;
        List<Entry> list = tab == 0 ? servers : worlds;
        int sel = Math.max(0, Math.min(tab == 0 ? selServer : selWorld, list.size() - 1));
        Entry cur = list.isEmpty() ? null : list.get(sel);
        int total = servers.size() + worlds.size();
        glass(g, x, y, w, h, 12, al);
        float ix = x + 14, iy = y + 14, iw = w - 28;
        if (cur == null) {
            text(g, "§l" + (worldsLoaded ? "Nothing to play yet" : "Loading…"), ix, iy + 6, 1.5f, a(0xFFFFFFFF, al));
            text(g, worldsLoaded ? "Add a server or create a world" : "", ix, iy + 25, 1f, a(0xFFC3CEDF, al));
        } else {
            float sv = ease("hero" + tab + ":" + sel, true, 9f), ha = al * (0.35f + 0.65f * sv), in = (1f - sv) * 6f;
            String status = cur.sub;
            int statusCol = 0xFFC3CEDF, dot = 0;
            if (cur.server != null) {
                com.iceymod.menu.ServerPing.Result ping = com.iceymod.menu.ServerPing.get(cur.server.ip);
                if (cur.icon == null && ping.icon != null) cur.icon = MenuTextures.fromBytes(cur.server.ip, ping.icon);
                if (ping.state == 1) { status = ServersPage.count(ping.online) + " online  ·  " + ping.ms + " ms"; dot = 0xFF4ADE80; }
                else if (ping.state == 2) { status = "No answer"; statusCol = 0xFFF0B08A; dot = 0xFFF0705A; }
                else status = "Checking…";
            }
            icon(g, cur, ix + in, iy, 40, ha);
            float tx = ix + 51 + in, tw = iw - 51;
            text(g, fit("§l" + cur.title(), tw, 1.5f), tx, iy + 5, 1.5f, a(cur.disabled ? 0xFFA0A9B8 : 0xFFFFFFFF, ha));
            float sx = tx;
            if (dot != 0) { rect(g, sx, iy + 27, 5, 5, 2, a(dot, ha)); sx += 9; }
            text(g, fit(status == null ? "" : status, tw - (sx - tx), 1f), sx, iy + 25, 1f, a(statusCol, ha));
        }
        // Play, and the two arrows
        float by = y + h - 14 - 32, bh = 32, bw = total > 1 ? iw - 2 * 38 : iw;
        boolean can = cur != null && !cur.disabled, hov = free && (can || cur == null) && over(ix, by, bw, bh);
        float pv = ease("playbtn", hov, 14f);
        rect(g, ix, by, bw, bh, 8, a(can || cur == null ? mix(0xFF000000 | accent, 0xFFFFFFFF, 0.18f * pv) : 0xFF4A5468, al));
        int inkC = can || cur == null ? ink(accent) : 0xFFB0BAC8;
        String label = cur == null ? "Add a server" : "Play";
        float lw = textW("§l" + label, 1.5f), lx = ix + (bw - lw) / 2f;
        if (cur != null && iconsUsable()) { icon(g, Icons.PLAY, lx - 4, by + bh / 2f, 13, a(inkC, al)); lx += 9; }
        text(g, "§l" + label, lx, by + 10, 1.5f, a(inkC, al));
        if (hov && clicked) { click(); if (cur == null) nav(1); else play(); swallowClick(); }
        if (total > 1) for (int i = 0; i < 2; i++) {
            float ax = ix + bw + 6 + i * 38;
            boolean ah = free && over(ax, by, 32, bh);
            float av = ease("step" + i, ah, 16f);
            rect(g, ax, by, 32, bh, 8, a(0xFFFFFFFF, al * (0.13f + 0.14f * av)));
            if (iconsUsable()) icon(g, i == 0 ? Icons.BACK : Icons.ARROW_RIGHT, ax + 16, by + bh / 2f, 13, a(0xFFFFFFFF, al));
            else textC(g, i == 0 ? "‹" : "›", ax + 16, by + 9, 1.5f, a(0xFFFFFFFF, al));
            if (ah && clicked) { click(); step(i == 0 ? -1 : 1); swallowClick(); }
        }
        if (clicked && over(x, y, w, h)) swallowClick();
    }

    /** The account, top right: a click opens the list of accounts to switch to. */
    void account(Gfx g, float show, int accent, boolean busy) {
        float al = show, y0 = -18f * (1f - show);
        String name = minecraft.getUser().getName();
        float aw = 8 + 14 + 6 + textW(name, 1f) + 6 + 6 + 8;
        float ax = VW - M - 4 - 34 - aw, ay = y0 + 14;
        accountX = ax;
        boolean ah = !busy && over(ax, ay, aw, 28);
        float av = ease("acct", ah || accountOpen, 14f);
        glass(g, ax, ay, aw, 28, 12, al);
        if (av > 0.02f) rect(g, ax, ay, aw, 28, 12, a(0x26FFFFFF, av * al));
        MenuTextures.Tex skin = MenuTextures.skin(minecraft.getUser().getProfileId().toString());
        Doll.face(g, skin.id, skin.height, ax + 8, ay + 7, 14, a(0xFFFFFFFF, al));
        text(g, name, ax + 28, ay + 10, 1f, a(0xFFFFFFFF, al));
        float cx = ax + aw - 13, cy = ay + 13;
        for (int i = 0; i < 3; i++) g.fill(Math.round(cx + i), Math.round(cy + i), Math.round(cx + 5 - i), Math.round(cy + i + 1), a(0xFFCBD5E6, al));
        if (ah && clicked) { click(); accountOpen = !accountOpen; swallowClick(); }
        // Quit
        float qx = VW - M - 4 - 28;
        boolean qh = !busy && !accountOpen && over(qx, ay, 28, 28);
        float qv = ease("quit", qh, 16f);
        glass(g, qx, ay, 28, 28, 12, al);
        if (qv > 0.02f) rect(g, qx, ay, 28, 28, 12, a(0xFFD9434A, qv * al));
        if (iconsUsable()) icon(g, Icons.POWER, qx + 14, ay + 14, 12, a(0xFFFFFFFF, al)); else textC(g, "×", qx + 14, ay + 10, 1f, a(0xFFFFFFFF, al));
        if (qv > 0.4f) textR(g, "Quit", qx + 25, ay + 34, 1f, a(0xFFFFFFFF, qv * al));
        if (qh && clicked) { click(); minecraft.stop(); swallowClick(); }
    }

    void nav(int i) {
        switch (i) {
            case 0 -> page = 0;
            case 1 -> { page = 1; left = 0; }
            case 2 -> { page = 2; left = 0; try { loadWorlds(); } catch (Throwable ignored) {} }
            case 3 -> { left = left == 0 ? 1 : 0; if (left != 0) page = 0; }
            case 4 -> leave(() -> MC.setScreen(minecraft, new CosmeticsScreen(this)), 0.14f);
            case 5 -> leave(() -> MC.setScreen(minecraft, new ModListScreen(this)), 0.14f);
            case 6 -> { page = 3; left = 0; }
            default -> {}
        }
    }

    /** The vanilla options screen (its constructor gained a third argument in one game version). */
    Screen options() {
        try {
            for (var c : net.minecraft.client.gui.screens.options.OptionsScreen.class.getConstructors()) {
                Class<?>[] p = c.getParameterTypes();
                if (p.length == 2) return (Screen) c.newInstance(this, minecraft.options);
                if (p.length == 3 && p[2] == boolean.class) return (Screen) c.newInstance(this, minecraft.options, false);
            }
        } catch (Throwable ignored) {}
        return this;
    }

    void leave(Runnable r, float seconds) {
        if (leaveRun != null) return;
        leaveRun = r; leaveAt = System.currentTimeMillis(); leaveSeconds = seconds;
        accountOpen = false;
    }

    // ───────────────────────── account ─────────────────────────

    void accountMenu(Gfx g, MenuBridge.State st, boolean live, int accent, long now) {
        List<MenuBridge.Account> list = live ? st.accounts : new ArrayList<>();
        String me = minecraft.getUser().getProfileId().toString().replace("-", "");
        int rows = Math.max(1, list.size());
        float w = 176, rowH = 24, h = 8 + rows * rowH + (live ? 0 : 16) + 8;
        float x = VW - M - 4 - w, y = 48;
        float k = ease("acctmenu", true, 18f);
        glass(g, x, y - 4 * (1 - k), w, h, 10, k);
        rect(g, x, y - 4 * (1 - k), w, h, 10, a(0x80101B30, k));
        float ry = y + 8 - 4 * (1 - k);
        if (list.isEmpty()) {
            MenuTextures.Tex skin = MenuTextures.skin(me);
            Doll.face(g, skin.id, skin.height, x + 10, ry + 5, 14, a(0xFFFFFFFF, k));
            text(g, minecraft.getUser().getName(), x + 30, ry + 4, 1f, a(0xFFFFFFFF, k));
            text(g, "Playing", x + 30, ry + 14, 1f, a(accent, k));
            ry += rowH;
        }
        for (MenuBridge.Account acc : list) {
            boolean current = acc.uuid.replace("-", "").equalsIgnoreCase(me);
            boolean hov = !current && over(x + 4, ry, w - 8, rowH);
            float hv = ease("acc:" + acc.uuid, hov, 16f);
            if (hv > 0.02f) rect(g, x + 4, ry, w - 8, rowH, 4, a(0x26FFFFFF, hv * k));
            MenuTextures.Tex skin = MenuTextures.skin(acc.uuid);
            Doll.face(g, skin.id, skin.height, x + 10, ry + 5, 14, a(0xFFFFFFFF, k));
            text(g, fit(acc.name, w - 44, 1f), x + 30, ry + 4, 1f, a(0xFFFFFFFF, k));
            boolean switching = switchReq != 0 && acc.name.equals(switchName);
            String sub = current ? "Playing" : switching ? "Switching…" : acc.expired ? "Sign in again in Icey Client" : "Switch to this account";
            text(g, sub, x + 30, ry + 14, 1f, a(current ? accent : acc.expired ? 0xFFE0A070 : 0xFF9FB0C8, k));
            if (hov && clicked && !acc.expired && switchReq == 0) {
                click();
                switchReq = MenuBridge.request("switch", "uuid", acc.uuid);
                switchAt = now; switchName = acc.name;
                swallowClick();
            }
            ry += rowH;
        }
        if (!live) text(g, "Open Icey Client to switch accounts", x + 10, ry + 4, 1f, a(0xFF9FB0C8, k));
        if (clicked && over(x, y, w, h)) swallowClick();
    }

    /** The launcher answered a "switch account" request (or took too long). */
    void accountAnswer(long now) {
        if (switchReq == 0) return;
        JsonObject o = MenuBridge.takeAccountAnswer();
        if (o == null) {
            if (now - switchAt > 20000) { switchReq = 0; toast("Could not switch", "Icey Client did not answer"); }
            return;
        }
        long id = 0;
        try { id = o.get("id").getAsLong(); } catch (Throwable ignored) {}
        if (id != switchReq) return;
        switchReq = 0;
        try {
            if (o.has("error")) { toast("Could not switch", "Sign in to that account again in Icey Client"); return; }
            String err = AccountSwitch.apply(o.get("name").getAsString(), o.get("uuid").getAsString(), o.get("token").getAsString());
            if (err != null) toast("Could not switch", err);
            else { toast("Now playing as " + o.get("name").getAsString(), ""); accountOpen = false; }
        } catch (Throwable t) {
            toast("Could not switch", "");
        }
    }

    // ───────────────────────── play panel ─────────────────────────

    void icon(Gfx g, Entry e, float x, float y, float size, float al) {
        if (e.icon != null) {
            // Rounded corners: the picture is drawn once for the middle and once per line of each corner band, each time clipped to that line.
            // The clip is worked out in whole pixels of the game's own GUI: given in canvas units, the game rounds its
            // corner and its size down separately, and with a canvas finer than the GUI that cut two pixels off the right and the bottom.
            float k = this.s;
            int X = Math.round(x * k), Y = Math.round(y * k), X1 = Math.round((x + size) * k), Y1 = Math.round((y + size) * k);
            int r = Math.max(1, Math.min((Y1 - Y) / 2, Math.round(size * k * 0.11f)));
            for (int band = -r; band <= r; band++) {
                int y0, y1, inset;
                if (band == 0) { y0 = Y + r; y1 = Y1 - r; inset = 0; }
                else {
                    int i = Math.abs(band) - 1;                       // 0 is the outermost line
                    float d = r - i - 0.5f;
                    inset = Math.round(r - (float) Math.sqrt(Math.max(0, r * r - d * d)));
                    y0 = band < 0 ? Y + i : Y1 - 1 - i; y1 = y0 + 1;
                }
                if (y1 <= y0) continue;
                g.pose().pushMatrix();
                try { g.pose().identity(); g.enableScissor(X + inset, y0, X1 - inset, y1); } finally { g.pose().popMatrix(); }
                g.pose().pushMatrix();
                try {
                    g.pose().translate(x, y);
                    g.pose().scale(size / e.icon.width, size / e.icon.height);
                    g.blit(e.icon.id, 0, 0, 0f, 0f, e.icon.width, e.icon.height, e.icon.width, e.icon.height, a(0xFFFFFFFF, al));
                } finally { g.pose().popMatrix(); g.disableScissor(); }
            }
        } else {
            rect(g, x, y, size, size, Math.max(2, Math.round(size * 0.11f)), a(0x40FFFFFF, al));
            String c = e.title().isEmpty() ? "?" : e.title().substring(0, 1).toUpperCase();
            textC(g, "§l" + c, x + size / 2f, y + size / 2f - 4, 1f, a(0xFFFFFFFF, al));
        }
    }

    void play() {
        List<Entry> list = tab == 0 ? servers : worlds;
        if (list.isEmpty()) return;
        Entry e = list.get(Math.min(tab == 0 ? selServer : selWorld, list.size() - 1));
        if (e.disabled) return;
        if (e.server != null) join(e.server); else playWorld(e);
    }

    void join(ServerData server) {
        leave(() -> {
            try { ConnectScreen.startConnecting(this, minecraft, ServerAddress.parseString(server.ip), server, false, null); }
            catch (Throwable t) { toast("Could not join", String.valueOf(t.getMessage())); }
        }, 0.26f);
    }

    void playWorld(Entry e) {
        if (e.worldId == null || e.disabled) return;
        leave(() -> {
            try { minecraft.createWorldOpenFlows().openWorld(e.worldId, () -> MC.setScreen(minecraft, this)); }
            catch (Throwable t) { toast("Could not open the world", String.valueOf(t.getMessage())); }
        }, 0.26f);
    }

    // ───────────────────────── friends ─────────────────────────

    void openChat(String uuid, String name) {
        left = 2;
        if (!uuid.equals(chatUuid)) { chatScroll = 0; pending.clear(); input.setValue(""); }
        chatUuid = uuid; chatName = name;
    }

    void friendsPanel(Gfx g, MenuBridge.State st, boolean live, float show, int accent, float openK, float delta) {
        float x = lX, y = lY, w = lW, h = lH, al = show;
        glass(g, x, y, w, h, 12, al);
        boolean wantInput = false;
        String hint = "";
        float inX = 0, inY = 0, inW = 0;

        int online = 0, unread = 0;
        for (MenuBridge.Friend f : st.friends) { if (f.online) online++; unread += f.unread; }
        unread += st.incoming.size();

        if (left == 0 || openK < 0.5f) {
            // The small bar: who is on, how many unread.
            float a2 = al * (1f - Math.min(1f, openK * 2f));
            boolean hov = left == 0 && over(x, y, w, h) && !accountOpen;
            float hv = ease("chip", hov, 14f);
            if (hv > 0.02f) rect(g, x, y, w, h, 12, a(0x26FFFFFF, hv * a2));
            float fx = x + 14;
            int shown = 0;
            if (live) for (MenuBridge.Friend f : st.friends) {
                if (!f.online || shown >= 3) continue;
                MenuTextures.Tex skin = MenuTextures.skin(f.uuid);
                Doll.face(g, skin.id, skin.height, fx, y + 9, 16, a(0xFFFFFFFF, a2));
                fx += 12; shown++;
            }
            if (shown > 0) fx += 10;
            text(g, "§lFriends", fx, y + 8, 1f, a(0xFFFFFFFF, a2));
            String sub = !live ? "Open Icey Client to see them" : st.error.isEmpty() ? (online == 0 ? "Nobody online" : online + " online") : "Sign in with Microsoft in Icey Client";
            text(g, fit(sub, w - (fx - x) - 34, 1f), fx, y + 19, 1f, a(online > 0 && live ? 0xFF4ADE80 : 0xFF9FB0C8, a2));
            if (unread > 0 && live) {
                String c = String.valueOf(Math.min(99, unread));
                float bw = Math.max(12, textW(c, 1f) + 8);
                rect(g, x + w - 24 - bw, y + 11, bw, 12, 5, a(accent, a2));
                textC(g, "§l" + c, x + w - 24 - bw / 2f, y + 13, 1f, a(0xFF06101C, a2));
            }
            text(g, "›", x + w - 14, y + 13, 1f, a(0xFFC3CEDF, a2));
            if (hov && clicked) { click(); left = 1; swallowClick(); }
        }
        if (left != 0 && openK > 0.35f) {
            float a2 = al * Math.min(1f, (openK - 0.35f) / 0.5f);
            g.enableScissor(Math.round(x + 1), Math.round(y + 1), Math.round(x + w - 1), Math.round(y + h - 1));
            try {
                if (left == 1) {
                    text(g, "§lFriends", x + 12, y + 11, 1.25f, a(0xFFFFFFFF, a2));
                    if (closeButton(g, x + w - 26, y + 7, "×", a2)) { left = 0; }
                    float ry = y + 34;
                    float bottom = y + h - 34;
                    if (!live) {
                        textC(g, "Open Icey Client", x + w / 2f, y + h / 2f - 16, 1.25f, a(0xFFFFFFFF, a2));
                        textC(g, "Friends show up here while", x + w / 2f, y + h / 2f + 2, 1f, a(0xFF9FB0C8, a2));
                        textC(g, "the launcher is running.", x + w / 2f, y + h / 2f + 13, 1f, a(0xFF9FB0C8, a2));
                    } else if (!st.error.isEmpty()) {
                        textC(g, "Not signed in", x + w / 2f, y + h / 2f - 16, 1.25f, a(0xFFFFFFFF, a2));
                        textC(g, "Friends need a Microsoft account", x + w / 2f, y + h / 2f + 2, 1f, a(0xFF9FB0C8, a2));
                        textC(g, "signed in to Icey Client.", x + w / 2f, y + h / 2f + 13, 1f, a(0xFF9FB0C8, a2));
                    } else {
                        // Requests first
                        for (int i = 0; i < st.incoming.size() && i < 2; i++) {
                            MenuBridge.Friend f = st.incoming.get(i);
                            rect(g, x + 8, ry, w - 16, 24, 4, a(0x22FFFFFF, a2));
                            MenuTextures.Tex skin = MenuTextures.skin(f.uuid);
                            Doll.face(g, skin.id, skin.height, x + 13, ry + 5, 14, a(0xFFFFFFFF, a2));
                            text(g, fit(f.name, w - 110, 1f), x + 32, ry + 4, 1f, a(0xFFFFFFFF, a2));
                            text(g, "wants to be friends", x + 32, ry + 14, 1f, a(0xFF9FB0C8, a2));
                            if (pill(g, x + w - 64, ry + 5, 30, 14, "Add", accent, true, a2)) MenuBridge.request("accept", "uuid", f.uuid);
                            if (pill(g, x + w - 30, ry + 5, 18, 14, "×", 0xFF3A4458, false, a2)) MenuBridge.request("decline", "uuid", f.uuid);
                            ry += 27;
                        }
                        float lh2 = bottom - ry, rowH = 26;
                        List<MenuBridge.Friend> list = new ArrayList<>(st.friends);
                        list.sort((a3, b3) -> a3.online != b3.online ? (a3.online ? -1 : 1) : a3.name.compareToIgnoreCase(b3.name));
                        float maxScroll = Math.max(0, list.size() * rowH - lh2);
                        listScroll = Math.max(0, Math.min(maxScroll, listScroll));
                        if (list.isEmpty()) {
                            textC(g, "No friends yet", x + w / 2f, ry + lh2 / 2f - 12, 1.25f, a(0xFFFFFFFF, a2));
                            textC(g, "Add one by name below.", x + w / 2f, ry + lh2 / 2f + 6, 1f, a(0xFF9FB0C8, a2));
                        }
                        g.enableScissor(Math.round(x + 1), Math.round(ry), Math.round(x + w - 1), Math.round(bottom));
                        try {
                            for (int i = 0; i < list.size(); i++) {
                                MenuBridge.Friend f = list.get(i);
                                float fy = ry + i * rowH - listScroll;
                                if (fy + rowH < ry || fy > bottom) continue;
                                boolean hov = over(x + 8, fy, w - 16, rowH) && my >= ry && my < bottom && !accountOpen;
                                float hv = ease("fr:" + f.uuid, hov, 16f);
                                if (hv > 0.02f) rect(g, x + 8, fy + 1, w - 16, rowH - 2, 4, a(0x1FFFFFFF, hv * a2));
                                MenuTextures.Tex skin = MenuTextures.skin(f.uuid);
                                Doll.face(g, skin.id, skin.height, x + 13, fy + 5, 16, a(f.online ? 0xFFFFFFFF : 0xFF8E96A6, a2));
                                text(g, fit(f.name, w - 80, 1f), x + 35, fy + 5, 1f, a(0xFFFFFFFF, a2));
                                String status = f.online ? (f.inGame ? "In game" : "Online") : f.lastSeen > 0 ? "Seen " + ago(f.lastSeen) : "Offline";
                                text(g, status, x + 35, fy + 15, 1f, a(f.online ? 0xFF4ADE80 : 0xFF8C96A8, a2));
                                if (f.unread > 0) {
                                    String c = String.valueOf(Math.min(99, f.unread));
                                    float bw = Math.max(12, textW(c, 1f) + 8);
                                    rect(g, x + w - 14 - bw, fy + 7, bw, 12, 5, a(accent, a2));
                                    textC(g, "§l" + c, x + w - 14 - bw / 2f, fy + 9, 1f, a(0xFF06101C, a2));
                                }
                                if (hov && clicked) { click(); openChat(f.uuid, f.name); swallowClick(); }
                            }
                        } finally { g.disableScissor(); }
                        // Add by name
                        rect(g, x + 8, y + h - 30, w - 16 - 40, 22, 4, a(0x52000000, a2));
                        wantInput = true; hint = "Add a friend by name";
                        inX = x + 14; inY = y + h - 23; inW = w - 16 - 40 - 12;
                        if (pill(g, x + w - 44, y + h - 30, 36, 22, "Add", accent, true, a2)) addFriend();
                    }
                } else {
                    // A conversation
                    MenuBridge.Friend friend = null;
                    for (MenuBridge.Friend f : st.friends) if (f.uuid.equals(chatUuid)) friend = f;
                    if (closeButton(g, x + 6, y + 7, "‹", a2)) { left = 1; }
                    MenuTextures.Tex skin = MenuTextures.skin(chatUuid);
                    Doll.face(g, skin.id, skin.height, x + 30, y + 8, 18, a(0xFFFFFFFF, a2));
                    text(g, "§l" + chatName, x + 54, y + 8, 1f, a(0xFFFFFFFF, a2));
                    boolean on = friend != null && friend.online;
                    text(g, friend == null ? "" : on ? (friend.inGame ? "In game" : "Online") : "Offline", x + 54, y + 19, 1f, a(on ? 0xFF4ADE80 : 0xFF8C96A8, a2));
                    g.fill(Math.round(x + 8), Math.round(y + 33), Math.round(x + w - 8), Math.round(y + 34), a(0x26FFFFFF, a2));
                    float top = y + 38, bottom = y + h - 36;
                    chatBody(g, st, x, top, w, bottom, accent, a2);
                    rect(g, x + 8, y + h - 30, w - 16 - 44, 22, 4, a(0x52000000, a2));
                    wantInput = true; hint = "Message " + chatName;
                    inX = x + 14; inY = y + h - 23; inW = w - 16 - 44 - 12;
                    if (pill(g, x + w - 48, y + h - 30, 40, 22, "Send", accent, true, a2)) sendChat();
                }
            } finally { g.disableScissor(); }
        }

        if (wantInput && openK > 0.8f && leaveRun == null) {
            if (focus < 0) focus = 0;
            field(g, 0, inX, inY, inW, hint, delta);
            if (enterHit && focus == 0) { if (left == 2) sendChat(); else addFriend(); }
        }
        if (clicked && over(x, y, w, h)) swallowClick();
    }

    boolean closeButton(Gfx g, float x, float y, String glyph, float al) {
        boolean hov = over(x, y, 20, 20) && !accountOpen;
        float hv = ease("cb" + glyph, hov, 16f);
        rect(g, x, y, 20, 20, 5, a(0xFFFFFFFF, (0.06f + 0.12f * hv) * al));
        textC(g, glyph, x + 10, y + 6, 1f, a(0xFFFFFFFF, al));
        if (hov && clicked) { click(); swallowClick(); return true; }
        return false;
    }

    static int withAlpha(int rgb, int alpha) { return (alpha << 24) | (rgb & 0xFFFFFF); }
    /** The accent colour, lightened: for small icons and labels on the dark glass. */
    static int lighter(int accent) { return mix(0xFF000000 | accent, 0xFFFFFFFF, 0.35f); }
    /** Ink that reads on the accent colour: dark on a light accent, white on a deep one. */
    static int ink(int accent) {
        float lum = (0.299f * ((accent >> 16) & 0xFF) + 0.587f * ((accent >> 8) & 0xFF) + 0.114f * (accent & 0xFF)) / 255f;
        return lum > 0.56f ? 0xFF06101C : 0xFFFFFFFF;
    }

    /** The top of a page: its name and a line under it. */
    void pageHead(Gfx g, float x, float y, String title, String sub, float al) {
        text(g, "§l" + title, x, y + 4, 2f, a(0xFFFFFFFF, al));
        text(g, sub, x, y + 26, 1f, a(0xFFC3CEDF, al));
    }

    void scrollBar(Gfx g, float x, float y, float view, float scroll, float max, float al) {
        if (max <= 0) return;
        float bar = Math.max(18, view * view / (view + max));
        rect(g, x, y + (view - bar) * (scroll / max), 3, bar, 1, a(0x80FFFFFF, al));
    }

    float buttonW(char icon, String label) { return textW("§l" + label, 1f) + 22 + (icon != 0 && iconsUsable() ? 15 : 0); }

    /** A button with an icon and a label. {@code style}: 0 = quiet, 1 = the main action (accent colour), 2 = something that deletes. */
    boolean button(Gfx g, float x, float y, float w, float h, char icon, String label, int style, float al) {
        int accent = MenuPrefs.accent();
        boolean hov = over(x, y, w, h) && !accountOpen;
        String key = label + Math.round(x / 8f) + ":" + Math.round(y / 30f);
        float hv = ease("btn" + key, hov, 16f), sv = ease("btnS" + key, style == 1, 14f);
        int fill = style == 2 ? mix(0xFFD9434A, 0xFFFFFFFF, 0.14f * hv)
                : mix(mix(0x24FFFFFF, 0x40FFFFFF, hv), mix(0xFF000000 | accent, 0xFFFFFFFF, 0.16f * hv), sv);
        rect(g, x, y, w, h, 8, a(fill, al));
        int inkC = style == 2 ? 0xFFFFFFFF : mix(0xFFFFFFFF, ink(accent), sv);
        boolean has = icon != 0 && iconsUsable();
        float cw = textW("§l" + label, 1f) + (has ? 15 : 0), cx = x + (w - cw) / 2f;
        if (has) { icon(g, icon, cx + 5.5f, y + h / 2f, 11, a(inkC, al)); cx += 15; }
        text(g, "§l" + label, cx, y + (h - 8) / 2f + 0.5f, 1f, a(inkC, al));
        if (hov && clicked) { click(); swallowClick(); return true; }
        return false;
    }

    /** A square button with only an icon; its name shows over it under the mouse. {@code strength}: how present it is (rows dim theirs until hovered). */
    boolean iconButton(Gfx g, float x, float y, float size, char icon, String tip, boolean danger, float strength, float al) {
        boolean hov = over(x, y, size, size) && !accountOpen;
        float hv = ease("ib" + tip + Math.round(x / 8f) + ":" + Math.round(y / 30f), hov, 16f);
        rect(g, x, y, size, size, 6, a(danger ? mix(0x1EFFFFFF, 0xFFD9434A, hv) : mix(0x1EFFFFFF, 0x48FFFFFF, hv), al * strength));
        if (iconsUsable()) icon(g, icon, x + size / 2f, y + size / 2f, 12, a(mix(0xFFC8D2E2, 0xFFFFFFFF, hv), al * strength));
        else textC(g, "§l" + tip.substring(0, 1), x + size / 2f, y + size / 2f - 4, 1f, a(0xFFFFFFFF, al * strength));
        if (hv > 0.35f) {
            float tw = textW(tip, 1f) + 12;
            rect(g, x + size / 2f - tw / 2f, y - 19, tw, 15, 4, a(0xF00A0E1A, hv * al));
            textC(g, tip, x + size / 2f, y - 15, 1f, a(0xFFFFFFFF, hv * al));
        }
        if (hov && clicked) { click(); swallowClick(); return true; }
        return false;
    }

    boolean pill(Gfx g, float x, float y, float w, float h, String label, int color, boolean dark, float al) {
        boolean hov = over(x, y, w, h) && !accountOpen;
        float hv = ease("pill" + label + Math.round(x) + ":" + Math.round(y / 40f), hov, 16f);
        rect(g, x, y, w, h, 4, a(mix(color, 0xFFFFFFFF, 0.16f * hv), al));
        textC(g, "§l" + label, x + w / 2f, y + (h - 8) / 2f + 0.5f, 1f, a(dark ? 0xFF06101C : 0xFFFFFFFF, al));
        if (hov && clicked) { click(); swallowClick(); return true; }
        return false;
    }

    void chatBody(Gfx g, MenuBridge.State st, float x, float top, float w, float bottom, int accent, float al) {
        // Lines of every message, oldest first; drawn from the bottom up.
        record Bubble(List<String> lines, boolean mine, boolean waiting) {}
        List<Bubble> bubbles = new ArrayList<>();
        float maxW = w - 62;
        long now = System.currentTimeMillis();
        if (st.chatWith.equals(chatUuid)) {
            for (MenuBridge.Message m : st.chat) bubbles.add(new Bubble(wrap(m.text, maxW), m.mine, false));
            // A sent line waits here until the service has it.
            pending.removeIf(p -> now - p.at > 20000 || st.chat.stream().anyMatch(m -> m.mine && m.text.equals(p.text) && m.at >= p.at - 5000));
        }
        for (Pending p : pending) bubbles.add(new Bubble(wrap(p.text, maxW), true, true));
        if (bubbles.isEmpty()) {
            textC(g, "Say hi to " + chatName, x + w / 2f, (top + bottom) / 2f - 4, 1f, a(0xFF9FB0C8, al));
            return;
        }
        float total = 0;
        for (Bubble b : bubbles) total += b.lines.size() * 10 + 8 + 4;
        float view = bottom - top;
        float maxScroll = Math.max(0, total - view);
        chatScroll = Math.max(0, Math.min(maxScroll, chatScroll));
        g.enableScissor(Math.round(x + 1), Math.round(top), Math.round(x + w - 1), Math.round(bottom));
        try {
            float y = bottom + chatScroll;
            for (int i = bubbles.size() - 1; i >= 0; i--) {
                Bubble b = bubbles.get(i);
                float bh = b.lines.size() * 10 + 8;
                y -= bh + 4;
                if (y > bottom || y + bh < top) continue;
                float bw = 0;
                for (String l : b.lines) bw = Math.max(bw, textW(l, 1f));
                bw += 14;
                float bx = b.mine ? x + w - 10 - bw : x + 10;
                rect(g, bx, y, bw, bh, 5, a(b.mine ? mix(0xFF0A1020, accent, 0.55f) : 0x38FFFFFF, al * (b.waiting ? 0.55f : 1f)));
                for (int l = 0; l < b.lines.size(); l++) text(g, b.lines.get(l), bx + 7, y + 5 + l * 10, 1f, a(0xFFFFFFFF, al * (b.waiting ? 0.7f : 1f)));
            }
        } finally { g.disableScissor(); }
    }

    List<String> wrap(String text, float maxW) {
        List<String> out = new ArrayList<>();
        StringBuilder line = new StringBuilder();
        for (String word : text.split(" ")) {
            while (textW(word, 1f) > maxW && word.length() > 1) {             // one very long word
                int cut = word.length() - 1;
                while (cut > 1 && textW(word.substring(0, cut), 1f) > maxW) cut--;
                if (line.length() > 0) { out.add(line.toString()); line.setLength(0); }
                out.add(word.substring(0, cut));
                word = word.substring(cut);
            }
            String tryLine = line.length() == 0 ? word : line + " " + word;
            if (textW(tryLine, 1f) > maxW && line.length() > 0) { out.add(line.toString()); line.setLength(0); line.append(word); }
            else { line.setLength(0); line.append(tryLine); }
            if (out.size() > 12) break;
        }
        if (line.length() > 0) out.add(line.toString());
        if (out.isEmpty()) out.add("");
        return out;
    }

    void sendChat() {
        String text = input.getValue().trim();
        if (text.isEmpty() || chatUuid.isEmpty()) return;
        if (!MenuBridge.live()) { toast("Not sent", "Open Icey Client first"); return; }
        MenuBridge.sendMessage(chatUuid, chatName, text);
        Pending p = new Pending(); p.text = text; p.at = System.currentTimeMillis();
        pending.add(p);
        input.setValue("");
        chatScroll = 0;
    }

    void addFriend() {
        String name = input.getValue().trim();
        if (!name.matches("[A-Za-z0-9_]{1,16}")) { if (!name.isEmpty()) toast("Not a Minecraft name", name); return; }
        MenuBridge.request("add", "name", name);
        input.setValue("");
        toast("Asking " + name, "They will see your request");
    }

    // ───────────────────────── bottom, toast, input ─────────────────────────

    /** Under the brand: where we are, and the two small links. */
    void footer(Gfx g, float show, int accent) {
        float x = M + 8, y = VH - M - 10 + 14f * (1f - show);
        String[] parts = { scene.name, "Another place", "Menu style" };
        for (int i = 0; i < parts.length; i++) {
            String p = parts[i];
            float w = textW(p, 1f);
            boolean link = i > 0;
            boolean hov = link && leaveRun == null && !accountOpen && over(x - 4, y - 4, w + 8, 16);
            float hv = ease("foot" + i, hov, 14f);
            text(g, p, x + 0.5f, y + 1f, 1f, a(0x8C050810, show));           // a soft dark edge: the sky behind can be bright
            text(g, p, x, y, 1f, a(link ? mix(0xFFE2E9F4, accent, hv) : 0xFFC2CCDC, show));
            if (hv > 0.02f) g.fill(Math.round(x), Math.round(y + 9), Math.round(x + w * hv), Math.round(y + 10), a(accent, show));
            if (hov && clicked) {
                click();
                if (i == 1) wantNext = true;
                else leave(() -> MC.setScreen(minecraft, new MenuChooserScreen()), 0.14f);
                swallowClick();
            }
            x += w;
            if (i < parts.length - 1) { text(g, "·", x + 5, y, 1f, a(0xFF6F7B90, show)); x += 14; }
        }
    }

    void toast(String title, String text) {
        toastTitle = title == null ? "" : title; toastText = text == null ? "" : text; toastAt = System.currentTimeMillis();
    }

    void drawToast(Gfx g, long now) {
        if (toastTitle.isEmpty()) return;
        float age = (now - toastAt) / 1000f;
        if (age > 4.2f) { toastTitle = ""; return; }
        float k = Math.min(outCubic(age / 0.3f), outCubic((4.2f - age) / 0.3f));
        String l2 = fit(toastText, 260, 1f);
        float w = Math.max(textW("§l" + toastTitle, 1f), textW(l2, 1f)) + 24, h = l2.isEmpty() ? 22 : 33;
        float x = (VW - w) / 2f, y = 50 - 10 * (1 - k);
        glass(g, x, y, w, h, 8, k);
        rect(g, x, y, w, h, 8, a(0x80101B30, k));
        g.fill(Math.round(x + 6), Math.round(y + 6), Math.round(x + 8), Math.round(y + h - 6), a(MenuPrefs.accent(), k));
        text(g, "§l" + toastTitle, x + 14, y + 7, 1f, a(0xFFFFFFFF, k));
        if (!l2.isEmpty()) text(g, l2, x + 14, y + 19, 1f, a(0xFFB8C4D6, k));
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        float vx = (float) mouseX / s, vy = (float) mouseY / s;
        float step = (float) vertical * 22f;
        if (vx >= lX && vx < lX + lW && vy >= lY && vy < lY + lH && (left != 0 || page == 0)) {
            if (left == 2) chatScroll += step; else listScroll -= step;
            return true;
        }
        if (page != 0) {
            if (page == 1) serversPage.scroll(step); else if (page == 2) worldsPage.scroll(step); else optionsPage.scroll(step);
            return true;
        }
        return super.mouseScrolled(mouseX, mouseY, horizontal, vertical);
    }

    /** Esc steps back out of what is open; the menu itself has nothing to close to. */
    @Override
    public void onClose() {
        if (accountOpen) accountOpen = false;
        else if (left == 2) left = 1;
        else if (left == 1) left = 0;
        else if (page == 1 && serversPage.back()) { }
        else if (page == 2 && worldsPage.back()) { }
        else if (page != 0) page = 0;
    }

    @Override
    public boolean shouldCloseOnEsc() { return true; }
}
