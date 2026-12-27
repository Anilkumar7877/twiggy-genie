const hundreds = {
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  chaar: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};
export function interpret(text) {
  const excluded = [];
  const phrase = text
    .toLowerCase()
    .replace(/\b(?:t[ie]+kh[iaey]+|chatpata|masaledar)\b/g, "spicy")
    .replace(/\b(?:cottage cheese|panir|paneer)\b/g, "paneer")
    .replace(
      /\b(?:i (?:do not|don't) want|do not add|don't add|do not include|don't include)\s+(?:any )?/g,
      "without ",
    )
    .replace(/\b(?:less than|up to|not more than|no more than)\b/g, "under")
    .replace(/\b(\w+) (?:sau|so|hundred)\b/g, (all, n) =>
      Number.isInteger(hundreds[n]) ? String(hundreds[n] * 100) : all,
    )
    .replace(/\b(?:tees|thirty) min/g, "30 min")
    .replace(/\b(?:bees|twenty) min/g, "20 min")
    .replace(/\b(?:rupaye|rupay|rupees|rupaiye|rs)\b/g, " ")
    .replace(/\s+/g, " ")
    .replace(
      /₹?(\d+) (?:ke |se )?(?:andar|kam|neeche|tak|mein|me)\b/g,
      "under $1",
    )
    .replace(
      /\b(?:kam (?:teekha|tikha|spicy)|(?:teekha|tikha|spicy) (?:nahi|nahin|mat))\b/g,
      "mild",
    )
    .replace(/\b(?:jaldi|fatafat|asap|quickly)\b/g, "fast")
    .replace(/\b(?:moongfali|mungfali|moongphali)\b/g, "peanut")
    .replace(/\b(?:anda|ande)\b/g, "egg")
    .replace(/\b(?:bina|bagair) (\w+)\b/g, "without $1")
    .replace(
      /\b(\w+) (?:nahi|nahin|nhi|mat|ke bina|se allergy)\b/g,
      "without $1",
    )
    .replace(
      /\b(?:no|without|avoid|exclude) (paneer|chicken|prawns?|fish|mutton|biryani|dosa|rice|potato)\b/g,
      (_, item) => {
        excluded.push(item.replace(/s$/, ""));
        return " ";
      },
    )
    .replace(/\b(?:shakahari|shaakahari|pure veg)\b/g, "vegetarian")
    .replace(/\b(?:do|two) (?:kar do|kardo)\b/g, "make it two")
    .replace(/\b(?:haan ji|haanji)\b/g, "haan")
    .trim();
  return { phrase, excluded };
}
