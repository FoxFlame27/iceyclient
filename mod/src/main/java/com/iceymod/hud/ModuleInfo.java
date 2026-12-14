package com.iceymod.hud;

import java.util.HashMap;
import java.util.Map;

/** One short line on what each module does, shown when the mouse rests on it in the menus. */
public final class ModuleInfo {
    private static final Map<String, String> INFO = new HashMap<>();
    static {
        INFO.put("entitycount", "Shows how many entities are loaded around you");
        INFO.put("cooldown", "Shows how far your attack has recharged");
        INFO.put("weather", "Shows the weather in your world");
        INFO.put("potions", "Lists your active effects and their time left");
        INFO.put("fpsboost_shaderguard", "Turns Icey Shaders off when the game drops under 40 FPS");
        INFO.put("nethercoords", "Shows where you would be in the Nether or the Overworld");
        INFO.put("velocity", "Shows how fast you are moving");
        INFO.put("perspective", "Switches the camera view with a key");
        INFO.put("lastdamage", "Shows the last damage you took");
        INFO.put("automaceswap", "Swaps to your mace for the hit while you fall");
        INFO.put("obsidian", "Counts the obsidian you carry");
        INFO.put("cps", "Shows your clicks per second");
        INFO.put("direction", "Shows which way you face");
        INFO.put("fullbright", "Makes dark places fully bright");
        INFO.put("air", "Shows your air under water");
        INFO.put("server", "Shows the address of the server you are on");
        INFO.put("fpsboost_clouds", "Hides clouds for more FPS");
        INFO.put("arrows", "Counts the arrows you carry");
        INFO.put("toolwarn", "Warns you before the tool in your hand breaks");
        INFO.put("biomelocator", "Finds the nearest biome of a kind you pick");
        INFO.put("net_ipv4", "Connects over IPv4 first, which fixes some slow joins");
        INFO.put("autobreak", "Breaks the block you look at, or finds, walks to and breaks the blocks you chose, also while tabbed out");
        INFO.put("itemcd", "Shows the cooldown of items like pearls");
        INFO.put("ylevel", "Shows your height");
        INFO.put("blocksmined", "Counts the blocks you mined this session");
        INFO.put("blockunder", "Names the block under your feet");
        INFO.put("fpsboost_max", "Most FPS: turns shaders off (you can switch them back on and they keep working), VSync off, shorter view distance. Off by default");
        INFO.put("nearestplayer", "Shows the nearest player and the distance");
        INFO.put("daycounter", "Shows which day your world is on");
        INFO.put("combo", "Counts your hits in a row");
        INFO.put("nofovchange", "Keeps the view steady when you sprint or fly");
        INFO.put("fpsboost_particles", "Shows fewer particles for more FPS");
        INFO.put("biome", "Names the biome you stand in");
        INFO.put("elytra", "Shows how much your elytra has left");
        INFO.put("deaths", "Counts your deaths this session");
        INFO.put("pearls", "Counts the ender pearls you carry");
        INFO.put("safewalk", "Stops you from walking off edges");
        INFO.put("parkour", "Jumps for you at the edge of a block");
        INFO.put("shield", "Colours an enemy's shield green when it can block, red when disabled");
        INFO.put("mobkills", "Counts the mobs you killed this session");
        INFO.put("gapples", "Counts the golden apples you carry");
        INFO.put("zoom", "Zooms in while you hold a key");
        INFO.put("worldtime", "Shows the time of day in the world");
        INFO.put("saturation", "Shows your hidden hunger reserve");
        INFO.put("nohurtcam", "Stops the camera shake when you get hurt");
        INFO.put("net_dnscache", "Remembers server addresses so joining is quicker");
        INFO.put("freecam", "Lets the camera fly away from your body");
        INFO.put("structurelocator", "Finds the nearest structure of a kind you pick");
        INFO.put("hitboxes", "Draws the hit boxes of players and mobs");
        INFO.put("nobob", "Stops the view from bobbing while you walk");
        INFO.put("bedcoords", "Shows where your bed is");
        INFO.put("pitchyaw", "Shows your exact view angles");
        INFO.put("net_nodelay", "Sends your actions to the server without waiting");
        INFO.put("memory", "Shows how much memory the game uses");
        INFO.put("hostilecount", "Counts hostile mobs near you");
        INFO.put("keystrokes", "Shows the keys and mouse buttons you press");
        INFO.put("distwalked", "Shows how far you travelled this session");
        INFO.put("killstreak", "Counts your kills without dying");
        INFO.put("tps", "Shows how smoothly the server runs");
        INFO.put("time", "Shows the real time of day");
        INFO.put("totems", "Counts the totems you carry");
        INFO.put("fpsboost_shadows", "Hides entity shadows for more FPS");
        INFO.put("session", "Shows how long you have been playing");
        INFO.put("invslots", "Shows how many inventory slots are free");
        INFO.put("fps", "Shows your frames per second");
        INFO.put("totempops", "Counts totem pops, yours and other players'");
        INFO.put("coords", "Shows your position");
        INFO.put("crystalcps", "Shows how many crystals you place per second");
        INFO.put("falldist", "Shows how far you are falling");
        INFO.put("macedamage", "Shows what your mace would hit for right now");
        INFO.put("crystaltracker", "Counts the end crystals you carry");
        INFO.put("chunk", "Shows your chunk and your place in it");
        INFO.put("autosprint", "Sprints for you whenever you walk forward");
        INFO.put("freelook", "Look around without turning your character");
        INFO.put("autorespawn", "Respawns you right after you die");
        INFO.put("itemglow", "Makes dropped items glow so you see them");
        INFO.put("crosshair", "Lets you design your own crosshair");
        INFO.put("antiafk", "Moves a little so you are not kicked for idling");
        INFO.put("lookat", "Names the block or mob you look at");
        INFO.put("fpsboost_graphics", "Switches to fast graphics for more FPS");
        INFO.put("autodrop", "Throws out the items you chose as soon as you pick them up");
        INFO.put("offhand", "Shows the item in your off hand");
        INFO.put("nearesthostile", "Shows the nearest hostile mob and the distance");
        INFO.put("waypoints", "Marks places you saved and shows the way");
        INFO.put("net_buffer", "Tunes the connection buffers for steadier ping");
        INFO.put("hotbartext", "Shows the item in your hand and how many");
        INFO.put("armor", "Shows your armor and how worn it is");
        INFO.put("autototem", "Puts a totem in your off hand when you need one");
        INFO.put("ping", "Shows your delay to the server");
        INFO.put("itemphysics", "Dropped items lie flat on the ground instead of spinning");
    }

    /** The line for a module, or null when there is none. */
    public static String of(String id) { return INFO.get(id); }

    private ModuleInfo() {}
}
