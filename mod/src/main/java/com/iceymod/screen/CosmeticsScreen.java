package com.iceymod.screen;

import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.MC;
import com.iceymod.cosmetics.CosmeticModels;
import com.iceymod.cosmetics.CosmeticState;
import com.iceymod.menu.MenuBridge;
import com.iceymod.menu.MenuTextures;
import com.iceymod.menu.Scenes;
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
    private static final String[] TABS = { "All", "Capes", "Hats", "Wings", "Pets" };
    private static final String[] SLOTS = { null, "cape", "hat", "wings", "pet" };
    private static final int M = 22, TOP = 62, GAP = 7;

    private final Screen parent;
    private int tab;
    private String sel, selSlot;
    private float scroll, scrollShown, maxScroll;
    private float turn = -0.45f, goal = -0.45f, lastX;
    private boolean gliding, turning;
    private boolean failed;
    private final long openedAt = System.currentTimeMillis();

    public CosmeticsScreen(Screen parent) {
        super(Component.literal("Cosmetics"));
        this.parent = parent;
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
        if (minecraft.level == null) { mouseTurn = 4f; drawPlace(g, 1f, 0f, 1f, true); }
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
            if (hov && clicked && !on) { click(); tab = i; scroll = scrollShown = 0; swallowClick(); }
            tx += w + 5;
        }
        float dw = textW("§lDone", 1f) + 26, dx = VW - M - dw;
        boolean dh = over(dx, 18, dw, 22);
        rect(g, dx, 18, dw, 22, 4, a(mix(0xB0141C2E, 0xE0263450, ease("done", dh, 14f)), al));
        textC(g, "§lDone", dx + dw / 2f, 25, 1f, a(0xFFFFFFFF, al));
        if (dh && clicked) { click(); swallowClick(); onClose(); return; }

        float gridW = Math.round((VW - 2 * M) * 0.58f), bottom = VH - M;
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

    private void toggle(CosmeticState.Wear worn) {
        if (sel == null) return;
        CosmeticState.change(selSlot, sel.equals(worn.in(selSlot)) ? null : sel);
    }

    private void preview(Gfx g, float x, float y, float w, float h, float al, int accent, CosmeticState.Wear worn) {
        rect(g, x, y, w, h, 6, a(0xB00B1120, al));
        float foot = 64, stage = h - foot;
        // Turn the figure by dragging it.
        if (turning && !down) turning = false;
        if (!turning && clicked && over(x, y, w, stage)) { turning = true; gliding = false; lastX = mx; swallowClick(); }
        if (turning) { turn += (mx - lastX) * 0.016f; lastX = mx; }
        else if (gliding) {
            float d = (float) Math.IEEEremainder(goal - turn, 2 * Math.PI);
            turn += d * (1f - (float) Math.exp(-dt * 7f));
            if (Math.abs(d) < 0.01f) gliding = false;
        }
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
