import { z } from "zod";
import { randomUUID } from "node:crypto";
import rs from "./seed/twiggy_genie_v1/restaurants.json" with { type: "json" };
import ds from "./seed/twiggy_genie_v1/dishes.json" with { type: "json" };
const centers = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.487],
  Chennai: [13.083, 80.271],
  Pune: [18.52, 73.857],
};
const str = z.string().trim().min(1).max(160),
  num = z.number(),
  qty = num.int().min(1).max(100);
export const profile = z.object({
  city: z.enum(Object.keys(centers)),
  address: str.optional(),
  lat: num.min(-90).max(90).optional(),
  lng: num.min(-180).max(180).optional(),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(str).max(30).default([]),
  budget: num.positive().default(500),
});
const dish = z.object({
  id: str,
  name: str,
  restaurant_id: str,
  veg_type: str,
  jain_friendly: z.boolean(),
  spice_level: num,
  allergens: z.array(str),
  price: num,
  rating: num,
  prep_minutes: num,
  eta_minutes: num,
});
const restaurant = z.object({
  id: str,
  name: str,
  city: str,
  cuisine: str,
  rating: num,
  is_open: z.boolean(),
  eta_minutes: num,
  min_price: num,
});
const cart = {
  items: z.array(dish.extend({ quantity: qty })),
  total: num,
  eta_minutes: num,
};
const order = {
  ...cart,
  order_id: str,
  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  created_at: num,
};
const filters = {
  exclude_names: z.array(str).max(20).optional(),
  dish_only: z.boolean().optional(),
  query: str.optional(),
  max_price: num.optional(),
  max_eta: num.optional(),
  veg: z.boolean().optional(),
  min_spice: num.optional(),
  max_spice: num.optional(),
  exclude_allergens: z.array(str).optional(),
  jain: z.boolean().optional(),
};
export const specs = {
  search_restaurants: [
    "Open restaurants in profile city. Query matches restaurant, cuisine or dish. ETA and price are minima across matching eligible dishes.",
    { ...filters, cuisine: str.optional(), min_rating: num.optional() },
    { restaurants: z.array(restaurant) },
  ],
  get_menu: [
    "Eligible dishes only. ETA in minutes.",
    { restaurant_id: str, ...filters },
    { dishes: z.array(dish) },
  ],
  add_to_cart: [
    "Add by dish_id. Use set for absolute quantity, remove to delete, replace to start a new cart.",
    {
      dish_id: str,
      quantity: qty.default(1),
      action: z.enum(["add", "set", "remove", "replace"]).default("add"),
    },
    cart,
  ],
  view_cart: ["Current cart and profile", {}, { ...cart, profile }],
  preview_order: [
    "Show total to user and wait for explicit approval. Above 2000 ask twice.",
    {},
    {
      ...cart,
      confirmation_id: str,
      expires_at: num,
      requires_double_confirmation: z.boolean(),
    },
  ],
  place_order: [
    "Only after explicit approval. If another confirmation is requested ask again and use the new id.",
    { confirmation_id: str },
    {
      order: z.object(order).optional(),
      confirmation_id: str.optional(),
      message: str.optional(),
    },
  ],
  track_order: [
    "Track an order or latest order",
    { order_id: str.optional() },
    order,
  ],
  cancel_order: [
    "Cancel before preparation",
    { order_id: str.optional() },
    order,
  ],
};
const norm = (s) => s.toLowerCase().replace(/[ _-]/g, "").replace(/s$/, "");
export function safe(d, p) {
  if (
    (p.diet === "jain" && (!d.jain_friendly || d.veg_type !== "veg")) ||
    (p.diet === "veg" && d.veg_type !== "veg") ||
    (p.diet === "eggetarian" && d.veg_type === "nonveg")
  )
    return false;
  const tags = new Set(d.allergens.map(norm));
  for (const [pattern, tag] of [
    [/peanut/i, "peanut"],
    [/egg/i, "egg"],
    [/prawn|crab/i, "shellfish"],
    [/paneer|butter|makhani|rasmalai/i, "dairy"],
    [/fish/i, "fish"],
  ])
    if (pattern.test(d.name)) tags.add(tag);
  return !p.allergens.some((a) =>
    (
      ({
        nut: ["peanut", "treenut"],
        milk: ["dairy"],
        seafood: ["shellfish", "fish"],
        prawn: ["shellfish"],
        groundnut: ["peanut"],
        wheat: ["gluten"],
        soya: ["soy"],
      })[norm(a)] || [norm(a)]
    ).some((t) => tags.has(t)),
  );
}
export function status(o) {
  const elapsed = (Date.now() - o.created_at) / 1000;
  return {
    ...o,
    status: o.cancelled
      ? "CANCELLED"
      : elapsed < 15
        ? "PLACED"
        : elapsed < 30
          ? "ACCEPTED"
          : elapsed < 60
            ? "PREPARING"
            : elapsed < 90
              ? "OUT_FOR_DELIVERY"
              : "DELIVERED",
  };
}
export function commerce(u, name, input = {}) {
  if (!Object.hasOwn(specs, name)) throw Error("Unknown tool");
  const [, ins, out] = specs[name],
    a = z.object(ins).strict().parse(input),
    p = u.profile;
  const [lat, lng] = centers[p.city];
  function eta(d, r = rs.find((x) => x.id === d.restaurant_id)) {
    return (
      d.prep_minutes +
      Math.ceil(
        3 *
          111.2 *
          Math.hypot(
            r.lat - (p.lat ?? lat),
            (r.lng - (p.lng ?? lng)) * Math.cos((lat * Math.PI) / 180),
          ),
      )
    );
  }
  const open = (r) => r?.city === p.city && r.is_open;
  const match = (s) => s.toLowerCase().includes(a.query?.toLowerCase() || "");
  function menu(r) {
    return ds
      .filter(
        (d) =>
          d.restaurant_id === r.id &&
          safe(d, p) &&
          safe(d, {
            diet: a.jain ? "jain" : a.veg ? "veg" : "nonveg",
            allergens: a.exclude_allergens || [],
          }) &&
          d.price <= Math.min(p.budget, a.max_price ?? Infinity) &&
          eta(d, r) <= (a.max_eta ?? Infinity) &&
          d.spice_level >= (a.min_spice ?? 0) &&
          d.spice_level <= (a.max_spice ?? 5) &&
          !a.exclude_names?.some((term) =>
            d.name.toLowerCase().includes(term.toLowerCase()),
          ) &&
          match(
            (a.dish_only
              ? [d.name, d.id]
              : [r.name, r.cuisine, d.name, d.id]
            ).join(" "),
          ),
      )
      .map((d) => ({ ...d, eta_minutes: eta(d, r) }));
  }
  function summary(lines = u.lines) {
    const items = Object.entries(lines).map(([id, quantity]) => {
      const d = ds.find((x) => x.id === id);
      if (!d || !safe(d, p)) throw Error("Unknown dish or dietary restriction");
      if (!open(rs.find((r) => r.id === d.restaurant_id)))
        throw Error("Closed or outside delivery city");
      return { ...d, quantity, eta_minutes: eta(d) };
    });
    const total = items.reduce((s, d) => s + d.price * d.quantity, 0);
    if (total > p.budget)
      throw Error("Total ₹" + total + " exceeds budget ₹" + p.budget);
    return {
      items,
      total,
      eta_minutes: Math.max(0, ...items.map((d) => d.eta_minutes)),
    };
  }
  function run() {
    switch (name) {
      case "search_restaurants":
        return {
          restaurants: rs
            .filter(
              (r) =>
                open(r) &&
                r.rating >= (a.min_rating ?? 0) &&
                (!a.cuisine ||
                  r.cuisine.toLowerCase().includes(a.cuisine.toLowerCase())),
            )
            .flatMap((r) => {
              const m = menu(r);
              return m.length
                ? [
                    {
                      ...r,
                      min_price: Math.min(...m.map((d) => d.price)),
                      eta_minutes: Math.min(...m.map((d) => d.eta_minutes)),
                    },
                  ]
                : [];
            })
            .sort((x, y) => y.rating - x.rating),
        };
      case "get_menu": {
        const r = rs.find((x) => x.id === a.restaurant_id);
        if (!open(r)) throw Error("Closed or outside delivery city");
        return { dishes: menu(r) };
      }
      case "add_to_cart": {
        if (!ds.some((d) => d.id === a.dish_id)) throw Error("Unknown dish");
        const lines = a.action === "replace" ? {} : { ...u.lines };
        if (a.action === "remove") delete lines[a.dish_id];
        else
          lines[a.dish_id] = qty.parse(
            (a.action === "add" ? lines[a.dish_id] || 0 : 0) + a.quantity,
          );
        const result = summary(lines);
        u.lines = lines;
        delete u.pending;
        return result;
      }
      case "view_cart":
        return { ...summary(), profile: p };
      case "preview_order": {
        const c = summary();
        if (!c.total) throw Error("Cart is empty");
        u.pending = {
          confirmation_id: randomUUID(),
          expires_at: Date.now() + 300000,
          requires_double_confirmation: c.total > 2000,
        };
        return { ...c, ...u.pending };
      }
      case "place_order": {
        const t = u.pending;
        if (
          !t ||
          t.confirmation_id !== a.confirmation_id ||
          Date.now() >= t.expires_at
        )
          throw Error("Invalid or expired confirmation. Preview again.");
        const c = summary();
        if (t.requires_double_confirmation) {
          t.requires_double_confirmation = false;
          t.confirmation_id = randomUUID();
          return {
            confirmation_id: t.confirmation_id,
            message: "Above ₹2,000. Confirm ₹" + c.total + " again?",
          };
        }
        const o = { ...c, order_id: randomUUID(), created_at: Date.now() };
        u.orders.unshift(o);
        u.lines = {};
        delete u.pending;
        return { order: status(o) };
      }
      default: {
        const o = u.orders.find(
          (x) => !a.order_id || x.order_id === a.order_id,
        );
        if (!o) throw Error("Order not found");
        if (name === "cancel_order") {
          if (!["PLACED", "ACCEPTED"].includes(status(o).status))
            throw Error("Cancellation window closed");
          o.cancelled = true;
        }
        return status(o);
      }
    }
  }
  return z.object(out).parse(run());
}
