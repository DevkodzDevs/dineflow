/* ============================================================
   The seven website designs DineFlow can give a property, and how one is picked.

   In the app: the property's own data (website_public(slug): name, type, cuisines, menu,
   tables, rooms) goes through pickDesign(); the winner sets fonts, colours and the opening
   scene. Every section below the opening is the same code for all seven, so a menu, table
   or room changed in DineFlow shows on every design the same way.

   In this demo each design carries a sample property that suits it, and #rosso, #current …
   in the address switch between them.
   ============================================================ */
(() => {
const ph = '+91 90000 00000', mail = 'hello@example.com';
const now = () => new Date(Date.now() - 4 * 60e3).toISOString();
const T = (name, seats, area) => ({ name, seats, area });
const dish = (name, price, is_veg, description, image_url = null) => ({ name, price, is_veg, description, image_url, image_credit: null, from: null });

/* how a property is matched: words in its cuisines, name, tagline and menu sections */
const RULES = {
  rosso:   /ital|pizz|pasta|continental|europe|trattoria|lasagn/,
  current: /chin|noodle|asian|thai|japan|sushi|korea|momo|wok|ramen|dim ?sum|schezwan|hakka|burmese/,
  char:    /arab|shawarma|mandi|leban|turk|mediterr|mezze|kebab|alfaham|burger|fried chicken|fast ?food/,
  ember:   /grill|tandoor|bbq|barbe|mughl|north indian|punjab|steak|tikka|smoke|dhaba/,
  berry:   /ice ?cream|gelato|dessert|sundae|juice|shake|waffle|kulfi|falooda|creamery/,
  melt:    /caf[eé]|coffee|bakery|bake|cake|patisser|tea|brew|kaapi|bistro|donut|roaster/,
  agni:    /chettinad|south indian|kerala|andhra|tamil|biryani|meals|udupi|tiffin|thali|karaikudi|seafood|veg/
};
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
function pickDesign(d) {
  const score = {}, why = {};
  const add = (id, w, word) => { score[id] = (score[id] || 0) + w; (why[id] = why[id] || []).includes(word) || why[id].push(word); };
  const test = (text, w) => { const t = String(text || '').toLowerCase(); for (const id in RULES) { const m = t.match(RULES[id]); if (m) add(id, w, text); } };
  (d.cuisines || []).forEach(c => test(c, 3));
  test(d.name, 2); test(d.tagline, 2);
  (d.menu || []).forEach(c => test(c.name, 1));
  const ids = Object.keys(score);
  if (!ids.length) { const id = d.type === 'restaurant' ? 'agni' : 'ember'; return { id, why: [d.type === 'restaurant' ? 'a restaurant with no cuisine set' : 'a ' + d.type + ' with no cuisine set'] }; }
  const top = Math.max(...ids.map(i => score[i]));
  const tied = ids.filter(i => score[i] === top).sort();
  const id = tied[hash(d.slug) % tied.length];
  return { id, why: why[id].slice(0, 3) };
}

/* ---------- the seven ---------- */
const DESIGNS = {
  agni: {
    label: 'Agni', fits: 'South Indian, Chettinad, Kerala, meals, biryani', ref: 'big word behind the dish, colour per chapter',
    fonts: 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,200..800&family=Geist:wght@300..700&family=Geist+Mono:wght@400;500&family=Instrument+Serif:ital@0;1&display=swap',
    font: { disp: '"Bricolage Grotesque",system-ui,sans-serif', body: 'Geist,system-ui,sans-serif', em: '"Instrument Serif",Georgia,serif', mono: '"Geist Mono",ui-monospace,monospace' },
    type: { w: 700, tt: 'none', ls: '-.035em', lh: '.92', st: '85%', emSt: 'italic', emW: 400, axes: { wght: [800, 240], wdth: [75, 100] } },
    shape: { rad: '22px', btn: '999px' },
    pal: {
      base:   { bg: '#120b07', fg: '#f4eadb', mu: '#b6a893', ac: '#e8b46a', ai: '#140d08', ln: 'rgba(244,234,219,.12)' },
      band:   { bg: '#e2572b', fg: '#1a0c06' },
      sig:    { bg: '#f1e8d8', fg: '#1d130c', mu: '#5f4c3e', ac: '#b3431c', ai: '#f6ecdc', ln: 'rgba(29,19,12,.14)' },
      menu:   { bg: '#0a0807', fg: '#f4eadb', mu: '#b6a893', ac: '#e8b46a', ai: '#140d08', ln: 'rgba(244,234,219,.12)' },
      tables: { bg: '#0c2016', fg: '#f4eadb', mu: '#a9bfae', ac: '#e8b46a', ai: '#140d08', ln: 'rgba(244,234,219,.16)' },
      rooms:  { bg: '#e4d3b8', fg: '#1d130c', mu: '#6e5a4b', ac: '#b3431c', ai: '#f6ecdc', ln: 'rgba(29,19,12,.14)' },
      foot:   { bg: '#070504', fg: '#f4eadb', mu: '#b6a893', ac: '#e8b46a', ai: '#140d08', ln: 'rgba(244,234,219,.12)' }
    },
    data: {
      slug: 'ilai-agni', name: 'Ilai & Agni', type: 'resort', demo: true,
      tagline: 'Chettinad kitchen · Courtyard rooms', headline: 'Born from fire. Served on a leaf.',
      about: 'Spices roasted at dawn, curries finished over coals, and rooms above the courtyard for when one meal is not enough.',
      cuisines: ['Chettinad', 'South Indian', 'Grill'], price_for_two: 900,
      address: '12 Kovil Street, near the old market', district: 'Karaikudi', pincode: '630001',
      opens_at: '12:00', closes_at: '23:00', check_in_time: '14:00', check_out_time: '11:00',
      menu: [
        { name: 'Starters', items: [dish('Pepper chicken skewers', 360, false, 'Pepper-marinated chicken and capsicum, straight off the grill.', 'img/skewers.webp'), dish('Kola urundai', 260, false, 'Minced mutton balls with fennel and roasted gram.'), dish('Kuzhi paniyaram', 180, true, 'Crisp outside, soft inside, with tomato chutney.'), dish('Vazhaipoo vadai', 170, true, 'Banana-flower fritters with shallots and curry leaf.'), dish('Nethili fry', 300, false, 'Anchovies in Chettinad masala, fried crisp.')] },
        { name: 'Curries', items: [dish('Kozhi chettinad', 340, false, 'Kalpasi, black pepper and curry leaf, finished in the kadai.', 'img/m1.webp'), dish('Mutton sukka', 440, false, 'Dry roast with shallots and coconut, off the open coals.', 'img/kadai.webp'), dish('Meen kuzhambu', 380, false, 'Tamarind fish curry, made the evening before so it settles.', 'img/bowl.webp'), dish('Kaalan milagu', 280, true, 'Mushrooms tossed with crushed pepper and onion.'), dish('Ennai kathirikai', 240, true, 'Baby brinjals stuffed and slow-cooked in sesame oil.')] },
        { name: 'Meals', items: [dish('Chettinad thali', 520, true, 'Eleven katoris, rice, appalam and payasam on one steel plate.', 'img/plate.webp'), dish('Banana-leaf meals', 280, true, 'Rice, sambar, rasam, two poriyals, kootu, vadai and appalam.', 'img/leaf.webp'), dish('Non-veg leaf meals', 380, false, 'The leaf meal with chicken curry and a fish fry.')] },
        { name: 'Breads & rice', items: [dish('Kal dosa', 90, true, 'Two soft dosas off the stone, with kurma.'), dish('Idiyappam', 80, true, 'String hoppers with coconut milk.'), dish('Parotta', 60, true, 'Layered and torn, two to a plate.'), dish('Seeraga samba biryani', 360, false, 'Short-grain rice, mutton and a raita on the side.')] },
        { name: 'Sweets & drinks', items: [dish('Paal paniyaram', 160, true, 'Rice dumplings soaked in sweet cardamom milk.'), dish('Elaneer payasam', 180, true, 'Tender coconut, chilled.'), dish('Filter coffee', 60, true, 'In a davara-tumbler, the way it should be.'), dish('Panakam', 80, true, 'Jaggery, dry ginger and cardamom cooler.')] }
      ],
      rooms: [
        { name: 'Pool villa', base_rate: 11000, capacity: 2, amenities: ['Plunge pool', 'Garden shower', 'AC'], photos: ['img/stay1.jpg'] },
        { name: 'Palm court room', base_rate: 7500, capacity: 3, amenities: ['Pool view', 'Breakfast', 'AC'], photos: ['img/stay2.jpg'] },
        { name: 'Heritage suite', base_rate: 16000, capacity: 4, amenities: ['Swing hall', 'Bathtub', 'Breakfast'], photos: ['img/stay3.jpg'] }
      ],
      tables: [T('T1', 2, 'Courtyard'), T('T2', 2, 'Courtyard'), T('T3', 4, 'Courtyard'), T('T4', 4, 'Courtyard'), T('T5', 6, 'Courtyard'), T('T6', 2, 'Hall'), T('T7', 4, 'Hall'), T('T8', 4, 'Hall'), T('T9', 8, 'Hall'), T('T10', 2, 'Terrace'), T('T11', 4, 'Terrace'), T('T12', 6, 'Terrace')]
    }
  },

  rosso: {
    label: 'Rosso', fits: 'Italian, pizza, pasta, continental', ref: 'tomato red and cream, serif capitals, the dish floats with its ingredients named',
    fonts: 'https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=Manrope:wght@400..700&family=DM+Mono:wght@400;500&display=swap',
    font: { disp: '"DM Serif Display",Georgia,serif', body: 'Manrope,system-ui,sans-serif', em: '"DM Serif Display",Georgia,serif', mono: '"DM Mono",ui-monospace,monospace' },
    type: { w: 400, tt: 'uppercase', ls: '0', lh: '.98', st: '100%', emSt: 'italic', emW: 400, axes: null },
    shape: { rad: '8px', btn: '999px' },
    pal: {
      base:   { bg: '#8c2a1f', fg: '#f6ecdc', mu: '#efc9b8', ac: '#f6ecdc', ai: '#8c2a1f', ln: 'rgba(246,236,220,.2)' },
      band:   { bg: '#f3e8d6', fg: '#8c2a1f' },
      sig:    { bg: '#f3e8d6', fg: '#4a1610', mu: '#7d5a4c', ac: '#a8322a', ai: '#f6ecdc', ln: 'rgba(74,22,16,.15)' },
      menu:   { bg: '#7a2219', fg: '#f6ecdc', mu: '#e7bfae', ac: '#f3e8d6', ai: '#7a2219', ln: 'rgba(246,236,220,.18)' },
      tables: { bg: '#f3e8d6', fg: '#4a1610', mu: '#7d5a4c', ac: '#a8322a', ai: '#f6ecdc', ln: 'rgba(74,22,16,.18)', cd: '#ead9c0' },
      rooms:  { bg: '#e9d8bf', fg: '#4a1610', mu: '#7d5a4c', ac: '#a8322a', ai: '#f6ecdc', ln: 'rgba(74,22,16,.15)' },
      foot:   { bg: '#5c1912', fg: '#f6ecdc', mu: '#e3b9a7', ac: '#f3e8d6', ai: '#5c1912', ln: 'rgba(246,236,220,.16)' }
    },
    data: {
      slug: 'rosso-trattoria', name: 'Rosso Trattoria', type: 'restaurant', demo: true,
      tagline: 'Wood-fired pizza · Fresh pasta', headline: 'Made by hand. Baked by fire.',
      about: 'Dough rested for two days, a wood oven at 450°, and pasta rolled every morning in the open kitchen.',
      cuisines: ['Italian', 'Pizza', 'Pasta'], price_for_two: 1400,
      address: '4 Beach Road, Besant Nagar', district: 'Chennai', pincode: '600090',
      opens_at: '12:00', closes_at: '23:30', check_in_time: null, check_out_time: null,
      menu: [
        { name: 'Pizza', items: [dish('Pizza basilico', 480, true, 'San Marzano tomato, fior di latte and a handful of basil.', 'img/rpizza.webp'), dish('Margherita classica', 420, true, 'Tomato, mozzarella, olive oil. The one to judge us by.', 'img/rmarg.webp'), dish('Diavola', 520, false, 'Spicy salami, chilli oil and smoked provola.'), dish('Funghi e tartufo', 560, true, 'Mushrooms, truffle cream and thyme.')] },
        { name: 'Pasta', items: [dish('Linguine ai frutti di mare', 620, false, 'Clams, prawns and squid with garlic, chilli and white wine.', 'img/rpasta.webp'), dish('Cacio e pepe', 440, true, 'Tonnarelli, pecorino and a lot of black pepper.'), dish('Penne arrabbiata', 380, true, 'Tomato, garlic and red chilli.'), dish('Lasagne al forno', 520, false, 'Slow-cooked ragù, béchamel and parmesan.')] },
        { name: 'Antipasti', items: [dish('Bruschetta', 280, true, 'Grilled bread, tomato, garlic and basil.'), dish('Burrata e pomodoro', 460, true, 'Burrata with heirloom tomatoes and olive oil.'), dish('Arancini', 320, true, 'Saffron risotto balls with a molten centre.')] },
        { name: 'Dolci', items: [dish('Tiramisù', 320, true, 'Made in the morning, set by the evening.'), dish('Panna cotta', 280, true, 'Vanilla cream with berry compote.'), dish('Affogato', 220, true, 'Vanilla gelato drowned in espresso.')] }
      ],
      rooms: [],
      tables: [T('S1', 2, 'Sala'), T('S2', 2, 'Sala'), T('S3', 4, 'Sala'), T('S4', 4, 'Sala'), T('S5', 6, 'Sala'), T('V1', 2, 'Veranda'), T('V2', 4, 'Veranda'), T('V3', 4, 'Veranda'), T('V4', 8, 'Veranda')],
      story: [
        { k: '02 — The ingredient ballet', h: 'A little bit of everything.', p: 'Five things on a pizza, each one picked for the job.' },
        { k: '03 — Our best', h: 'The masterpiece.', p: 'Linguine with the morning catch, finished in the pan at your table.' },
        { k: '04 — Tonight', h: 'Your table is waiting.', p: 'Pick a table below, or call and we hold one for you.' }
      ],
      spots: ['San Marzano tomato', 'Fresh basil', 'Garlic', 'Fior di latte']
    }
  },

  current: {
    label: 'Current', fits: 'Chinese, Indo-Chinese, noodles, pan-Asian', ref: 'cream paper over charcoal, red serif capitals, a sauce stream that flows into the bowl',
    fonts: 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Manrope:wght@400..800&family=DM+Mono:wght@400;500&display=swap',
    font: { disp: '"Playfair Display",Georgia,serif', body: 'Manrope,system-ui,sans-serif', em: '"Playfair Display",Georgia,serif', mono: '"DM Mono",ui-monospace,monospace' },
    type: { w: 500, tt: 'uppercase', ls: '.005em', lh: '1', st: '100%', emSt: 'italic', emW: 500, axes: { wght: [900, 420] } },
    shape: { rad: '6px', btn: '999px' },
    pal: {
      base:   { bg: '#f2ebdd', fg: '#2a1c17', mu: '#6f5f55', ac: '#a3221a', ai: '#f8f1e4', ln: 'rgba(42,28,23,.14)' },
      band:   { bg: '#a3221a', fg: '#f8f1e4' },
      sig:    { bg: '#1d1b1a', fg: '#f3ece0', mu: '#a79d92', ac: '#d23a2a', ai: '#f8f1e4', ln: 'rgba(243,236,224,.14)' },
      menu:   { bg: '#f2ebdd', fg: '#2a1c17', mu: '#6f5f55', ac: '#a3221a', ai: '#f8f1e4', ln: 'rgba(42,28,23,.14)' },
      tables: { bg: '#2a1512', fg: '#f3ece0', mu: '#c3aea4', ac: '#e04a33', ai: '#fff6ec', ln: 'rgba(243,236,224,.16)' },
      rooms:  { bg: '#e8dfcd', fg: '#2a1c17', mu: '#6f5f55', ac: '#a3221a', ai: '#f8f1e4', ln: 'rgba(42,28,23,.14)' },
      foot:   { bg: '#151312', fg: '#f3ece0', mu: '#a79d92', ac: '#e04a33', ai: '#fff6ec', ln: 'rgba(243,236,224,.13)' }
    },
    data: {
      slug: 'red-lantern-wok', name: 'Red Lantern Wok', type: 'restaurant', demo: true,
      tagline: 'Wok fire · Hand-pulled noodles', headline: 'A little heat. A big reaction.',
      about: 'Noodles pulled to order, sauces built in a wok that never cools, and a heat scale from gentle to brave.',
      cuisines: ['Indo-Chinese', 'Noodles', 'Pan-Asian'], price_for_two: 800,
      address: '27 Race Course Road', district: 'Coimbatore', pincode: '641018',
      opens_at: '12:00', closes_at: '23:00', check_in_time: null, check_out_time: null,
      menu: [
        { name: 'Noodles', items: [dish('Chilli garlic ramen', 380, false, 'Pork-free broth, chashu chicken, egg and enoki.', 'img/cbowl.webp'), dish('Wonton noodle soup', 340, false, 'Prawn wontons, egg noodles and greens.', 'img/cwonton.webp'), dish('Hakka noodles', 260, true, 'Wok-tossed with cabbage, carrot and spring onion.'), dish('Dan dan noodles', 320, false, 'Sesame, chilli oil and minced chicken.', 'img/cramen.webp')] },
        { name: 'Rice', items: [dish('Burnt garlic fried rice', 280, false, 'With crisp chicken and a sesame mayo drizzle.', 'img/crice.webp'), dish('Schezwan fried rice', 260, true, 'House schezwan, made every morning.'), dish('Thai basil rice', 300, true, 'Holy basil, bird\u2019s-eye chilli and garlic.')] },
        { name: 'Dim sum', items: [dish('Chicken dumplings in broth', 300, false, 'Six, with chilli oil on the side.', 'img/cdump.webp'), dish('Crystal veg dumplings', 260, true, 'Water chestnut, carrot and coriander.'), dish('Chilli chicken bao', 280, false, 'Soft buns, crisp chicken, pickled onion.')] },
        { name: 'Starters', items: [dish('Chilli paneer', 280, true, 'Dry or with gravy, your call.'), dish('Dragon chicken', 320, false, 'Cashew, dried chilli and honey glaze.'), dish('Honey chilli potato', 220, true, 'Crisp, sticky and sesame-topped.')] }
      ],
      rooms: [],
      tables: [T('A1', 2, 'Main floor'), T('A2', 2, 'Main floor'), T('A3', 4, 'Main floor'), T('A4', 4, 'Main floor'), T('A5', 6, 'Main floor'), T('B1', 4, 'Wok bar'), T('B2', 4, 'Wok bar'), T('B3', 8, 'Wok bar')],
      story: [
        { k: 'Draw the current', h: 'Flavour in motion.', p: 'Soy, chilli and garlic, built in a wok at full flame and poured straight over the noodles.' },
        { k: 'Finish with fire', h: 'Make your next bowl bold.', p: 'Pick a base, pick your heat. The kitchen does the rest in under ten minutes.' }
      ]
    }
  },

  ember: {
    label: 'Ember', fits: 'grill, tandoor, North Indian, kebab houses, resorts', ref: 'dark stone, coals and flame, thin serif capitals with a big ghost numeral',
    fonts: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300..700;1,300..700&family=Jost:wght@300..700&family=DM+Mono:wght@400;500&display=swap',
    font: { disp: '"Cormorant Garamond",Georgia,serif', body: 'Jost,system-ui,sans-serif', em: '"Cormorant Garamond",Georgia,serif', mono: '"DM Mono",ui-monospace,monospace' },
    type: { w: 500, tt: 'uppercase', ls: '.01em', lh: '.95', st: '100%', emSt: 'italic', emW: 400, axes: { wght: [600, 300] } },
    shape: { rad: '2px', btn: '2px' },
    pal: {
      base:   { bg: '#0e0c0b', fg: '#efe6d8', mu: '#a89c8c', ac: '#c9a46a', ai: '#120e0a', ln: 'rgba(239,230,216,.13)' },
      band:   { bg: '#c9a46a', fg: '#120e0a' },
      sig:    { bg: '#16120f', fg: '#efe6d8', mu: '#a89c8c', ac: '#c9a46a', ai: '#120e0a', ln: 'rgba(239,230,216,.12)' },
      menu:   { bg: '#0e0c0b', fg: '#efe6d8', mu: '#a89c8c', ac: '#c9a46a', ai: '#120e0a', ln: 'rgba(239,230,216,.12)' },
      tables: { bg: '#1b1410', fg: '#efe6d8', mu: '#b3a28e', ac: '#e0612b', ai: '#fff4ea', ln: 'rgba(239,230,216,.14)' },
      rooms:  { bg: '#e9e0d2', fg: '#1b1410', mu: '#6e6255', ac: '#8a5a2b', ai: '#f7efe3', ln: 'rgba(27,20,16,.14)' },
      foot:   { bg: '#090807', fg: '#efe6d8', mu: '#a89c8c', ac: '#c9a46a', ai: '#120e0a', ln: 'rgba(239,230,216,.12)' }
    },
    data: {
      slug: 'angaar-grill-stay', name: 'Angaar', type: 'resort', demo: true,
      tagline: 'Tandoor · Charcoal grill · Hill rooms', headline: 'Where fire becomes flavour.',
      about: 'A clay tandoor, a charcoal grill and three rooms in the trees. Dinner is cooked over coals you can watch from your table.',
      cuisines: ['North Indian', 'Tandoor', 'Grill'], price_for_two: 1600,
      address: 'Lake Road, near the boat house', district: 'Yercaud', pincode: '636601',
      opens_at: '12:30', closes_at: '23:00', check_in_time: '13:00', check_out_time: '11:00',
      menu: [
        { name: 'From the tandoor', items: [dish('Tandoori chicken', 420, false, 'Half bird, two-day marinade, finished over coal.', 'img/etandoor.webp'), dish('Angaar mixed grill', 890, false, 'Chicken, lamb chops, fish tikka and seekh, with naan.', 'img/egrill.webp'), dish('Malai tikka skewers', 380, false, 'Cream, cardamom and white pepper.', 'img/skewers.webp'), dish('Paneer tikka', 320, true, 'Smoked paneer with peppers and onion.')] },
        { name: 'Kebabs', items: [dish('Seekh kebab', 360, false, 'Minced lamb on the skewer, mint chutney.'), dish('Galouti', 420, false, 'Melt-soft, on a small ulta tawa paratha.'), dish('Hara bhara kebab', 260, true, 'Spinach, peas and green chilli.')] },
        { name: 'Curries', items: [dish('Dal makhani', 280, true, 'Black lentils, simmered overnight on the tandoor.'), dish('Butter chicken', 380, false, 'Tandoori chicken in tomato and butter.'), dish('Rogan josh', 460, false, 'Lamb in Kashmiri chilli and fennel.')] },
        { name: 'Breads', items: [dish('Butter naan', 70, true, 'Off the tandoor wall.'), dish('Garlic naan', 80, true, 'With coriander.'), dish('Lachha paratha', 80, true, 'Flaky and layered.')] },
        { name: 'Desserts', items: [dish('Phirni', 160, true, 'Rice pudding, set in clay.'), dish('Gulab jamun', 140, true, 'Two, warm.')] }
      ],
      rooms: [
        { name: 'Pool villa', base_rate: 14000, capacity: 2, amenities: ['Private pool', 'Fireplace', 'Breakfast'], photos: ['img/villa2.jpg'] },
        { name: 'Garden house', base_rate: 9500, capacity: 4, amenities: ['Pool view', 'Two bedrooms', 'Breakfast'], photos: ['img/villa1.jpg'] },
        { name: 'A-frame cabin', base_rate: 7000, capacity: 2, amenities: ['Plunge pool', 'Forest view', 'Heater'], photos: ['img/villa3.jpg'] }
      ],
      tables: [T('F1', 2, 'Fire pit'), T('F2', 4, 'Fire pit'), T('F3', 4, 'Fire pit'), T('F4', 6, 'Fire pit'), T('L1', 2, 'Lake deck'), T('L2', 2, 'Lake deck'), T('L3', 4, 'Lake deck'), T('L4', 8, 'Lake deck'), T('H1', 4, 'Hall'), T('H2', 6, 'Hall')],
      story: [
        { k: 'The spark', h: 'Where fire becomes flavour.', p: 'Charcoal lit at four, ready by seven. Nothing on this menu sees a gas flame.' },
        { k: 'The preparation', h: 'Marinated for two days.', p: 'Yoghurt, mustard oil and a spice mix we roast ourselves.' },
        { k: 'The perfect char', h: 'Three minutes over the coals.', p: 'Hot enough to blister, quick enough to stay soft inside.' },
        { k: 'A taste worth the wait', h: 'Served the moment it is ready.', p: 'Straight from the grill to the stone table by the fire pit.' }
      ]
    }
  },

  char: {
    label: 'Char', fits: 'Arabian, shawarma, mandi, Lebanese, burgers', ref: 'black, giant condensed words that the food breaks through, smoke and flame',
    fonts: 'https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wdth,wght@62..125,100..900&family=DM+Mono:wght@400;500&display=swap',
    font: { disp: 'Anton,Impact,sans-serif', body: 'Archivo,system-ui,sans-serif', em: 'Anton,Impact,sans-serif', mono: '"DM Mono",ui-monospace,monospace' },
    type: { w: 400, tt: 'uppercase', ls: '.005em', lh: '.9', st: '100%', emSt: 'normal', emW: 400, axes: null },
    shape: { rad: '0px', btn: '999px' },
    pal: {
      base:   { bg: '#0b0b0b', fg: '#f5f2ec', mu: '#9a958e', ac: '#e3a04a', ai: '#120c05', ln: 'rgba(245,242,236,.13)' },
      band:   { bg: '#f5f2ec', fg: '#0b0b0b' },
      sig:    { bg: '#151413', fg: '#f5f2ec', mu: '#9a958e', ac: '#e3a04a', ai: '#120c05', ln: 'rgba(245,242,236,.12)' },
      menu:   { bg: '#0b0b0b', fg: '#f5f2ec', mu: '#9a958e', ac: '#e3a04a', ai: '#120c05', ln: 'rgba(245,242,236,.12)' },
      tables: { bg: '#efe9de', fg: '#111', mu: '#5d574f', ac: '#c8461d', ai: '#fff', ln: 'rgba(17,17,17,.14)', cd: '#e2dacb' },
      rooms:  { bg: '#1a1817', fg: '#f5f2ec', mu: '#9a958e', ac: '#e3a04a', ai: '#120c05', ln: 'rgba(245,242,236,.12)' },
      foot:   { bg: '#050505', fg: '#f5f2ec', mu: '#9a958e', ac: '#e3a04a', ai: '#120c05', ln: 'rgba(245,242,236,.12)' }
    },
    data: {
      slug: 'al-noor-grill', name: 'Al Noor Grill', type: 'restaurant', demo: true,
      tagline: 'Shawarma · Mandi · Charcoal grill', headline: 'Marinate. Char. Serve.',
      about: 'Garlic toum made by hand, meat marinated overnight and a charcoal grill that runs until the last order.',
      cuisines: ['Arabian', 'Shawarma', 'Mandi', 'Grill'], price_for_two: 700,
      address: '9 Mavoor Road', district: 'Kozhikode', pincode: '673004',
      opens_at: '12:00', closes_at: '02:00', check_in_time: null, check_out_time: null,
      menu: [
        { name: 'From the grill', items: [dish('Shish tawook', 320, false, 'Chicken in yoghurt, garlic and lemon, off the coals.', 'img/askewer.webp'), dish('Mixed kebab board', 680, false, 'Kofta, tawook and lamb with fries and toum.', 'img/aboard.webp'), dish('Lamb kofta plate', 380, false, 'With bulgur, pickles and tahini.'), dish('Alfaham half', 300, false, 'Charcoal chicken, Arabian spice.')] },
        { name: 'Shawarma', items: [dish('Shawarma platter', 260, false, 'Sliced chicken, fries, pickles, garlic sauce.', 'img/aplatter.webp'), dish('Shawarma roll', 140, false, 'Khubz, chicken, toum and pickles.'), dish('Falafel roll', 120, true, 'Herbed falafel, tahini, salad.')] },
        { name: 'Mezze', items: [dish('Hummus', 180, true, 'Chickpeas, tahini, lemon, paprika oil.', 'img/ahummus.webp'), dish('Pita & mezze', 220, true, 'Warm pita, hummus, cucumber and tomato.', 'img/apita.webp'), dish('Mutabal', 190, true, 'Smoked aubergine and tahini.')] },
        { name: 'Mandi', items: [dish('Chicken mandi', 360, false, 'Smoked rice, slow-roasted chicken, tomato salsa.'), dish('Mutton mandi', 480, false, 'Falling off the bone.')] },
        { name: 'Drinks', items: [dish('Mint lime', 90, true, 'Blended with ice.'), dish('Sulaimani', 40, true, 'Black tea with lemon and spice.')] }
      ],
      rooms: [],
      tables: [T('1', 2, 'Ground floor'), T('2', 2, 'Ground floor'), T('3', 4, 'Ground floor'), T('4', 4, 'Ground floor'), T('5', 6, 'Ground floor'), T('M1', 4, 'Majlis'), T('M2', 6, 'Majlis'), T('M3', 8, 'Majlis')],
      story: [
        { k: 'Step 01', h: 'Marinate', p: 'Overnight, in yoghurt, garlic and seven spices.' },
        { k: 'Step 02', h: 'Char', p: 'Straight onto charcoal at full heat, turned by hand.' },
        { k: 'Step 03', h: 'Serve', p: 'On the board with toum, pickles and warm bread.' }
      ]
    }
  },

  berry: {
    label: 'Berry', fits: 'ice cream, desserts, shakes, juice bars', ref: 'blush pink that deepens to berry red, chunky lettering, a syrup ribbon and a fruit burst',
    fonts: 'https://fonts.googleapis.com/css2?family=Anton&family=Lilita+One&family=Chonburi&family=DM+Serif+Display:ital@0;1&family=Outfit:wght@300..700&display=swap',
    font: { disp: 'Chonburi,Georgia,serif', body: 'Outfit,system-ui,sans-serif', em: '"DM Serif Display",Georgia,serif', mono: 'Outfit,system-ui,sans-serif' },
    type: { w: 400, tt: 'uppercase', ls: '-.01em', lh: '.98', st: '100%', emSt: 'normal', emW: 400, axes: null },
    shape: { rad: '28px', btn: '999px' },
    pal: {
      base:   { bg: '#f7dcd6', fg: '#6e1a26', mu: '#9a5560', ac: '#b23a48', ai: '#fff5f2', ln: 'rgba(110,26,38,.15)' },
      band:   { bg: '#b23a48', fg: '#fff5f2' },
      sig:    { bg: '#fff3ef', fg: '#6e1a26', mu: '#9a5560', ac: '#b23a48', ai: '#fff5f2', ln: 'rgba(110,26,38,.13)' },
      menu:   { bg: '#8e2534', fg: '#fff1ee', mu: '#f0bfc3', ac: '#ffd1cf', ai: '#6e1a26', ln: 'rgba(255,241,238,.18)' },
      tables: { bg: '#f7dcd6', fg: '#6e1a26', mu: '#9a5560', ac: '#b23a48', ai: '#fff5f2', ln: 'rgba(110,26,38,.16)', cd: '#f1cdc6' },
      rooms:  { bg: '#fff3ef', fg: '#6e1a26', mu: '#9a5560', ac: '#b23a48', ai: '#fff5f2', ln: 'rgba(110,26,38,.13)' },
      foot:   { bg: '#5e1420', fg: '#fff1ee', mu: '#e9b0b6', ac: '#ffc9c6', ai: '#5e1420', ln: 'rgba(255,241,238,.15)' }
    },
    data: {
      slug: 'pink-scoop-creamery', name: 'Pink Scoop', type: 'restaurant', demo: true,
      tagline: 'Small-batch ice cream · Sundaes', headline: 'Love at first scoop.',
      about: 'Churned in small batches every morning with real fruit, Indian milk and no shortcuts.',
      cuisines: ['Ice cream', 'Desserts', 'Shakes'], price_for_two: 450,
      address: '100 Feet Road, Indiranagar', district: 'Bengaluru', pincode: '560038',
      opens_at: '11:00', closes_at: '23:30', check_in_time: null, check_out_time: null,
      menu: [
        { name: 'Scoops', items: [dish('Strawberry cream', 140, true, 'Fresh Mahabaleshwar strawberries folded into sweet cream.', 'img/bcone.webp'), dish('Berry sorbet bowl', 150, true, 'Dairy-free, bright and sharp.', 'img/bbowl.webp'), dish('Belgian chocolate', 160, true, '54% dark, almost black.'), dish('Alphonso mango', 160, true, 'In season, from April.')] },
        { name: 'Sundaes', items: [dish('Berry storm sundae', 320, true, 'Strawberry, raspberry ripple, waffle bowl and fudge.', 'img/bsundae.webp'), dish('Hot fudge brownie', 340, true, 'Brownie, vanilla, warm fudge and wafers.', 'img/bchoco.webp'), dish('Rainbow sundae', 300, true, 'Four scoops, one glass, a lot of colour.', 'img/bglass.webp')] },
        { name: 'Shakes', items: [dish('Strawberry shake', 220, true, 'Thick enough for a spoon.'), dish('Cold coffee', 200, true, 'With a scoop of vanilla.'), dish('Tender coconut shake', 230, true, 'Light and cold.')] },
        { name: 'Waffles', items: [dish('Berry waffle', 260, true, 'Crisp Belgian waffle, berries and cream.'), dish('Nutella waffle', 240, true, 'Warm and folded.')] }
      ],
      rooms: [],
      tables: [T('P1', 2, 'Parlour'), T('P2', 2, 'Parlour'), T('P3', 4, 'Parlour'), T('P4', 4, 'Parlour'), T('G1', 2, 'Garden'), T('G2', 4, 'Garden'), T('G3', 6, 'Garden')],
      story: [
        { k: 'The scoop', h: 'Churned this morning.', p: 'Real strawberries, sweet cream, nothing else.' },
        { k: 'Section 2', h: 'The berry storm.', p: 'Ripple, fruit and fudge, layered in a waffle bowl.' },
        { k: 'Section 3', h: 'The explosion.', p: 'Every flavour on the board, all at once.' }
      ]
    }
  },

  melt: {
    label: 'Melt', fits: 'cafés, coffee bars, bakeries, tea rooms', ref: 'butter yellow and cream with soft waves, a friendly round serif, ribbons of caramel and cream',
    fonts: 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,300..900,0..100,0..1;1,9..144,300..900,0..100,0..1&family=DM+Sans:opsz,wght@9..40,300..700&display=swap',
    font: { disp: 'Fraunces,Georgia,serif', body: '"DM Sans",system-ui,sans-serif', em: 'Fraunces,Georgia,serif', mono: '"DM Sans",system-ui,sans-serif' },
    type: { w: 600, tt: 'none', ls: '-.02em', lh: '1', st: '100%', emSt: 'italic', emW: 500, axes: { wght: [700, 340] } },
    shape: { rad: '30px', btn: '999px' },
    pal: {
      base:   { bg: '#f6e5b3', fg: '#3b2418', mu: '#7a5d46', ac: '#5b3423', ai: '#fbf4e4', ln: 'rgba(59,36,24,.14)' },
      band:   { bg: '#5b3423', fg: '#f6e5b3' },
      sig:    { bg: '#fbf4e4', fg: '#3b2418', mu: '#7a5d46', ac: '#c0703a', ai: '#fff8ee', ln: 'rgba(59,36,24,.12)' },
      menu:   { bg: '#5b3423', fg: '#fbf0dc', mu: '#dcc2a4', ac: '#f6e5b3', ai: '#3b2418', ln: 'rgba(251,240,220,.16)' },
      tables: { bg: '#f3d2c7', fg: '#3b2418', mu: '#7a5848', ac: '#5b3423', ai: '#fbf4e4', ln: 'rgba(59,36,24,.15)', cd: '#eec4b7' },
      rooms:  { bg: '#fbf4e4', fg: '#3b2418', mu: '#7a5d46', ac: '#c0703a', ai: '#fff8ee', ln: 'rgba(59,36,24,.12)' },
      foot:   { bg: '#3b2015', fg: '#fbf0dc', mu: '#d6bb9c', ac: '#f6e5b3', ai: '#3b2418', ln: 'rgba(251,240,220,.14)' }
    },
    data: {
      slug: 'fold-and-filter', name: 'Fold & Filter', type: 'restaurant', demo: true,
      tagline: 'Small-batch coffee · Bakes from our oven', headline: 'Good things brew slow.',
      about: 'Beans roasted every Monday, croissants laminated over three days, and a garden to sit in for as long as you like.',
      cuisines: ['Café', 'Coffee', 'Bakery'], price_for_two: 600,
      address: '18 Rue Romain Rolland, White Town', district: 'Puducherry', pincode: '605001',
      opens_at: '08:00', closes_at: '21:30', check_in_time: null, check_out_time: null,
      menu: [
        { name: 'Coffee', items: [dish('Iced Spanish latte', 220, true, 'Double shot over condensed milk and ice.', 'img/miced.webp'), dish('Cold brew tonic', 240, true, 'Eighteen-hour cold brew, tonic and orange.', 'img/mcold.webp'), dish('Filter kaapi', 90, true, 'Peaberry and chicory, frothed tall.'), dish('Cappuccino', 180, true, 'Single origin from Chikmagalur.')] },
        { name: 'Bakes', items: [dish('Coffee & croissant', 290, true, 'A long black and a butter croissant, the morning set.', 'img/mcup.webp'), dish('Pain au chocolat', 180, true, 'Two batons of dark chocolate.'), dish('Almond croissant', 200, true, 'Twice baked, frangipane inside.')] },
        { name: 'All-day breakfast', items: [dish('Shakshuka', 340, true, 'Eggs in spiced tomato, sourdough on the side.'), dish('Avocado toast', 320, true, 'Chilli flakes, lime, feta.'), dish('Chicken & waffles', 380, false, 'Buttermilk chicken, maple and chilli.')] },
        { name: 'Cakes', items: [dish('Burnt Basque cheesecake', 260, true, 'Dark top, soft middle.'), dish('Banana bread', 160, true, 'Toasted, with salted butter.')] }
      ],
      rooms: [],
      tables: [T('G1', 2, 'Garden'), T('G2', 2, 'Garden'), T('G3', 4, 'Garden'), T('G4', 4, 'Garden'), T('I1', 2, 'Inside'), T('I2', 4, 'Inside'), T('W1', 2, 'Window'), T('W2', 2, 'Window')],
      story: [
        { k: 'The flavour journey', h: 'The flavour journey', p: '' },
        { k: 'Cold and slow', h: 'The perfect pour', p: 'Brewed for eighteen hours, poured over clear ice.' },
        { k: 'Today', h: 'Meet your new favourite', p: '' }
      ],
      spots: ['Freshly roasted', 'House caramel', 'Pure milk']
    }
  }
};

const LIVE = window.LIVE || null;
/* shared sample fields: every property here uses the same placeholder contact details */
if (!LIVE) for (const id in DESIGNS) Object.assign(DESIGNS[id].data, {
  logo_url: null, rating: null, rating_count: null, phone: ph, email: mail, fssai_no: null, lat: null, lng: null,
  links: { instagram: 'https://instagram.com/', whatsapp: '90000 00000', google: 'https://maps.google.com/' },
  sections: ['about', 'menu', 'contact'], updated_at: now(), can: { order: true, reserve: true, queue: false, book: true },
  facilities: [], offers: [], reviews: []
});

/* A dish photo is either a cut-out (transparent, our sample library) or an ordinary photo with its own background —
   what a restaurant really uploads. image_cut says which; the scenes frame an ordinary photo per design (SX.pic). */
const PH = new Set(['aboard', 'ahummus', 'apita', 'aplatter', 'askewer', 'bbowl', 'bchoco', 'bcone', 'bglass', 'bowl', 'bsundae', 'cbowl', 'cdump', 'cramen', 'crice', 'cwonton', 'egrill', 'etandoor', 'kadai', 'leaf', 'm1', 'mcold', 'mcup', 'miced', 'plate', 'rmarg', 'rpasta', 'rpizza', 'skewers']);
const Q = new URLSearchParams(location.search), PLAIN = Q.get('photos') === 'plain', THIN = Q.get('thin') === '1';
if (!LIVE) for (const id in DESIGNS) {
  const dd = DESIGNS[id].data;
  dd.menu.forEach(c => c.items.forEach(m => {
    const k = (m.image_url || '').match(/^img\/([a-z0-9]+)\.webp$/i);
    m.image_cut = !!k;
    if (PLAIN && k && PH.has(k[1])) { m.image_url = 'img/ph/' + k[1] + '.jpg'; m.image_cut = false; }
  }));
  // demo of a property that has filled in little: one section, two dishes with photos, one very long name, no story
  if (THIN) {
    const withPic = dd.menu.flatMap(c => c.items).filter(m => m.image_url).slice(0, 2);
    if (withPic[0]) withPic[0] = Object.assign({}, withPic[0], { name: withPic[0].name + ' with house special masala gravy' });
    dd.menu = [{ name: dd.menu[0].name, items: [...withPic, ...dd.menu[0].items.filter(m => !m.image_url).slice(0, 2)] }];
    delete dd.story; delete dd.spots; dd.about = ''; dd.headline = '';
  }
}
window.PHOTO_MODE = PLAIN ? 'plain' : 'cut'; window.THIN = THIN;

/* which design to show: #name in the address (demo), else the one the data asks for */
const want = LIVE ? LIVE.design : (location.hash || '').slice(1);
const id = DESIGNS[want] ? want : LIVE ? pickDesign(window.DATA).id : 'agni';
const d = DESIGNS[id];
window.DESIGNS = DESIGNS; window.pickDesign = pickDesign;
window.DESIGN_ID = id; window.DESIGN = d; if (!LIVE) window.DATA = d.data;
document.documentElement.dataset.d = id;
const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = d.fonts; document.head.appendChild(l);
const R = document.documentElement.style;
R.setProperty('--disp', d.font.disp); R.setProperty('--sans', d.font.body); R.setProperty('--serif', d.font.em); R.setProperty('--mono', d.font.mono);
R.setProperty('--dw', d.type.w); R.setProperty('--dtt', d.type.tt); R.setProperty('--dls', d.type.ls); R.setProperty('--dlh', d.type.lh); R.setProperty('--dst', d.type.st);
R.setProperty('--emst', d.type.emSt); R.setProperty('--emw', d.type.emW);
R.setProperty('--rad', d.shape.rad); R.setProperty('--brad', d.shape.btn);
for (const k in d.pal.base) R.setProperty('--' + k, d.pal.base[k]);
R.setProperty('--bandbg', d.pal.band.bg); R.setProperty('--bandfg', d.pal.band.fg);
})();
