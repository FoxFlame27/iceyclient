package com.iceymod;

import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;

/**
 * Switches a mod off while the game runs, as far as that can be done. A
 * mod's code cannot leave a running game, but what it hooked into the game
 * through Fabric's events (every tick, drawing on the screen, keys, world
 * rendering, chat) can be taken out, and put back. Mods with a switch of
 * their own are also switched off through it (Meteor Client: every module,
 * its HUD and its own event bus; Iris: the shaders). What a mod changed
 * inside the game's code itself stays until the next start, when the
 * launcher sets the jar aside.
 */
public final class SoftOff {
    private SoftOff() {}

    /** Per mod id: {event, phase data, listener} taken out. */
    private static final Map<String, List<Object[]>> TAKEN = new HashMap<>();
    private static final Map<String, List<Runnable>> UNDO = new HashMap<>();

    /** Only for a test run: lets Icey Client's own hooks be taken out too. */
    static boolean test;

    public static boolean isOff(String id) { return TAKEN.containsKey(id); }

    /** Takes the mod's hooks out. Returns how many things were switched off (0: nothing could be done now). */
    public static int off(String id) {
        if (id == null || id.isEmpty() || (id.equals(IceyMod.MOD_ID) && !test) || TAKEN.containsKey(id)) return 0;
        List<Path> roots = new ArrayList<>();
        FabricLoader.getInstance().getModContainer(id).ifPresent(c -> roots(c, roots));
        if (test) { try { roots.add(Path.of(IceyMod.class.getProtectionDomain().getCodeSource().getLocation().toURI())); } catch (Throwable ignored) {} }
        if (roots.isEmpty()) return 0;
        List<Runnable> undo = new ArrayList<>();
        int n = 0;
        try { n += special(id, undo); } catch (Throwable t) { System.out.println("[SoftOff] " + id + ": " + t); }
        List<Object[]> taken = new ArrayList<>();
        try {
            Map<String, Boolean> seen = new HashMap<>();
            for (Object ev : events()) {
                boolean hit = false;
                Object phases = field(ev, "phases").get(ev);
                if (phases instanceof Map<?, ?> pm) for (Object pd : pm.values()) {
                    Field lf = field(pd, "listeners");
                    Object[] ls = (Object[]) lf.get(pd);
                    if (ls == null) continue;
                    for (Object l : ls) if (owned(l, roots, seen)) { taken.add(new Object[] { ev, pd, l }); hit = true; }
                    if (hit) lf.set(pd, without(ls, roots, seen));
                }
                if (hit) {
                    Field hf = field(ev, "handlers");
                    hf.set(ev, without((Object[]) hf.get(ev), roots, seen));
                    update(ev);
                }
            }
        } catch (Throwable t) { System.out.println("[SoftOff] " + id + ": " + t); }
        n += taken.size();
        if (n == 0) return 0;
        TAKEN.put(id, taken);
        UNDO.put(id, undo);
        System.out.println("[SoftOff] " + id + " switched off in the running game (" + n + " hooks)");
        return n;
    }

    /** Puts everything back. */
    public static void on(String id) {
        List<Object[]> taken = TAKEN.remove(id);
        List<Runnable> undo = UNDO.remove(id);
        if (taken != null) for (Object[] t : taken) {
            try {
                Field lf = field(t[1], "listeners");
                lf.set(t[1], with((Object[]) lf.get(t[1]), t[2]));
                Field hf = field(t[0], "handlers");
                hf.set(t[0], with((Object[]) hf.get(t[0]), t[2]));
                update(t[0]);
            } catch (Throwable ignored) {}
        }
        if (undo != null) for (int i = undo.size() - 1; i >= 0; i--) { try { undo.get(i).run(); } catch (Throwable ignored) {} }
    }

    // ── Mods with a switch of their own ────────────────────────────────
    private static int special(String id, List<Runnable> undo) throws Throwable {
        if (id.equals("meteor-client")) {
            int n = 0;
            Object modules = Class.forName("meteordevelopment.meteorclient.systems.modules.Modules").getMethod("get").invoke(null);
            List<Object> active = new ArrayList<>((Collection<?>) modules.getClass().getMethod("getActive").invoke(modules));
            for (Object m : active) { try { m.getClass().getMethod("toggle").invoke(m); n++; } catch (Throwable ignored) {} }
            Object hud = Class.forName("meteordevelopment.meteorclient.systems.hud.Hud").getMethod("get").invoke(null);
            Field hudOn = hud.getClass().getField("active");
            boolean hudWas = hudOn.getBoolean(hud);
            hudOn.setBoolean(hud, false);
            // Its own event bus goes deaf: no keys, no menu, no ticking.
            Object bus = Class.forName("meteordevelopment.meteorclient.MeteorClient").getField("EVENT_BUS").get(null);
            Field mf = field(bus, "listenerMap");
            @SuppressWarnings("unchecked") Map<Object, Object> map = (Map<Object, Object>) mf.get(bus);
            Map<Object, Object> kept = new HashMap<>(map);
            map.clear();
            undo.add(() -> {
                try { map.putAll(kept); hudOn.setBoolean(hud, hudWas); } catch (Throwable ignored) {}
                for (Object m : active) { try { if (!(boolean) m.getClass().getMethod("isActive").invoke(m)) m.getClass().getMethod("toggle").invoke(m); } catch (Throwable ignored) {} }
            });
            return n + 1;
        }
        if (id.equals("iris")) {
            Object api = Class.forName("net.irisshaders.iris.api.v0.IrisApi").getMethod("getInstance").invoke(null);
            Object cfg = api.getClass().getMethod("getConfig").invoke(api);
            Method get = cfg.getClass().getMethod("areShadersEnabled"), set = cfg.getClass().getMethod("setShadersEnabledAndApply", boolean.class);
            get.setAccessible(true); set.setAccessible(true);
            if (!(boolean) get.invoke(cfg)) return 0;
            set.invoke(cfg, false);
            undo.add(() -> { try { set.invoke(cfg, true); } catch (Throwable ignored) {} });
            return 1;
        }
        return 0;
    }

    // ── Fabric's events ────────────────────────────────────────────────
    private static List<Object> events() throws Throwable {
        Field f = Class.forName("net.fabricmc.fabric.impl.base.event.EventFactoryImpl").getDeclaredField("ARRAY_BACKED_EVENTS");
        f.setAccessible(true);
        Collection<?> all = (Collection<?>) f.get(null);
        synchronized (all) { return new ArrayList<>(all); }
    }

    private static void update(Object ev) throws Throwable {
        Method m = ev.getClass().getDeclaredMethod("update");
        m.setAccessible(true);
        m.invoke(ev);
    }

    private static Field field(Object o, String name) throws NoSuchFieldException {
        for (Class<?> c = o.getClass(); c != null; c = c.getSuperclass()) {
            try { Field f = c.getDeclaredField(name); f.setAccessible(true); return f; } catch (NoSuchFieldException ignored) {}
        }
        throw new NoSuchFieldException(name);
    }

    private static Object[] without(Object[] a, List<Path> roots, Map<String, Boolean> seen) {
        List<Object> keep = new ArrayList<>();
        for (Object o : a) if (!owned(o, roots, seen)) keep.add(o);
        Object[] out = (Object[]) Array.newInstance(a.getClass().getComponentType(), keep.size());
        return keep.toArray(out);
    }

    private static Object[] with(Object[] a, Object extra) {
        Object[] out = (Object[]) Array.newInstance(a.getClass().getComponentType(), a.length + 1);
        System.arraycopy(a, 0, out, 0, a.length);
        out[a.length] = extra;
        return out;
    }

    /** Does this listener's class come out of one of the mod's jars? */
    private static boolean owned(Object listener, List<Path> roots, Map<String, Boolean> seen) {
        if (listener == null) return false;
        String name = listener.getClass().getName();
        int cut = name.indexOf("$$Lambda");
        if (cut > 0) name = name.substring(0, cut);
        cut = name.indexOf('/');
        if (cut > 0) name = name.substring(0, cut);
        if (name.startsWith("net.minecraft.") || name.startsWith("net.fabricmc.") || (name.startsWith("com.iceymod.") && !test) || name.startsWith("java.")) return false;
        final String res = name.replace('.', '/') + ".class";
        return seen.computeIfAbsent(name, k -> {
            for (Path r : roots) { try { if (Files.exists(r.resolve(res))) return true; } catch (Throwable ignored) {} }
            return false;
        });
    }

    private static void roots(ModContainer c, List<Path> into) {
        try {
            into.addAll(c.getRootPaths());
            // Run from folders (a development run), the classes are beside the root, not in it.
            try {
                var o = c.getOrigin();
                if (o.getKind() == net.fabricmc.loader.api.metadata.ModOrigin.Kind.PATH) for (Path p : o.getPaths()) if (Files.isDirectory(p)) into.add(p);
            } catch (Throwable ignored) {}
            for (ModContainer inner : c.getContainedMods()) roots(inner, into);
        } catch (Throwable ignored) {}
    }
}
