package com.iceymod.hud.settings;

import java.util.LinkedHashSet;
import java.util.Set;

/** A set of item ids ("minecraft:dirt"), chosen in the item picker. Saved as one comma-separated line. */
public class ItemListSetting extends Setting<Set<String>> {
    public ItemListSetting(String id, String label) {
        super(id, label, new LinkedHashSet<>());
        this.value = new LinkedHashSet<>();
    }

    public boolean has(String itemId) { return value.contains(itemId); }
    public void toggle(String itemId) { if (!value.remove(itemId)) value.add(itemId); }
    public int size() { return value.size(); }

    @Override
    public void set(Set<String> v) { this.value = new LinkedHashSet<>(v); }

    @Override
    public String serialize() { return String.join(",", value); }

    @Override
    public void deserialize(String s) {
        value = new LinkedHashSet<>();
        if (s == null) return;
        for (String part : s.split(",")) {
            String id = part.trim();
            if (id.matches("[a-z0-9_.-]+:[a-z0-9_./-]+")) value.add(id);
        }
    }
}
