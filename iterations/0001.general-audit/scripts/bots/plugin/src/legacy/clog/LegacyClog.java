package clog;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.inventory.ItemStack;
import org.bukkit.potion.Potion;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.potion.PotionType;

/** PandaSpigot 1.8.8. */
public final class LegacyClog extends ClogPlugin implements Compat {
    private static final Map<String, String> MATERIAL = new HashMap<String, String>();
    private static final Map<String, String> ENCH = new HashMap<String, String>();
    private static final Map<String, String> EFFECT = new HashMap<String, String>();
    private static final Map<String, String> POTION = new HashMap<String, String>();

    static {
        String[][] m = {
            {"wooden_sword", "WOOD_SWORD"}, {"golden_sword", "GOLD_SWORD"}, {"wooden_axe", "WOOD_AXE"}, {"golden_axe", "GOLD_AXE"},
            {"wooden_pickaxe", "WOOD_PICKAXE"}, {"golden_pickaxe", "GOLD_PICKAXE"}, {"wooden_shovel", "WOOD_SPADE"},
            {"stone_shovel", "STONE_SPADE"}, {"iron_shovel", "IRON_SPADE"}, {"diamond_shovel", "DIAMOND_SPADE"}, {"golden_shovel", "GOLD_SPADE"},
            {"snowball", "SNOW_BALL"}, {"golden_apple", "GOLDEN_APPLE"}, {"cooked_beef", "COOKED_BEEF"},
            {"golden_helmet", "GOLD_HELMET"}, {"golden_chestplate", "GOLD_CHESTPLATE"}, {"golden_leggings", "GOLD_LEGGINGS"}, {"golden_boots", "GOLD_BOOTS"},
            {"grass_block", "GRASS"}, {"oak_fence", "FENCE"}, {"oak_planks", "WOOD"}, {"water", "STATIONARY_WATER"}, {"lava", "STATIONARY_LAVA"},
            {"cobweb", "WEB"}, {"experience_bottle", "EXP_BOTTLE"}, {"tnt", "TNT"}, {"ender_pearl", "ENDER_PEARL"},
        };
        for (String[] e : m) MATERIAL.put(e[0], e[1]);
        String[][] en = {
            {"sharpness", "DAMAGE_ALL"}, {"smite", "DAMAGE_UNDEAD"}, {"bane_of_arthropods", "DAMAGE_ARTHROPODS"}, {"knockback", "KNOCKBACK"},
            {"fire_aspect", "FIRE_ASPECT"}, {"power", "ARROW_DAMAGE"}, {"punch", "ARROW_KNOCKBACK"}, {"flame", "ARROW_FIRE"},
            {"infinity", "ARROW_INFINITE"}, {"protection", "PROTECTION_ENVIRONMENTAL"}, {"fire_protection", "PROTECTION_FIRE"},
            {"feather_falling", "PROTECTION_FALL"}, {"blast_protection", "PROTECTION_EXPLOSIONS"}, {"projectile_protection", "PROTECTION_PROJECTILE"},
            {"unbreaking", "DURABILITY"}, {"thorns", "THORNS"}, {"depth_strider", "DEPTH_STRIDER"}, {"efficiency", "DIG_SPEED"},
        };
        for (String[] e : en) ENCH.put(e[0], e[1]);
        String[][] ef = {
            {"strength", "INCREASE_DAMAGE"}, {"weakness", "WEAKNESS"}, {"instant_damage", "HARM"}, {"instant_health", "HEAL"},
            {"regeneration", "REGENERATION"}, {"poison", "POISON"}, {"wither", "WITHER"}, {"speed", "SPEED"}, {"slowness", "SLOW"},
            {"jump_boost", "JUMP"}, {"resistance", "DAMAGE_RESISTANCE"}, {"fire_resistance", "FIRE_RESISTANCE"}, {"absorption", "ABSORPTION"},
            {"hunger", "HUNGER"}, {"blindness", "BLINDNESS"}, {"saturation", "SATURATION"}, {"haste", "FAST_DIGGING"},
            {"mining_fatigue", "SLOW_DIGGING"}, {"nausea", "CONFUSION"}, {"invisibility", "INVISIBILITY"}, {"water_breathing", "WATER_BREATHING"},
            {"night_vision", "NIGHT_VISION"}, {"health_boost", "HEALTH_BOOST"},
        };
        for (String[] e : ef) EFFECT.put(e[0], e[1]);
        String[][] po = {
            {"strength", "STRENGTH"}, {"weakness", "WEAKNESS"}, {"instant_damage", "INSTANT_DAMAGE"}, {"instant_health", "INSTANT_HEAL"},
            {"regeneration", "REGEN"}, {"poison", "POISON"}, {"speed", "SPEED"}, {"slowness", "SLOWNESS"}, {"fire_resistance", "FIRE_RESISTANCE"},
            {"invisibility", "INVISIBILITY"}, {"night_vision", "NIGHT_VISION"}, {"water_breathing", "WATER_BREATHING"},
        };
        for (String[] e : po) POTION.put(e[0], e[1]);
    }

    @Override
    protected Compat compat() {
        return this;
    }

    @Override
    public Material material(String modernName) {
        String n = MATERIAL.get(modernName);
        if (n == null) n = modernName.toUpperCase(Locale.ROOT);
        Material m = Material.getMaterial(n);
        if (m == null) throw new IllegalArgumentException("material " + modernName);
        return m;
    }

    @Override
    public ItemStack item(String modernName, int amount) {
        return new ItemStack(material(modernName), amount);
    }

    @Override
    public void enchant(ItemStack stack, String modernKey, int level) {
        String n = ENCH.get(modernKey);
        Enchantment e = Enchantment.getByName(n == null ? modernKey.toUpperCase(Locale.ROOT) : n);
        if (e == null) throw new IllegalArgumentException("enchantment " + modernKey);
        stack.addUnsafeEnchantment(e, level);
    }

    @Override
    public ItemStack potion(String type, int level, boolean splash, boolean extended) {
        String n = POTION.get(type);
        Potion p = new Potion(PotionType.valueOf(n == null ? type.toUpperCase(Locale.ROOT) : n), level);
        p.setSplash(splash);
        if (extended) p.setHasExtendedDuration(true);
        return p.toItemStack(1);
    }

    @Override
    public PotionEffectType effect(String modernKey) {
        String n = EFFECT.get(modernKey);
        PotionEffectType t = PotionEffectType.getByName(n == null ? modernKey.toUpperCase(Locale.ROOT) : n);
        if (t == null) throw new IllegalArgumentException("effect " + modernKey);
        return t;
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void ladder(World w, int x, int y1, int y2, int z, String face) {
        byte data = face.equals("north") ? (byte) 2 : face.equals("south") ? (byte) 3 : face.equals("west") ? (byte) 4 : (byte) 5;
        for (int y = y1; y <= y2; y++) {
            Block b = w.getBlockAt(x, y, z);
            b.setType(Material.LADDER, false);
            b.setData(data, false);
        }
    }
}
