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
const devanagariDigits = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};
const devanagariWords = [
  [/मेक इट टू/g, "make it two"],
  [/मेक इट दो/g, "make it two"],
  [/मेक इट थ्री/g, "make it three"],
  [/मेक इट तीन/g, "make it three"],
  [/(?:कर|भेज|लगा|दे) दो/g, "please"],
  [/कम तीखा/g, "mild"],
  [/हाँ|हां/g, "haan"],
  [/नहीं|ना/g, "nahi"],
  [/तीखा|चटपटा|मसालेदार/g, "spicy"],
  [/पनीर/g, "paneer"],
  [/डोसा/g, "dosa"],
  [/बिरयानी/g, "biryani"],
  [/चावल|राइस/g, "rice"],
  [/चिकन/g, "chicken"],
  [/इडली/g, "idli"],
  [/जैन/g, "jain"],
  [/शाकाहारी/g, "vegetarian"],
  [/मिठाई|डेज़र्ट/g, "dessert"],
  [/जल्दी|फटाफट/g, "fast"],
  [/सस्ता/g, "cheap"],
  [/₹?\s*(\d+)\s*(?:के|से)?\s*(?:अंदर|कम|नीचे|तक|में)/g, "under $1"],
  [/अंदर|तक|अंडर/g, "under"],
  [/बिना/g, "without"],
  [/रुपीस|रुपये|रुपए/g, " "],
  [/आल्सो/g, "also"],
  [/ऑर्डर|आर्डर/g, "order"],
  [/मूंगफली/g, "peanut"],
  [/अंडा|अंडे/g, "egg"],
  [/दाल मखनी/g, "dal makhani"],
  [/दाल तड़का|दाल/g, "dal"],
  [/मशरूम/g, "mushroom"],
  [/आलू/g, "aloo"],
  [/पराठा/g, "paratha"],
  [/पाव भाजी/g, "pav bhaji"],
  [/छोले भटूरे/g, "chole bhature"],
  [/छोले/g, "chole"],
  [/गुलाब जामुन/g, "gulab jamun"],
  [/रसमलाई/g, "rasmalai"],
  [/खिचड़ी/g, "khichdi"],
  [/मंचूरियन/g, "manchurian"],
  [/नूडल्स/g, "noodles"],
  [/थाली/g, "thali"],
  [/उपमा/g, "upma"],
  [/वड़ा/g, "vada"],
  [/चाट/g, "chaat"],
  [/सलाद/g, "salad"],
  [/ब्राउनी/g, "brownie"],
  [/कस्टर्ड/g, "custard"],
  [/मटन/g, "mutton"],
  [/मछली/g, "fish"],
  [/एक/g, "one"],
  [/दो/g, "two"],
  [/तीन/g, "three"],
  [/चार/g, "four"],
  [/पांच|पाँच/g, "five"],
  [/सौ/g, "hundred"],
];
export function isHindi(text) {
  return (
    /[\u0900-\u097F]/.test(text) ||
    /\b(?:mujhe|mujhko|mere|mera|meri|bhai|chahiye|chaahiye|teekha|tikha|nahi|nahin|nhi|haan|ha|kuch|achha|accha|jaldi|fatafat|sasta|andar|bina|bagair|do plate|kar do|kardo|kitna|kahan|rupaye|rupaiye|moongfali|mungfali|shakahari|anda|ande|khana|mangao|bhejo|dena|mein|hai|aur|ek|do|teen|char|paanch|sau|na)\b/i.test(
      text,
    )
  );
}
export function interpret(text) {
  const excluded = [];
  let normalized = text.replace(/[०-९]/g, (d) => devanagariDigits[d]);
  for (const [pattern, replacement] of devanagariWords)
    normalized = normalized.replace(pattern, replacement);
  const phrase = normalized
    .toLowerCase()
    .replace(/\b(make it)\s+\1\b/g, "$1")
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
