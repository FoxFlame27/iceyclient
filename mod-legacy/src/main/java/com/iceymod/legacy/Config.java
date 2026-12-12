package com.iceymod.legacy;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Properties;
import net.minecraft.client.MinecraftClient;

/** Settings in config/iceymod-legacy.properties. */
public final class Config {
    public static boolean alwaysSprint = false;

    private static File file() {
        return new File(new File(MinecraftClient.getInstance().runDirectory, "config"), "iceymod-legacy.properties");
    }

    public static void load() {
        Properties p = new Properties();
        File f = file();
        if (f.isFile()) {
            try (InputStream in = new FileInputStream(f)) { p.load(in); } catch (Exception ignored) {}
        }
        alwaysSprint = "true".equals(p.getProperty("alwaysSprint", "false"));
        for (Hud.Module m : Hud.MODULES) {
            m.on = "true".equals(p.getProperty(m.id + ".on", String.valueOf(m.on)));
            m.x = num(p.getProperty(m.id + ".x"), m.x);
            m.y = num(p.getProperty(m.id + ".y"), m.y);
        }
    }

    public static void save() {
        Properties p = new Properties();
        p.setProperty("alwaysSprint", String.valueOf(alwaysSprint));
        for (Hud.Module m : Hud.MODULES) {
            p.setProperty(m.id + ".on", String.valueOf(m.on));
            p.setProperty(m.id + ".x", String.valueOf(m.x));
            p.setProperty(m.id + ".y", String.valueOf(m.y));
        }
        try {
            File f = file();
            f.getParentFile().mkdirs();
            try (OutputStream out = new FileOutputStream(f)) { p.store(out, "Icey Client 1.8.9"); }
        } catch (Exception ignored) {}
    }

    private static int num(String s, int fallback) {
        try { return s == null ? fallback : Integer.parseInt(s.trim()); } catch (NumberFormatException e) { return fallback; }
    }
}
