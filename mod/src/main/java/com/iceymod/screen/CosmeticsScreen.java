package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.Input;
import com.iceymod.compat.MC;
import com.iceymod.cosmetics.CosmeticModels;
import com.iceymod.cosmetics.CosmeticState;
import com.iceymod.emote.EmoteKey;
import com.iceymod.emote.Emotes;
import com.iceymod.hud.ToggleKeys;
import com.iceymod.menu.MenuBridge;
import com.iceymod.menu.MenuTextures;
import com.iceymod.menu.Scenes;
import com.mojang.blaze3d.platform.InputConstants;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/**
 * The Cosmetics page inside the game: the same gallery as the launcher's,
 * with your own figure on the right wearing what is picked. Equipping
 * writes the files the game reads, so it shows at once, and tells the
 * launcher (CosmeticState.change), which keeps the two the same.
 */
public class CosmeticsScreen extends VirtualScreen {
    private static final String[] TABS = { "All", "Capes", "Hats", "Wings", "Pets", "Emotes" };
    private static final String[] SLOTS = { null, "cape", "hat", "wings", "pet", null };
    private static final int EMOTES = 5;
    private static final int M = 22, TOP = 62, GAP = 7;

    private final Screen parent;
    private int tab;
    private String sel, selSlot;
    private float scroll, scrollShown, maxScroll;
    private float turn = -0.45f, goal = -0.45f, lastX;
    private boolean gliding, turning;
    private boolean failed;
    private String emote;               // the one playing on the figure
    private long emoteAt;
    private boolean listening, escHeld; // waiting for the key that will open the wheel
    private boolean replacing;          // the wheel is full: the next click on it picks the place
    private final long openedAt = System.currentTimeMillis();

    public CosmeticsScreen(Screen parent) {
        super(Component.literal("Cosmetics"));
        this.parent = parent;
    }

    /** Opened on its Emotes page. */
    static CosmeticsScreen emotes(Screen parent) {
        CosmeticsScreen c = new CosmeticsScreen(parent);
        c.tab = EMOTES;
        return c;
    }

    @Override
    protected void init() {
        swallowClick();
        if (minecraft.level == null) setScene(Scenes.current());
    }

    @Override
    public void onClose() { MC.setScreen(minecraft, parent); }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        scroll = Math.max(0, Math.min(maxScroll, scroll - (float) vertical * 48f));
        return true;
    }

    @Override
    protected void renderScreenBackground(Gfx g, int mouseX, int mouseY, float delta) {
        if (minecraft.level != null) Glass.veil(g, this.width, this.height);
    }

    @Override
    public void tick() {
        super.tick();
        if (escHeld && !Input.keyDown(InputConstants.KEY_ESCAPE)) escHeld = false;
        if (failed) onClose();
    }

    @Override
    protected void renderScreen(Gfx g, int mouseX, int mouseY, float delta) {
        if (failed) return;
        beginFrame(mouseX, mouseY);
        g.pose().pushMatrix();
        try {
            g.pose().scale(s, s);
            draw(g);
        } catch (Throwable t) {
            System.out.println("[IceyMod] cosmetics screen failed: " + t);
            t.printStackTrace();
            failed = true;
        } finally { g.pose().popMatrix(); }
    }

    private static Identifier cosmetic(String path) { return Identifier.fromNamespaceAndPath("iceymod", "textures/cosmetics/" + path + ".png"); }

    private Identifier capeOf(String id) {
        if (id == null) return null;
        if (!id.equals("custom")) return cosmetic("cape/" + id);
        Path own = CosmeticState.ownCape();
        MenuTextures.Tex t = own == null ? null : MenuTextures.fromFile(own);
        return t == null ? null : t.id;
    }

    private List<CosmeticModels.Item> shown() {
        List<CosmeticModels.Item> out = new ArrayList<>();
        for (CosmeticModels.Item i : CosmeticModels.items()) if (tab == 0 || i.slot.equals(SLOTS[tab])) out.add(i);
        if (tab <= 1 && CosmeticState.ownCape() != null) {
            CosmeticModels.Item own = new CosmeticModels.Item();
            own.id = "custom"; own.slot = "cape"; own.name = "Your own cape"; own.desc = "The picture you added in Icey Client.";
            out.add(own);
        }
        return out;
    }

    /** Part of a picture, drawn into a box. */
    private static void picture(Gfx g, Identifier tex, float x, float y, float w, float h, int u, int v, int uw, int vh, int tw, int th, int tint) {
        g.pose().pushMatrix();
        try {
            g.pose().translate(x, y);
            g.pose().scale(w / uw, h / vh);
            g.blit(tex, 0, 0, (float) u, (float) v, uw, vh, tw, th, tint);
        } finally { g.pose().popMatrix(); }
    }

    private void art(Gfx g, CosmeticModels.Item it, float x, float y, float w, float h, int tint) {
        if (it.slot.equals("cape")) {
            Identifier cape = capeOf(it.id);
            if (cape == null) return;
            float k = Math.min(w / 10f, h / 16f), cw = 10 * k, ch = 16 * k;
            picture(g, cape, x + (w - cw) / 2f, y + (h - ch) / 2f, cw, ch, 1, 1, 10, 16, 64, 32, tint);
        } else {
            float k = Math.min(w, h);
            picture(g, cosmetic("icon/" + it.id), x + (w - k) / 2f, y + (h - k) / 2f, k, k, 0, 0, 96, 96, 96, 96, tint);
        }
    }

    private void draw(Gfx g) {
        float al = outCubic((System.currentTimeMillis() - openedAt) / 220f);
        int accent = 0xFF000000 | MenuPrefs.accent();
        MenuBridge.poll("");
        if (minecraft.level == null) { drawPlace(g, 1f, 1f); }
        g.fill(0, 0, VW, VH, a(0x9A0A1020, al));
        CosmeticState.Wear worn = CosmeticState.local();

        // Name, kinds, and the way back
        text(g, "§lCosmetics", M, 20, 2f, a(0xFFFFFFFF, al));
        float tx = M + textW("§lCosmetics", 2f) + 20;
        for (int i = 0; i < TABS.length; i++) {
            float w = textW("§l" + TABS[i], 1f) + 18;
            boolean hov = over(tx, 18, w, 22), on = tab == i;
            float hv = ease("tab" + i, hov, 14f);
            rect(g, tx, 18, w, 22, 4, a(on ? accent : mix(0xB0141C2E, 0xE0263450, hv), al));
            textC(g, "§l" + TABS[i], tx + w / 2f, 25, 1f, a(on ? 0xFF08111F : 0xFFDCE4F0, al));
            if (hov && clicked && !on) { click(); tab = i; scroll = scrollShown = 0; replacing = listening = false; gliding = true; goal = -0.45f; swallowClick(); }
            tx += w + 5;
        }
        float dw = textW("§lDone", 1f) + 26, dx = VW - M - dw;
        boolean dh = over(dx, 18, dw, 22);
        rect(g, dx, 18, dw, 22, 4, a(mix(0xB0141C2E, 0xE0263450, ease("done", dh, 14f)), al));
        textC(g, "§lDone", dx + dw / 2f, 25, 1f, a(0xFFFFFFFF, al));
        if (dh && clicked) { click(); swallowClick(); onClose(); return; }

        float gridW = Math.round((VW - 2 * M) * 0.58f), bottom = VH - M;
        if (tab == EMOTES) {
            emoteGrid(g, M, TOP, gridW - 8, bottom - TOP, al, accent);
            emotePreview(g, M + gridW + 8, TOP, VW - 2 * M - gridW - 8, bottom - TOP, al, accent, worn);
            return;
        }
        grid(g, M, TOP, gridW - 8, bottom - TOP, al, accent, worn);
        preview(g, M + gridW + 8, TOP, VW - 2 * M - gridW - 8, bottom - TOP, al, accent, worn);
    }

    private void grid(Gfx g, float x, float y, float w, float h, float al, int accent, CosmeticState.Wear worn) {
        List<CosmeticModels.Item> list = shown();
        int cols = Math.max(3, Math.round((w - 8 + GAP) / (84f + GAP)));
        float cw = (w - 8 - GAP * (cols - 1)) / cols, ch = cw * 1.42f;
        int rows = (list.size() + cols - 1) / cols;
        maxScroll = Math.max(0, rows * (ch + GAP) - GAP - h);
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        scrollShown += (scroll - scrollShown) * (1f - (float) Math.exp(-dt * 18f));
        g.enableScissor(Math.round(x) - 2, Math.round(y) - 2, Math.round(x + w), Math.round(y + h));
        try {
            for (int i = 0; i < list.size(); i++) {
                CosmeticModels.Item it = list.get(i);
                float cx = x + (i % cols) * (cw + GAP), cy = y + (i / cols) * (ch + GAP) - scrollShown;
                if (cy + ch < y - 2 || cy > y + h) continue;
                boolean hov = over(cx, cy, cw, ch) && my >= y && my < y + h, picked = it.id.equals(sel), on = it.id.equals(worn.in(it.slot));
                float hv = ease("card" + it.id, hov || picked, 14f);
                rect(g, cx, cy, cw, ch, 5, a(mix(0xF018233A, 0xF0263655, hv), al));
                if (picked) ring(g, cx, cy, cw, ch, 5, a(accent, al));
                art(g, it, cx + 7, cy + 9, cw - 14, ch - 36, a(0xFFFFFFFF, al));
                textC(g, fit("§l" + it.name, cw - 8, 1f), cx + cw / 2f, cy + ch - 17, 1f, a(on ? accent : 0xFFFFFFFF, al));
                if (on) {
                    float bx = cx + cw - 17, by = cy + 5;
                    rect(g, bx, by, 12, 12, 3, a(accent, al));
                    int ink = a(0xFF08111F, al);
                    for (int k = 0; k < 3; k++) g.fill(Math.round(bx) + 3 + k, Math.round(by) + 5 + k, Math.round(bx) + 4 + k, Math.round(by) + 7 + k, ink);
                    for (int k = 0; k < 4; k++) g.fill(Math.round(bx) + 5 + k, Math.round(by) + 7 - k, Math.round(bx) + 6 + k, Math.round(by) + 9 - k, ink);
                }
                if (hov && clicked) {
                    click();
                    if (picked) toggle(worn);                      // the second click puts it on
                    sel = it.id; selSlot = it.slot;
                    goal = it.slot.equals("cape") || it.slot.equals("wings") ? (float) Math.PI - 0.5f : -0.45f;
                    gliding = true;
                    swallowClick();
                }
            }
        } finally { g.disableScissor(); }
        if (maxScroll > 0) {
            float bar = Math.max(22, h * h / (h + maxScroll));
            rect(g, x + w - 4, y + (h - bar) * (scrollShown / maxScroll), 3, bar, 1, a(0x66FFFFFF, al));
        }
    }

    // ── Emotes ── the same gallery with your own figure doing each one, and the wheel under the big one.
    /** Your figure in the middle of a box, doing an emote. */
    static void figure(VirtualScreen in, Gfx g, Emotes.Emote e, float t, float cx, float foot, float tall, float yaw, int tint, CosmeticState.Wear wear, Identifier cape) {
        String uuid = in.uuid();
        MenuTextures.Tex skin = MenuTextures.skin(uuid);
        Doll.Pose p = new Doll.Pose();
        p.yaw = yaw; p.pitch = 0.1f;
        p.emote = e; p.emoteT = t;
        if (wear == null) foot += Emotes.lift(e, t) * 0.7f * tall / 32f;          // on a small card a jump stays in the picture
        Doll.draw(g, skin.id, skin.height, MenuBridge.slim(uuid), cx, foot, tall, p, tint, wear, cape);
    }
    /** The moment of an emote that is playing since {@code from}: over and over, with a breath in between. */
    static float moment(Emotes.Emote e, long from) {
        float t = (System.currentTimeMillis() - from) / 1000f;
        return e.loop ? t : t % (e.len + 0.7f);
    }

    private void emoteGrid(Gfx g, float x, float y, float w, float h, float al, int accent) {
        List<Emotes.Emote> list = Emotes.list();
        int cols = Math.max(3, Math.round((w - 8 + GAP) / (84f + GAP)));
        float cw = (w - 8 - GAP * (cols - 1)) / cols, ch = cw * 1.42f;
        int rows = (list.size() + cols - 1) / cols;
        maxScroll = Math.max(0, rows * (ch + GAP) - GAP - h);
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        scrollShown += (scroll - scrollShown) * (1f - (float) Math.exp(-dt * 18f));
        if (emote == null && !list.isEmpty()) { emote = list.get(0).id; emoteAt = System.currentTimeMillis(); }
        g.enableScissor(Math.round(x) - 2, Math.round(y) - 2, Math.round(x + w), Math.round(y + h));
        try {
            for (int i = 0; i < list.size(); i++) {
                Emotes.Emote e = list.get(i);
                float cx = x + (i % cols) * (cw + GAP), cy = y + (i / cols) * (ch + GAP) - scrollShown;
                if (cy + ch < y - 2 || cy > y + h) continue;
                boolean hov = over(cx, cy, cw, ch) && my >= y && my < y + h, picked = e.id.equals(emote), on = Emotes.placeOf(e.id) >= 0;
                float hv = ease("emo" + e.id, hov || picked, 14f);
                rect(g, cx, cy, cw, ch, 5, a(mix(0xF018233A, 0xF0263655, hv), al));
                if (picked) ring(g, cx, cy, cw, ch, 5, a(accent, al));
                figure(this, g, e, hov ? moment(e, 0) : e.at, cx + cw / 2f, cy + ch - 32, (ch - 36) * 0.72f, e.yaw, a(0xFFFFFFFF, al), null, null);
                textC(g, fit("§l" + e.name, cw - 8, 1f), cx + cw / 2f, cy + ch - 17, 1f, a(on ? accent : 0xFFFFFFFF, al));
                if (hov && clicked) {
                    click();
                    emote = e.id; emoteAt = System.currentTimeMillis(); replacing = false;
                    goal = e.yaw; gliding = true;
                    swallowClick();
                }
            }
        } finally { g.disableScissor(); }
        if (maxScroll > 0) {
            float bar = Math.max(22, h * h / (h + maxScroll));
            rect(g, x + w - 4, y + (h - bar) * (scrollShown / maxScroll), 3, bar, 1, a(0x66FFFFFF, al));
        }
    }

    /** The key of the wheel, in the corner of the preview: click it and press another. */
    private void keyChip(Gfx g, float right, float y, float al, int accent) {
        boolean esc = Input.keyDown(InputConstants.KEY_ESCAPE);
        if (listening) {
            if (esc) { listening = false; escHeld = true; }
            else {
                String k = ToggleKeys.pressed();
                if (k != null) { click(); EmoteKey.set(k); listening = false; }
            }
        }
        String key = listening ? "Press a key" : fit(EmoteKey.label(), 90, 1f);
        float w = textW("§l" + key, 1f) + 18, x = right - w;
        boolean hov = over(x, y, w, 20);
        rect(g, x, y, w, 20, 4, a(listening ? accent : mix(0xFF2A3650, 0xFF3A4A6C, ease("key", hov, 14f)), al));
        textC(g, "§l" + key, x + w / 2f, y + 6, 1f, a(listening ? 0xFF08111F : 0xFFFFFFFF, al));
        textR(g, "Wheel key", x - 7, y + 6, 1f, a(0xFF9FB0C8, al));
        String also = listening ? null : EmoteKey.shared();
        if (also != null) textR(g, fit("Also: " + also, 190, 1f), right, y + 25, 1f, a(0xFFFF9A7A, al));
        if (hov && clicked) {
            click(); swallowClick();
            listening = !listening;
            if (listening) ToggleKeys.listen();
        }
    }

    @Override
    public boolean shouldCloseOnEsc() { return !listening && !escHeld; }

    private void emotePreview(Gfx g, float x, float y, float w, float h, float al, int accent, CosmeticState.Wear worn) {
        rect(g, x, y, w, h, 6, a(0xB00B1120, al));
        keyChip(g, x + w - 10, y + 10, al, accent);
        Emotes.Emote e = Emotes.get(emote);
        if (e == null) return;
        float slot = (w - 28 - 7 * 4) / 8f, slotH = slot * 1.3f, foot = 64 + slotH + 14, stage = h - foot;
        spin(x, y, w, stage);
        float tall = Math.min(stage * 0.55f, w * 0.8f);
        g.enableScissor(Math.round(x), Math.round(y), Math.round(x + w), Math.round(y + stage));
        try { figure(this, g, e, moment(e, emoteAt), x + w / 2f, y + stage - (stage - tall) * 0.28f, tall, turn, a(0xFFFFFFFF, al), worn, capeOf(worn.cape)); }
        finally { g.disableScissor(); }

        g.nextStratum();
        g.fill(Math.round(x), Math.round(y + stage), Math.round(x + w), Math.round(y + stage) + 1, a(0x26FFFFFF, al));
        float fy = y + stage + 14;
        int at = Emotes.placeOf(e.id);
        float bw = 104, bx = x + w - bw - 14, by = fy + 3;
        boolean hov = over(bx, by, bw, 30);
        float hv = ease("equip", hov, 14f);
        rect(g, bx, by, bw, 30, 4, a(at >= 0 ? mix(0xFF2A3650, 0xFF3A4A6C, hv) : mix(accent, 0xFFFFFFFF, 0.16f * hv), al));
        textC(g, at >= 0 ? "§lTake off" : "§lAdd to wheel", bx + bw / 2f, by + 11, 1f, a(at >= 0 ? 0xFFFFFFFF : 0xFF08111F, al));
        String[] wheel = Emotes.wheel();
        if (hov && clicked) {
            click(); swallowClick();
            if (at >= 0) Emotes.place(at, null);
            else {
                int free = -1;
                for (int i = Emotes.PLACES - 1; i >= 0; i--) if (wheel[i] == null) free = i;
                if (free >= 0) Emotes.place(free, e.id); else replacing = !replacing;
            }
            wheel = Emotes.wheel();
        }
        text(g, fit("§l" + e.name, bx - x - 24, 1.5f), x + 14, fy + 3, 1.5f, a(0xFFFFFFFF, al));
        String say = replacing ? "Click the one it should replace." : e.desc, move = "You can move";
        text(g, fit(say, bx - x - 24, 1f), x + 14, fy + 24, 1f, a(replacing ? accent : 0xFF9FB0C8, al));
        float after = x + 14 + textW(say, 1f) + 8;
        if (!replacing && e.move && after + textW(move, 1f) < bx - 8) text(g, move, after, fy + 24, 1f, a(accent, al));
        for (int i = 0; i < Emotes.PLACES; i++) {
            float sx = x + 14 + i * (slot + 4), sy = y + h - slotH - 14;
            Emotes.Emote s = Emotes.get(wheel[i]);
            boolean sh = over(sx, sy, slot, slotH);
            rect(g, sx, sy, slot, slotH, 4, a(mix(s == null ? 0x30FFFFFF : 0xF018233A, 0xF02A3A5C, ease("slot" + i, sh, 14f)), al));
            if (s != null) figure(this, g, s, s.at, sx + slot / 2f, sy + slotH - 6, slotH * 0.70f, s.yaw, a(0xFFFFFFFF, al), null, null);
            if (s == e || replacing) ring(g, sx, sy, slot, slotH, 4, a(s == e || sh ? accent : 0x88FFFFFF, al));
            if (sh && clicked) {
                click(); swallowClick();
                if (s != null && !replacing) { emote = s.id; emoteAt = System.currentTimeMillis(); goal = s.yaw; gliding = true; }
                else { Emotes.place(i, e.id); replacing = false; wheel = Emotes.wheel(); }
            }
        }
    }

    /** Turns the figure: dragged by the mouse, or gliding to where it should look. */
    private void spin(float x, float y, float w, float stage) {
        if (turning && !down) turning = false;
        if (!turning && clicked && over(x, y, w, stage)) { turning = true; gliding = false; lastX = mx; swallowClick(); }
        if (turning) { turn += (mx - lastX) * 0.016f; lastX = mx; }
        else if (gliding) {
            float d = (float) Math.IEEEremainder(goal - turn, 2 * Math.PI);
            turn += d * (1f - (float) Math.exp(-dt * 7f));
            if (Math.abs(d) < 0.01f) gliding = false;
        }
    }

    private void toggle(CosmeticState.Wear worn) {
        if (sel == null) return;
        CosmeticState.change(selSlot, sel.equals(worn.in(selSlot)) ? null : sel);
    }

    private void preview(Gfx g, float x, float y, float w, float h, float al, int accent, CosmeticState.Wear worn) {
        rect(g, x, y, w, h, 6, a(0xB00B1120, al));
        float foot = 64, stage = h - foot;
        spin(x, y, w, stage);
        CosmeticState.Wear wear = worn.copy();
        if (sel != null) wear.wear(selSlot, sel);
        String uuid = minecraft.getUser().getProfileId().toString();
        MenuTextures.Tex skin = MenuTextures.skin(uuid);
        float tt = (System.currentTimeMillis() % 1000000L) / 1000f, breathe = (float) Math.sin(tt * 1.7f);
        Doll.Pose p = new Doll.Pose();
        p.yaw = turn;
        p.rArmZ = -(0.05f + 0.02f * breathe); p.lArmZ = 0.05f + 0.02f * breathe;
        float tall = Math.min(stage * 0.60f, w * 1.0f);
        g.enableScissor(Math.round(x), Math.round(y), Math.round(x + w), Math.round(y + stage));
        try {
            Doll.draw(g, skin.id, skin.height, MenuBridge.slim(uuid), x + w / 2f, y + stage - (stage - tall) * 0.20f, tall, p, a(0xFFFFFFFF, al), wear, capeOf(wear.cape));
        } finally { g.disableScissor(); }

        g.nextStratum();
        CosmeticModels.Item it = null;
        if (sel != null) for (CosmeticModels.Item i : shown()) if (i.id.equals(sel)) it = i;
        if (it == null && sel != null) for (CosmeticModels.Item i : CosmeticModels.items()) if (i.id.equals(sel)) it = i;
        g.fill(Math.round(x), Math.round(y + stage), Math.round(x + w), Math.round(y + stage) + 1, a(0x26FFFFFF, al));
        float fy = y + stage + 14;
        if (it == null) {
            text(g, "§lPick something", x + 14, fy + 3, 1.5f, a(0xFFFFFFFF, al));
            text(g, fit("It shows on you before you put it on.", w - 28, 1f), x + 14, fy + 24, 1f, a(0xFF9FB0C8, al));
            return;
        }
        boolean on = sel.equals(worn.in(selSlot));
        String label = on ? "§lTake off" : "§lEquip";
        float bw = 84, bx = x + w - bw - 14, by = fy + 3;
        boolean hov = over(bx, by, bw, 30);
        float hv = ease("equip", hov, 14f);
        rect(g, bx, by, bw, 30, 4, a(on ? mix(0xFF2A3650, 0xFF3A4A6C, hv) : mix(accent, 0xFFFFFFFF, 0.16f * hv), al));
        textC(g, label, bx + bw / 2f, by + 11, 1f, a(on ? 0xFFFFFFFF : 0xFF08111F, al));
        if (hov && clicked) { click(); toggle(worn); swallowClick(); }
        text(g, fit("§l" + it.name, bx - x - 24, 1.5f), x + 14, fy + 3, 1.5f, a(0xFFFFFFFF, al));
        text(g, fit(it.desc, bx - x - 24, 1f), x + 14, fy + 24, 1f, a(0xFF9FB0C8, al));
    }
}
