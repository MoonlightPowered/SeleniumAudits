package clog;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.block.data.type.Ladder;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.PotionMeta;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.potion.PotionType;

/** Selenium / Paper 26.3. */
public final class ModernClog extends ClogPlugin implements Compat {
    private static final Map<String, String> POTION = new HashMap<>();

    static {
        String[][] po = {
            {"strength", "strength"}, {"weakness", "weakness"}, {"instant_damage", "harming"}, {"instant_health", "healing"},
            {"regeneration", "regeneration"}, {"poison", "poison"}, {"speed", "swiftness"}, {"slowness", "slowness"},
            {"fire_resistance", "fire_resistance"}, {"invisibility", "invisibility"}, {"night_vision", "night_vision"},
            {"water_breathing", "water_breathing"},
        };
        for (String[] e : po) POTION.put(e[0], e[1]);
    }

    @Override
    protected Compat compat() {
        return this;
    }

    @Override
    public Material material(String modernName) {
        Material m = Material.matchMaterial(modernName);
        if (m == null) throw new IllegalArgumentException("material " + modernName);
        return m;
    }

    @Override
    public ItemStack item(String modernName, int amount) {
        return new ItemStack(material(modernName), amount);
    }

    @Override
    public void enchant(ItemStack stack, String modernKey, int level) {
        Enchantment e = Registry.ENCHANTMENT.get(NamespacedKey.minecraft(modernKey));
        if (e == null) throw new IllegalArgumentException("enchantment " + modernKey);
        stack.addUnsafeEnchantment(e, level);
    }

    @Override
    public ItemStack potion(String type, int level, boolean splash, boolean extended) {
        String base = POTION.getOrDefault(type, type);
        String key = level >= 2 ? "strong_" + base : extended ? "long_" + base : base;
        PotionType t = Registry.POTION.get(NamespacedKey.minecraft(key));
        if (t == null) throw new IllegalArgumentException("potion " + key);
        ItemStack s = new ItemStack(splash ? Material.SPLASH_POTION : Material.POTION);
        PotionMeta meta = (PotionMeta) s.getItemMeta();
        meta.setBasePotionType(t);
        s.setItemMeta(meta);
        return s;
    }

    @Override
    public PotionEffectType effect(String modernKey) {
        PotionEffectType t = Registry.EFFECT.get(NamespacedKey.minecraft(modernKey.toLowerCase(Locale.ROOT)));
        if (t == null) throw new IllegalArgumentException("effect " + modernKey);
        return t;
    }

    @Override
    protected void ladder(World w, int x, int y1, int y2, int z, String face) {
        for (int y = y1; y <= y2; y++) {
            Block b = w.getBlockAt(x, y, z);
            Ladder data = (Ladder) Material.LADDER.createBlockData();
            data.setFacing(BlockFace.valueOf(face.toUpperCase(Locale.ROOT)));
            b.setBlockData(data, false);
        }
    }
}
