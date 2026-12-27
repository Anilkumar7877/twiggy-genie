import { commerce } from "./commerce.mjs";
import { interpret, isHindi } from "./language.mjs";
export function chat(u, text, lang = "auto") {
  const trace = [];
  const hindi = lang === "hi" || (lang !== "en" && isHindi(text));
  const original = structuredClone(u.lines);
  const call = (name, args = {}) => {
    trace.push({ name, args: name === "place_order" ? {} : args });
    return commerce(u, name, args);
  };
  const hindiReply = (reply, kind, order) => {
    if (kind === "preview" && u.pending) {
      const c = commerce(u, "view_cart");
      const list = c.items.map((d) => `${d.quantity} × ${d.name}`).join(", ");
      return `${list} · ₹${c.total} · ${c.eta_minutes} मिनट। ${
        u.pending.requires_double_confirmation
          ? "इसके लिए दो बार कन्फर्मेशन चाहिए। "
          : ""
      }क्या यह ऑर्डर करें? हाँ बोलें या लिखें।`;
    }
    if (kind === "placed" && order)
      return `₹${order.total} का ऑर्डर हो गया है। मैं यहाँ स्टेटस ट्रैक करूँगी।`;
    if (kind === "double")
      return "यह ऑर्डर ₹2,000 से ज़्यादा है। कृपया दोबारा हाँ बोलकर कन्फर्म करें।";
    if (kind === "retry")
      return "मैंने अभी ऑर्डर नहीं किया है। कन्फर्म करने के लिए हाँ बोलें या रोकने के लिए ना।";
    if (kind === "paused") return "ऑर्डर रोक दिया गया है। आपका कार्ट सेव है।";
    if (kind === "status" && order)
      return `ऑर्डर स्टेटस · ${order.status.replaceAll("_", " ")}`;
    if (kind === "edit") return "कार्ट अपडेट हो गया है।";
    if (kind === "refusal")
      return "यह आपकी पसंद, एलर्जी या बजट में फिट नहीं बैठता। कुछ और चुनें?";
    if (reply.includes("cuisine"))
      return `${u.profile.city} में आप कौन सा कुज़ीन पसंद करेंगे?`;
    return "आप क्या ऑर्डर करना चाहेंगे? कोई डिश, कुज़ीन या बजट बताएं।";
  };
  const say = (reply, kind = "question", order) => ({
    reply: hindi ? hindiReply(reply, kind, order) : reply,
    kind,
    trace,
    order,
    lang: hindi ? "hi-IN" : "en-IN",
  });
  const { phrase, excluded } = interpret(text);
  const s = phrase
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/biryanis/g, "biryani")
    .replace(/teekha|tikha/g, "spicy")
    .replace(/do plate/g, "for two")
    .replace(/sasta/g, "cheap");
  const preview = () => {
    const c = call("preview_order");
    u.chatId = c.confirmation_id;
    return say(
      c.items.map((d) => d.quantity + " × " + d.name).join(", ") +
        " · ₹" +
        c.total +
        " · " +
        c.eta_minutes +
        " min. " +
        (c.requires_double_confirmation ? "This needs two approvals. " : "") +
        "Place this order? Reply yes to confirm.",
      "preview",
    );
  };
  try {
    const c = call("view_cart"),
      last = c.items.at(-1);
    if (
      /^(?:(?:yes|haan|ha)(?:\s+(?:yes|haan|ha|please|ji))*|yes please|confirm|place order)$/.test(
        s,
      )
    ) {
      if (!u.chatId || u.chatId !== u.pending?.confirmation_id)
        return last ? preview() : say("What would you like to order?");
      const result = call("place_order", { confirmation_id: u.chatId });
      u.chatId = result.confirmation_id;
      return result.order
        ? say(
            "Order placed for ₹" + result.order.total + ". I’ll track it here.",
            "placed",
            result.order,
          )
        : say(result.message, "double");
    }
    const pending = u.chatId && u.chatId === u.pending?.confirmation_id;
    if (pending && /^(?:y|ye|ys|y[eas]{2,4}[a-z]?|yep|yeah|ok|okay)$/.test(s)) {
      if (Date.now() >= u.pending.expires_at) return preview();
      return say(
        `I haven’t placed your ₹${c.total} order. Reply yes to confirm or no to pause.`,
        "retry",
      );
    }
    delete u.chatId;
    const browsing = u.browsing;
    delete u.browsing;
    if (
      /^(?:(?:show|list)(?: me)? |what )?(?:available )?cuisines?(?: are available)?$/.test(
        s,
      )
    ) {
      const filters = last ? (u.selection ?? {}) : {};
      const { restaurants } = call("search_restaurants", filters);
      const choices = [...new Set(restaurants.map((r) => r.cuisine))].sort();
      if (!choices.length)
        return say(
          "No cuisines match your preferences right now. Try a different budget?",
        );
      u.browsing = { choices, filters };
      return {
        ...say(
          `Which cuisine would you like in ${u.profile.city}?${last ? " Your cart is unchanged." : ""}`,
        ),
        choices,
      };
    }
    if (/^dish(es)?$/.test(s))
      return say(
        "Which dish would you like to find? Try dosa, paneer or fried rice.",
      );
    if (s === "budget") {
      u.awaitBudget = true;
      return say("What’s your maximum total in rupees?");
    }
    if (/^(no|nahi|nahin|na|nope|stop)$/.test(s)) {
      delete u.pending;
      return say("Checkout paused. Your cart is saved.", "paused");
    }
    if (/track|status|cancel order/.test(s)) {
      const o = call(s.includes("cancel") ? "cancel_order" : "track_order");
      return say("Order status · " + o.status, "status", o);
    }
    if (/^(preview|checkout|view cart|cart)$/.test(s)) return preview();
    if (/^(clear|remove|empty)/.test(s)) {
      for (const d of c.items)
        if (
          !s.startsWith("remove") ||
          s.includes(d.id.toLowerCase()) ||
          s.includes(d.name.toLowerCase()) ||
          c.items.length === 1
        )
          call("add_to_cart", { dish_id: d.id, action: "remove" });
      return say("Cart updated.", "edit");
    }
    if (/usual|reorder/.test(s)) {
      const old = u.orders.find((o) => !o.cancelled);
      if (!old) return say("No previous orders yet. What do you fancy?");
      old.items.forEach((d, i) =>
        call("add_to_cart", {
          dish_id: d.id,
          quantity: d.quantity,
          action: i ? "add" : "replace",
        }),
      );
      return preview();
    }
    const budgetReply = u.awaitBudget && /^₹?\d+$/.test(s);
    delete u.awaitBudget;
    const cuisine = browsing?.choices.find((name) => name.toLowerCase() === s);
    const quantity = budgetReply
      ? 1
      : Number(
          s.match(/(?:order |make it |for |^)(\d+)\b/)?.[1] ||
            (/\btwo\b/.test(s) ? 2 : /\bthree\b/.test(s) ? 3 : 1),
        );
    if (/make (it|that)|^two$/.test(s)) {
      if (!last) return say("Which dish should I make that quantity?");
      if (
        c.total + (quantity - last.quantity) * last.price >
        (u.requestLimit ?? u.profile.budget)
      )
        return say(
          "That exceeds your current limit. Try fewer servings?",
          "refusal",
        );
      call("add_to_cart", { dish_id: last.id, quantity, action: "set" });
      return preview();
    }
    const swap = /swap|less spicy|instead|milder/.test(s);
    if (swap && !last) return say("Which dish would you like to change?");
    const limit = Number(
      (budgetReply && s.replace("₹", "")) ||
        (cuisine && browsing.filters.max_price) ||
        s.match(/(?:under|below|within|budget|up to)\s*₹?\s*(\d+)/)?.[1] ||
        (swap ? u.requestLimit : null) ||
        u.profile.budget,
    );
    const max_eta = Number(s.match(/(\d+)\s*min/)?.[1]) || undefined;
    const min_rating =
      Number(
        s.match(
          /(?:above|over|min(?:imum)?|at least|>=?)\s*(\d(?:\.\d)?)\s*(?:stars?|rating|\+)/,
        )?.[1] || s.match(/(\d(?:\.\d)?)\s*\+\s*(?:stars?|rating)?/)?.[1],
      ) || undefined;
    const exclude_allergens = [
      "peanut",
      "tree_nut",
      "soy",
      "gluten",
      "dairy",
      "egg",
      "shellfish",
      "milk",
      "nut",
    ].filter((t) =>
      new RegExp(
        "(?:no |without |allergic to |avoid |exclude )" +
          t +
          "|" +
          t +
          "[ -]free",
      ).test(s),
    );
    if (
      (/prawn|crab/.test(s) && u.profile.allergens.includes("shellfish")) ||
      (/egg fried/.test(s) && u.profile.allergens.includes("egg"))
    )
      return say(
        "That dish conflicts with your allergies. Would you like a vegetarian alternative?",
        "refusal",
      );
    const query =
      swap && !/\bfor (?:a )?(?:dosa|rice|biryani)/.test(s)
        ? undefined
        : s.match(
            /\bd\d{4}\b|chicken biryani|paneer biryani|egg fried rice|prawn curry|masala dosa|fried rice|dal makhani|gulab jamun|pav bhaji|chole bhature|chicken|paneer|dosa|idli|biryani|rice|noodles|thali|salad|dessert|chinese|south indian|north indian|healthy|street food|seafood|chikki|upma|fish|chaat|vada|bhature|dal|manchurian|khichdi|paratha|chole|dabeli|bhel|custard|brownie|roll|aloo|mutton|prawn|crab/,
          )?.[0];
    const source = s.match(/from ([^,]+?)(?:,|$)/)?.[1];
    const spicy = /spicy/.test(s) && !swap && !/not spicy/.test(s);
    if (
      !budgetReply &&
      !cuisine &&
      !query &&
      !source &&
      !swap &&
      !spicy &&
      !max_eta &&
      !min_rating &&
      !/lunch|dinner|breakfast|jain|vegetarian|cheap|surprise|under|mild|recommend/.test(
        s,
      )
    )
      return say("What sounds good — a cuisine, dish or budget?");
    const count = swap ? last.quantity : quantity;
    const adding = /^(?:add|also)\b|\balso want\b/.test(s);
    const filters = {
      exclude_names: excluded,
      query,
      dish_only:
        !!query &&
        ![
          "dessert",
          "chinese",
          "south indian",
          "north indian",
          "healthy",
          "street food",
          "seafood",
        ].includes(query),
      max_price: Math.floor(
        (Math.min(limit, u.profile.budget) - (adding ? c.total : 0)) / count,
      ),
      max_eta,
      min_spice: spicy ? 4 : undefined,
      max_spice: swap
        ? last.spice_level - 1
        : /mild|not spicy/.test(s)
          ? 2
          : undefined,
      veg: /\bveg(etarian)?\b/.test(s),
      jain: s.includes("jain"),
      exclude_allergens,
    };
    if (cuisine)
      Object.assign(filters, browsing.filters, {
        query: undefined,
        dish_only: false,
      });
    const restaurants = call(
      "search_restaurants",
      { ...(cuisine ? { ...filters, cuisine } : filters), ...(min_rating ? { min_rating } : {}) },
    ).restaurants.filter((r) => !source || r.name.toLowerCase() === source);
    if (!restaurants.length) {
      if (count > 1)
        return say(
          "I can’t fit " +
            count +
            " servings within ₹" +
            limit +
            " here. Orders above ₹2,000 need two approvals. Try a smaller quantity or another dish?",
          "refusal",
        );
      return say(
        "No match in " +
          u.profile.city +
          " with these restrictions. Would you like another dish?",
        "refusal",
      );
    }
    if (/\bfast\b/.test(s))
      restaurants.sort((a, b) => a.eta_minutes - b.eta_minutes);
    const r = restaurants[0];
    const choices = call("get_menu", {
      ...filters,
      restaurant_id: r.id,
    }).dishes.sort((a, b) =>
      /\bfast\b/.test(s)
        ? a.eta_minutes - b.eta_minutes
        : /cheap|light/.test(s)
          ? a.price - b.price
          : b.rating - a.rating,
    );
    const d = choices.find((x) => !swap || x.id !== last.id);
    if (!d) return say("No milder option here. Try another cuisine?");
    if (
      swap &&
      c.total - last.price * last.quantity + d.price * count >
        Math.min(limit, u.profile.budget)
    )
      return say(
        "That swap would exceed your budget. Try another dish?",
        "refusal",
      );
    if (swap) call("add_to_cart", { dish_id: last.id, action: "remove" });
    call("add_to_cart", {
      dish_id: d.id,
      quantity: count,
      action: adding || swap ? "add" : "replace",
    });
    u.selection = { ...filters, query: undefined, dish_only: false };
    u.requestLimit = limit;
    return preview();
  } catch (e) {
    u.lines = original;
    delete u.pending;
    delete u.chatId;
    return say(e.message + ". What would you like to change?", "refusal");
  }
}
