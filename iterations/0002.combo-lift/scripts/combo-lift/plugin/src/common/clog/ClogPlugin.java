package clog;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Locale;

import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Creeper;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Item;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.entity.Skeleton;
import org.bukkit.entity.Zombie;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.PlayerInventory;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.util.Vector;

/**
 * Bot-harness helper for the combat audit (docs/audit-plan-combat-areas.md section 4). Driven over RCON with
 * "clog &lt;sub&gt; ...". Identical behaviour on PandaSpigot 1.8.8 and Selenium; only {@link Compat} differs.
 */
public abstract class ClogPlugin extends JavaPlugin {
    private Method logMethod;

    protected abstract Compat compat();

    @Override
    public void onEnable() {
        try {
            Class<?> c = Class.forName("com.moonlightpowered.selenium.debug.CombatLog");
            this.logMethod = c.getMethod("log", String.class, Object[].class);
        } catch (Throwable t) {
            getLogger().warning("CombatLog not found, marks go to the console only: " + t);
        }
    }

    private void log(String ev, Object... kv) {
        if (this.logMethod != null) {
            try {
                this.logMethod.invoke(null, ev, kv);
                return;
            } catch (Throwable ignored) {
            }
        }
        getLogger().info(ev + " " + Arrays.toString(kv));
    }

    private static String join(String[] a, int from) {
        StringBuilder sb = new StringBuilder();
        for (int i = from; i < a.length; i++) {
            if (i > from) sb.append(' ');
            sb.append(a[i]);
        }
        return sb.toString();
    }

    private Player player(String name) {
        Player p = Bukkit.getPlayerExact(name);
        if (p == null) throw new IllegalArgumentException("no player " + name);
        return p;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] a) {
        try {
            String r = run(a);
            sender.sendMessage("OK " + (r == null ? "" : r));
        } catch (Throwable t) {
            sender.sendMessage("ERR " + t);
            getLogger().warning("clog " + Arrays.toString(a) + ": " + t);
        }
        return true;
    }

    private String run(String[] a) {
        String sub = a[0].toLowerCase(Locale.ROOT);
        World w = Bukkit.getWorlds().get(0);
        if (sub.equals("mark")) {
            log("mark", "label", join(a, 1));
            return null;
        }
        if (sub.equals("ping")) {
            return "tick";
        }
        if (sub.equals("reset")) {
            // reset <player> <x> <y> <z> <yaw> <pitch>
            Player p = player(a[1]);
            p.setGameMode(GameMode.SURVIVAL);
            for (PotionEffect e : p.getActivePotionEffects()) p.removePotionEffect(e.getType());
            p.setFireTicks(0);
            p.setFallDistance(0);
            p.setMaxHealth(20.0D);
            p.setHealth(20.0D);
            p.setFoodLevel(20);
            p.setSaturation(5.0F);
            p.setExhaustion(0.0F);
            p.setNoDamageTicks(0);
            p.setLastDamage(0.0D);
            p.setSprinting(false);
            p.setSneaking(false);
            p.teleport(new Location(w, d(a[2]), d(a[3]), d(a[4]), f(a[5]), f(a[6])));
            p.setVelocity(new Vector(0, 0, 0));
            return null;
        }
        if (sub.equals("tp")) {
            Player p = player(a[1]);
            p.teleport(new Location(w, d(a[2]), d(a[3]), d(a[4]), f(a[5]), f(a[6])));
            return null;
        }
        if (sub.equals("clear")) {
            Player p = player(a[1]);
            p.getInventory().clear();
            p.getInventory().setArmorContents(new ItemStack[4]);
            p.getInventory().setHeldItemSlot(0);
            return null;
        }
        if (sub.equals("item")) {
            // item <player> <slot> <name> [amount] [ench:lvl ...]
            Player p = player(a[1]);
            int amount = a.length > 4 && !a[4].contains(":") ? Integer.parseInt(a[4]) : 1;
            ItemStack s = compat().item(a[3], amount);
            for (int i = 4; i < a.length; i++) {
                if (a[i].contains(":")) {
                    String[] kv = a[i].split(":");
                    compat().enchant(s, kv[0], Integer.parseInt(kv[1]));
                }
            }
            p.getInventory().setItem(Integer.parseInt(a[2]), s);
            p.updateInventory();
            return null;
        }
        if (sub.equals("potion")) {
            // potion <player> <slot> <splash|drink> <type> <level> [long]
            Player p = player(a[1]);
            ItemStack s = compat().potion(a[4], Integer.parseInt(a[5]), a[3].equals("splash"), a.length > 6 && a[6].equals("long"));
            p.getInventory().setItem(Integer.parseInt(a[2]), s);
            p.updateInventory();
            return null;
        }
        if (sub.equals("armor")) {
            // armor <player> <none|leather|chainmail|iron|golden|diamond> [ench:lvl ...]
            Player p = player(a[1]);
            PlayerInventory inv = p.getInventory();
            if (a[2].equals("none")) {
                inv.setArmorContents(new ItemStack[4]);
            } else {
                String[] pieces = {"boots", "leggings", "chestplate", "helmet"};
                ItemStack[] out = new ItemStack[4];
                for (int i = 0; i < 4; i++) {
                    out[i] = compat().item(a[2] + "_" + pieces[i], 1);
                    for (int j = 3; j < a.length; j++) {
                        String[] kv = a[j].split(":");
                        if (kv.length == 3) { // piece:enchant:level, e.g. boots:feather_falling:4
                            if (kv[0].equals(pieces[i])) compat().enchant(out[i], kv[1], Integer.parseInt(kv[2]));
                            continue;
                        }
                        compat().enchant(out[i], kv[0], Integer.parseInt(kv[1]));
                    }
                }
                inv.setArmorContents(out);
            }
            p.updateInventory();
            return null;
        }
        if (sub.equals("effect")) {
            // effect <player> <key> <amplifier> <ticks>   |  effect <player> clear
            Player p = player(a[1]);
            if (a[2].equals("clear")) {
                for (PotionEffect e : p.getActivePotionEffects()) p.removePotionEffect(e.getType());
                return null;
            }
            PotionEffectType t = compat().effect(a[2]);
            p.addPotionEffect(new PotionEffect(t, Integer.parseInt(a[4]), Integer.parseInt(a[3])), true);
            return null;
        }
        if (sub.equals("set")) {
            // set <player> <health|food|sat|exh|fire|maxndt> <value>
            Player p = player(a[1]);
            String k = a[2];
            if (k.equals("health")) p.setHealth(d(a[3]));
            else if (k.equals("food")) p.setFoodLevel(Integer.parseInt(a[3]));
            else if (k.equals("sat")) p.setSaturation(f(a[3]));
            else if (k.equals("exh")) p.setExhaustion(f(a[3]));
            else if (k.equals("fire")) p.setFireTicks(Integer.parseInt(a[3]));
            else if (k.equals("gamemode")) p.setGameMode(GameMode.valueOf(a[3].toUpperCase(Locale.ROOT)));
            else throw new IllegalArgumentException(k);
            return null;
        }
        if (sub.equals("clearents")) {
            int n = 0;
            for (Entity e : w.getEntities()) {
                if (e instanceof Projectile || e instanceof Item || (e instanceof LivingEntity && !(e instanceof Player))
                    || e.getType().name().equals("FISHING_HOOK") || e.getType().name().equals("FISHING_BOBBER")) {
                    e.remove();
                    n++;
                }
            }
            return String.valueOf(n);
        }
        if (sub.equals("spawn")) {
            // spawn <zombie|skeleton|creeper> x y z [weapon] [ench:lvl]
            Location l = new Location(w, d(a[2]), d(a[3]), d(a[4]));
            Entity e = w.spawnEntity(l, EntityType.valueOf(a[1].toUpperCase(Locale.ROOT)));
            if (e instanceof LivingEntity && a.length > 5) {
                ItemStack s = compat().item(a[5], 1);
                for (int i = 6; i < a.length; i++) {
                    String[] kv = a[i].split(":");
                    compat().enchant(s, kv[0], Integer.parseInt(kv[1]));
                }
                ((LivingEntity) e).getEquipment().setItemInHand(s);
            }
            return String.valueOf(e.getEntityId());
        }
        if (sub.equals("explode")) {
            // explode x y z power
            w.createExplosion(d(a[1]), d(a[2]), d(a[3]), f(a[4]), false, false);
            return null;
        }
        if (sub.equals("fill")) {
            // fill x1 y1 z1 x2 y2 z2 material
            Material m = compat().material(a[7]);
            int x1 = Math.min(i(a[1]), i(a[4])), x2 = Math.max(i(a[1]), i(a[4]));
            int y1 = Math.min(i(a[2]), i(a[5])), y2 = Math.max(i(a[2]), i(a[5]));
            int z1 = Math.min(i(a[3]), i(a[6])), z2 = Math.max(i(a[3]), i(a[6]));
            int n = 0;
            for (int x = x1; x <= x2; x++) for (int y = y1; y <= y2; y++) for (int z = z1; z <= z2; z++) {
                Block b = w.getBlockAt(x, y, z);
                b.setType(m, false);
                n++;
            }
            return String.valueOf(n);
        }
        if (sub.equals("ladder")) {
            // ladder x y1 y2 z face(north|south|east|west): ladder attached to a block on the given side
            ladder(w, i(a[1]), i(a[2]), i(a[3]), i(a[4]), a[5]);
            return null;
        }
        if (sub.equals("near")) {
            // near <player> <radius>: entities around a player (diagnostics)
            Player p = player(a[1]);
            double r = d(a[2]);
            StringBuilder sb = new StringBuilder();
            for (Entity e : p.getNearbyEntities(r, r, r)) {
                Location l = e.getLocation();
                sb.append(e.getType().name()).append('@').append(String.format("%.2f,%.2f,%.2f", l.getX(), l.getY(), l.getZ())).append(' ');
            }
            Vector v = p.getVelocity();
            return sb.toString() + "| vel=" + v;
        }
        if (sub.equals("state")) {
            Player p = player(a[1]);
            Location l = p.getLocation();
            return l.getX() + " " + l.getY() + " " + l.getZ() + " hp=" + p.getHealth() + " food=" + p.getFoodLevel();
        }
        throw new IllegalArgumentException("unknown sub " + sub);
    }

    protected abstract void ladder(World w, int x, int y1, int y2, int z, String face);

    private static int i(String s) {
        return (int) Math.floor(Double.parseDouble(s));
    }

    private static double d(String s) {
        return Double.parseDouble(s);
    }

    private static float f(String s) {
        return Float.parseFloat(s);
    }
}
