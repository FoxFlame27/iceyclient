package com.iceymod.screen;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.iceymod.MenuPrefs;
import com.iceymod.compat.Gfx;
import com.iceymod.compat.MC;
import com.iceymod.menu.MenuTextures;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.fabricmc.loader.api.metadata.ModDependency;
import net.fabricmc.loader.api.metadata.ModMetadata;
import net.fabricmc.loader.api.metadata.ModOrigin;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/**
 * Every mod in the mods folder, with a switch for each.
 *
 * The game cannot take a mod out of itself while it runs, so a switch
 * here is a wish for the next start: the choice is written to
 * config/iceymod-mods-off.json, and Icey Client's launcher sets the jar
 * aside (name.jar.disabled) or brings it back before it starts the game.
 * A mod that another mod needs cannot be switched off: the game would
 * refuse to start without it.
 */
public class ModListScreen extends VirtualScreen {
    private static final class Row {
        String id = "", name = "", version = "", desc = "", file = "", lower = "";
        boolean loaded;                       // part of the running game
        Set<String> gives = new LinkedHashSet<>();   // its own id and everything inside it
        List<String> needs = new ArrayList<>();
        byte[] iconPng; boolean iconTried; MenuTextures.Tex icon;
    }

    private final Screen parent;
    private List<Row> rows;
    private final Set<String> off = new LinkedHashSet<>(), on = new LinkedHashSet<>();
    private EditBox search;
    private boolean searchOn;
    private int filter;                       // 0 all, 1 on, 2 off
    private float scroll, maxScroll;
    private String note = "";
    private long noteUntil;

    public ModListScreen(Screen parent) {
        super(Component.literal("Mods"));
        this.parent = parent;
    }

    // ── What is installed ────────────────────────────────────────────────
    private static Path modsDir() { return FabricLoader.getInstance().getGameDir().resolve("mods").toAbsolutePath().normalize(); }
    private static Path wishFile() { return FabricLoader.getInstance().getConfigDir().resolve("iceymod-mods-off.json"); }

    private static void gather(ModContainer c, Set<String> into) {
        try {
            into.add(c.getMetadata().getId());
            into.addAll(c.getMetadata().getProvides());
            for (ModContainer inner : c.getContainedMods()) gather(inner, into);
        } catch (Throwable ignored) {}
    }

    private void load() {
        List<Row> list = new ArrayList<>();
        Path dir = modsDir();
        for (ModContainer c : FabricLoader.getInstance().getAllMods()) {
            try {
                ModOrigin origin = c.getOrigin();
                if (origin.getKind() != ModOrigin.Kind.PATH || origin.getPaths().isEmpty()) continue;
                Path p = origin.getPaths().get(0).toAbsolutePath().normalize();
                if (p.getParent() == null || !p.getParent().equals(dir)) continue;       // the game itself, Java, the loader
                ModMetadata m = c.getMetadata();
                Row r = new Row();
                r.loaded = true;
                r.id = m.getId(); r.name = m.getName(); r.version = m.getVersion().getFriendlyString();
                r.desc = m.getDescription() == null ? "" : m.getDescription();
                r.file = p.getFileName().toString();
                gather(c, r.gives);
                for (ModDependency d : m.getDependencies()) if (d.getKind() == ModDependency.Kind.DEPENDS) r.needs.add(d.getModId());
                try {
                    String icon = m.getIconPath(64).orElse(null);
                    Path ip = icon == null ? null : c.findPath(icon).orElse(null);
                    if (ip != null) r.iconPng = Files.readAllBytes(ip);
                } catch (Throwable ignored) {}
                list.add(r);
            } catch (Throwable ignored) {}
        }
        try (var files = Files.list(dir)) {
            for (Path p : (Iterable<Path>) files::iterator) {
                String n = p.getFileName().toString();
                if (!n.endsWith(".jar.disabled")) continue;
                Row r = new Row();
                r.file = n.substring(0, n.length() - ".disabled".length());
                r.name = r.file.substring(0, r.file.length() - 4);
                try (ZipFile zip = new ZipFile(p.toFile())) {
                    ZipEntry e = zip.getEntry("fabric.mod.json");
                    if (e != null) try (InputStream in = zip.getInputStream(e)) {
                        JsonObject o = JsonParser.parseString(new String(in.readAllBytes(), StandardCharsets.UTF_8)).getAsJsonObject();
                        if (o.has("id")) r.id = o.get("id").getAsString();
                        if (o.has("name")) r.name = o.get("name").getAsString();
                        if (o.has("version")) r.version = o.get("version").getAsString();
                        if (o.has("description")) r.desc = o.get("description").getAsString();
                        if (o.has("icon") && o.get("icon").isJsonPrimitive()) {
                            ZipEntry ie = zip.getEntry(o.get("icon").getAsString());
                            if (ie != null) try (InputStream ii = zip.getInputStream(ie)) { r.iconPng = ii.readAllBytes(); }
                        }
                    }
                } catch (Throwable ignored) {}
                list.add(r);
            }
        } catch (Throwable ignored) {}
        for (Row r : list) {
            r.desc = r.desc.replaceAll("\\s+", " ").trim();
            r.lower = (r.name + " " + r.id + " " + r.desc).toLowerCase();
        }
        list.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
        rows = list;

        off.clear(); on.clear();
        try {
            JsonObject o = JsonParser.parseString(Files.readString(wishFile(), StandardCharsets.UTF_8)).getAsJsonObject();
            if (o.has("off")) for (JsonElement e : o.getAsJsonArray("off")) off.add(e.getAsString());
            if (o.has("on")) for (JsonElement e : o.getAsJsonArray("on")) on.add(e.getAsString());
        } catch (Throwable ignored) {}
    }

    private void save() {
        try {
            JsonObject o = new JsonObject();
            JsonArray a = new JsonArray(), b = new JsonArray();
            for (String s : off) a.add(s);
            for (String s : on) b.add(s);
            o.add("off", a); o.add("on", b);
            Path tmp = wishFile().resolveSibling("iceymod-mods-off.json.tmp");
            Files.writeString(tmp, o.toString(), StandardCharsets.UTF_8);
            Files.move(tmp, wishFile(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        } catch (Throwable t) {
            say("Could not save the choice: " + t.getMessage());
        }
    }

    /** Leaves a flag for the launcher, which starts the game again, and quits. */
    private void restartNow() {
        try {
            save();
            // The server the player is on goes along, so the game comes back on it.
            String back = "1";
            try { var sd = minecraft.getCurrentServer(); if (sd != null && sd.ip != null && !sd.ip.isBlank()) back = sd.ip.trim(); } catch (Throwable ignored) {}
            Files.writeString(wishFile().resolveSibling("iceymod-relaunch.flag"), back, StandardCharsets.UTF_8);
            minecraft.stop();
        } catch (Throwable t) {
            say("Could not restart: " + t.getMessage());
        }
    }

    private void say(String s) { note = s; noteUntil = System.currentTimeMillis() + 4500; }

    /** On for the next start? */
    private boolean wanted(Row r) { return r.loaded ? !off.contains(r.file) : on.contains(r.file); }

    /** Why this mod has to stay on, or null. */
    private String locked(Row r) {
        if (!r.loaded) return null;
        if (r.id.equals("iceymod")) return "This is Icey Client itself";
        for (Row other : rows) {
            if (other == r || !other.loaded || !wanted(other)) continue;
            for (String need : other.needs) {
                if (!r.gives.contains(need)) continue;
                boolean elsewhere = false;
                for (Row third : rows) if (third != r && third.loaded && wanted(third) && third.gives.contains(need)) { elsewhere = true; break; }
                if (!elsewhere) return "Needed by " + other.name;
            }
        }
        return null;
    }

    private void toggle(Row r) {
        if (r.loaded) {
            if (wanted(r)) {
                String why = locked(r);
                if (why != null) { say(why + ": switch that one off first"); return; }
                off.add(r.file);
                // Off at once, as far as a running game allows; the jar itself leaves at the next start.
                int n = com.iceymod.SoftOff.off(r.id);
                say(n > 0 ? r.name + " is off now. It leaves the game fully at the next start"
                          : r.name + " has nothing that can be taken out while the game runs: it is off at the next start");
            } else {
                off.remove(r.file);
                com.iceymod.SoftOff.on(r.id);
            }
        } else {
            if (on.contains(r.file)) on.remove(r.file); else on.add(r.file);
        }
        save();
    }

    // ── The screen ───────────────────────────────────────────────────────
    @Override
    protected void init() {
        swallowClick();
        if (rows == null) load();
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

    private void draw(Gfx g, float delta) {
        int accent = 0xFF000000 | MenuPrefs.accent();
        float w = Math.min(600, VW - 40), h = VH - 44, x = (VW - w) / 2f, y = 22;
        rect(g, x, y, w, h, 10, 0xF00E121C);
        ring(g, x, y, w, h, 10, 0x30FFFFFF);

        int nOn = 0, pending = 0;
        for (Row r : rows) { if (r.loaded) nOn++; if (wanted(r) != r.loaded) pending++; }
        text(g, "§lMods", x + 18, y + 15, 1.5f, 0xFFFFFFFF);
        text(g, rows.size() + " installed  ·  " + nOn + " running", x + 18, y + 33, 1f, 0xFF8E9AB0);

        // Close, and the way to Icey Client's own features
        float cx = x + w - 18 - 24;
        boolean chov = over(cx, y + 14, 24, 24);
        float chv = ease("close", chov, 16f);
        rect(g, cx, y + 14, 24, 24, 6, a(0xFFFFFFFF, 0.07f + 0.10f * chv));
        icon(g, Icons.CLOSE, cx + 12, y + 26, 12, mix(0xFFD3DAE6, 0xFFFFFFFF, chv));
        if (chov && clicked) { click(); swallowClick(); onClose(); return; }
        String fl = "Icey Client features";
        float fw = textW("§l" + fl, 1f) + 22, fx = cx - 8 - fw;
        boolean fhov = over(fx, y + 14, fw, 24);
        float fhv = ease("feat", fhov, 16f);
        rect(g, fx, y + 14, fw, 24, 6, a(0xFFFFFFFF, 0.07f + 0.10f * fhv));
        ring(g, fx, y + 14, fw, 24, 6, 0x26FFFFFF);
        text(g, "§l" + fl, fx + 11, y + 22, 1f, 0xFFE2E9F4);
        if (fhov && clicked) { click(); swallowClick(); MC.setScreen(minecraft, CardMenuScreen.current()); return; }

        // Search and the three filters
        float sy = y + 52, sw = w - 36 - 3 * 58 - 8;
        boolean shov = over(x + 18, sy, sw, 24);
        if (clicked && shov) { searchOn = true; swallowClick(); }
        float fv = ease("search", searchOn, 16f);
        rect(g, x + 18, sy, sw, 24, 6, 0x8C0A0E1A);
        ring(g, x + 18, sy, sw, 24, 6, mix(0x33FFFFFF, accent, fv));
        icon(g, Icons.SEARCH, x + 31, sy + 12, 12, mix(0xFF8792A8, 0xFFFFFFFF, fv));
        search.setX(Math.round(x + 44)); search.setY(Math.round(sy + 8)); search.setWidth(Math.round(sw - 34));
        search.setHint(UiFont.usable(this.font) ? Component.literal("Search your mods").withStyle(UiFont.style(false).withColor(0x8792A8)) : Component.literal("§7Search your mods"));
        g.enableScissor(Math.round(x + 42), Math.round(sy + 2), Math.round(x + 18 + sw - 4), Math.round(sy + 22));
        try { g.drawWidget(search, Math.round(mx), Math.round(my), delta); } finally { g.disableScissor(); }
        String[] names = { "All", "On", "Off" };
        for (int i = 0; i < 3; i++) {
            float bx = x + w - 18 - (3 - i) * 58 + 4;
            boolean sel = filter == i, hov = over(bx, sy, 54, 24);
            float hv = ease("flt" + i, hov, 16f);
            rect(g, bx, sy, 54, 24, 6, sel ? accent : a(0xFFFFFFFF, 0.08f + 0.08f * hv));
            if (!sel) ring(g, bx, sy, 54, 24, 6, 0x26FFFFFF);
            textC(g, "§l" + names[i], bx + 27, sy + 8, 1f, sel ? SceneMenuScreen.ink(accent) : 0xFFE2E9F4);
            if (hov && clicked) { click(); swallowClick(); filter = i; scroll = 0; }
        }

        // The list
        String q = search.getValue().toLowerCase().trim();
        List<Row> shown = new ArrayList<>();
        for (Row r : rows) {
            if (filter == 1 && !wanted(r)) continue;
            if (filter == 2 && wanted(r)) continue;
            if (!q.isEmpty() && !r.lower.contains(q)) continue;
            shown.add(r);
        }
        float foot = 30;
        float top = sy + 34, bottom = y + h - foot - 6, rowH = 46;
        maxScroll = Math.max(0, shown.size() * rowH - 4 - (bottom - top));
        scroll = Math.max(0, Math.min(maxScroll, scroll));
        if (shown.isEmpty()) textC(g, rows.isEmpty() ? "No mods in the mods folder" : "No mod like that", x + w / 2f, (top + bottom) / 2f - 4, 1f, 0xFF8E9AB0);
        g.enableScissor(Math.round(x + 8), Math.round(top), Math.round(x + w - 8), Math.round(bottom));
        try {
            for (int i = 0; i < shown.size(); i++) {
                float ry = top + i * rowH - scroll;
                if (ry + rowH < top || ry > bottom) continue;
                Row r = shown.get(i);
                boolean want = wanted(r), changed = want != r.loaded;
                boolean hov = over(x + 18, ry, w - 36, rowH - 4) && my >= top && my < bottom;
                float hv = ease("row" + r.file, hov, 16f);
                rect(g, x + 18, ry, w - 36, rowH - 4, 8, a(0xFFFFFFFF, 0.05f + 0.05f * hv));
                ring(g, x + 18, ry, w - 36, rowH - 4, 8, changed ? a(accent, 0.7f) : 0x1CFFFFFF);

                // Icon
                if (!r.iconTried) { r.iconTried = true; try { r.icon = MenuTextures.fromBytes("mod:" + r.file, r.iconPng); } catch (Throwable ignored) {} r.iconPng = null; }
                float ix = x + 25, iy = ry + 5, isz = 32;
                float dim = want ? 1f : 0.45f;
                if (r.icon != null) {
                    g.pose().pushMatrix();
                    try {
                        g.pose().translate(ix, iy);
                        g.pose().scale(isz / r.icon.width, isz / r.icon.height);
                        g.blit(r.icon.id, 0, 0, 0f, 0f, r.icon.width, r.icon.height, r.icon.width, r.icon.height, a(0xFFFFFFFF, dim));
                    } finally { g.pose().popMatrix(); }
                } else {
                    rect(g, ix, iy, isz, isz, 6, a(0xFFFFFFFF, 0.10f));
                    textC(g, "§l" + (r.name.isEmpty() ? "?" : r.name.substring(0, 1).toUpperCase()), ix + isz / 2f, iy + isz / 2f - 4, 1.25f, a(0xFFFFFFFF, dim));
                }

                // The switch
                float swW = 30, swH = 16, swX = x + w - 18 - 12 - swW, swY = ry + (rowH - 4 - swH) / 2f;
                float k = ease("sw" + r.file, want, 12f);
                rect(g, swX, swY, swW, swH, 8, mix(0x33FFFFFF, accent, k));
                rect(g, swX + 2 + (swW - swH) * k, swY + 2, swH - 4, swH - 4, 6, 0xFFFFFFFF);
                if (hov && clicked) { click(); swallowClick(); toggle(r); }

                // Texts
                String state = changed ? (want ? "On after a restart" : com.iceymod.SoftOff.isOff(r.id) ? "Off now" : "Off after a restart") : r.loaded ? "" : "Off";
                float stW = state.isEmpty() ? 0 : textW(state, 1f) + 12;
                if (!state.isEmpty()) textR(g, state, swX - 10, ry + (rowH - 4) / 2f - 4, 1f, changed ? Glass.lighten(accent, 0.3f) : 0xFF8E9AB0);
                float tx = ix + isz + 10, tw = swX - 10 - stW - tx;
                String ver = r.version.isEmpty() ? "" : "  §r" + r.version;
                text(g, fit("§l" + r.name, tw - textW(ver, 1f), 1f), tx, ry + 9, 1f, a(0xFFFFFFFF, want ? 1f : 0.6f));
                if (!ver.isEmpty()) text(g, r.version, tx + textW(fit("§l" + r.name, tw - textW(ver, 1f), 1f), 1f) + 6, ry + 9, 1f, 0xFF7F8CA3);
                text(g, fit(r.desc.isEmpty() ? r.file : r.desc, tw, 1f), tx, ry + 23, 1f, a(0xFF9FB0C8, want ? 1f : 0.6f));
            }
        } finally { g.disableScissor(); }
        if (maxScroll > 0) {
            float view = bottom - top, bar = Math.max(18, view * view / (view + maxScroll));
            rect(g, x + w - 11, top + (view - bar) * (scroll / maxScroll), 3, bar, 1, 0x66FFFFFF);
        }

        // Foot: what a switch means
        boolean noted = System.currentTimeMillis() < noteUntil;
        String line = noted ? note
                : pending > 0 ? pending + (pending == 1 ? " change waits" : " changes wait") + " for the next start of the game from Icey Client"
                : "A mod is switched on or off the next time the game starts";
        icon(g, noted ? Icons.WARNING : Icons.INFO, x + 26, y + h - foot / 2f - 3, 12, noted ? 0xFFF0A878 : pending > 0 ? Glass.lighten(accent, 0.3f) : 0xFF8E9AB0);
        // With changes waiting: one click that restarts the game so they apply
        float rbw = 0;
        if (pending > 0 && !noted) {
            String rl = "Restart now";
            rbw = textW("§l" + rl, 1f) + 20;
            float rbx = x + w - 18 - rbw, rby = y + h - foot / 2f - 14;
            boolean rhov = over(rbx, rby, rbw, 22);
            float rhv = ease("restart", rhov, 16f);
            rect(g, rbx, rby, rbw, 22, 6, mix(accent, Glass.lighten(accent, 0.2f), rhv));
            textC(g, "§l" + rl, rbx + rbw / 2f, rby + 7, 1f, SceneMenuScreen.ink(accent));
            if (rhov && clicked) { click(); swallowClick(); restartNow(); return; }
            rbw += 10;
            line = pending + (pending == 1 ? " change is" : " changes are") + " complete after a restart" + (minecraft.getCurrentServer() != null ? " (you come back on this server)" : "");
        }
        text(g, fit(line, w - 60 - rbw, 1f), x + 38, y + h - foot / 2f - 7, 1f, noted ? 0xFFF0A878 : pending > 0 ? 0xFFE2E9F4 : 0xFF8E9AB0);

        if (clicked) searchOn = false;
        search.setFocused(searchOn);
        if (searchOn) { if (getFocused() != search) setFocused(search); }
        else if (getFocused() == search) setFocused(null);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double horizontal, double vertical) {
        scroll = Math.max(0, Math.min(maxScroll, scroll - (float) vertical * 45f));
        return true;
    }

    @Override
    public void onClose() {
        MC.setScreen(minecraft, parent);
    }
}
