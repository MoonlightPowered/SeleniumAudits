package clog;

import org.bukkit.Material;
import org.bukkit.inventory.ItemStack;
import org.bukkit.potion.PotionEffectType;

/** Version-specific lookups. All names use modern (1.13+) lowercase keys; the legacy implementation maps them. */
public interface Compat {
    Material material(String modernName);

    ItemStack item(String modernName, int amount);

    void enchant(ItemStack stack, String modernKey, int level);

    /** type: modern potion effect key of the potion (strength, instant_damage, ...); level 1 or 2. */
    ItemStack potion(String type, int level, boolean splash, boolean extended);

    PotionEffectType effect(String modernKey);
}
