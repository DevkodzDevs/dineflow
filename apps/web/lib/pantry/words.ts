/**
 * What a kitchen here calls its things (2026-12-27, Smart Pantry). One line an item: the pantry's own name (the same one the
 * standard recipes use, packages/shared INGREDIENT_VOCAB) | Tamil | what else people say — Tanglish, Hindi, English, common
 * misspellings | the starting low-stock level in the item's own unit (blank = by its kind, `startLow`) | flags: `~` counted as
 * Full / Half / Empty, `=` never (it costs too much to guess), a number = days it keeps once it has come.
 * It is data for a list on a screen: loaded only with the Quick add sheet, and on the server for Madz.
 */
import { INGREDIENT_VOCAB, type IngredientCategory, type Unit } from "@dineflow/shared";

const LIST = `
Basmati rice|பாஸ்மதி அரிசி|basmati,basmathi,biryani rice,basmati chawal|10
Seeraga samba rice|சீரக சம்பா அரிசி|seeraga samba,jeeraga samba,jeera samba|10
Idli rice|இட்லி அரிசி|idly rice,idli arisi,idly arisi|10
Sona masuri rice|பொன்னி அரிசி|sona masoori,ponni rice,ponni,ponni arisi,boiled rice,raw rice,saapadu arisi,meals rice,pacharisi,puzhungal arisi|10
Urad dal|உளுந்து|ulundhu,ulundu,uluthu,ulutham paruppu,urad|3
Toor dal|துவரம் பருப்பு|thuvaram paruppu,tuvaram paruppu,thoor dal,tur dal,arhar dal,thuvarai|3
Moong dal|பாசிப் பருப்பு|paasi paruppu,pasi paruppu,mung dal,payatham paruppu|2
Chana dal|கடலைப் பருப்பு|kadalai paruppu,kadala paruppu,channa dal|2
Rajma|ராஜ்மா|kidney beans|1
Kabuli chana|வெள்ளை கொண்டைக்கடலை|kabuli channa,white channa,chickpeas,vella kondakadalai,chole|1
Black chana|கருப்பு கொண்டைக்கடலை|black channa,kondakadalai,karuppu kondakadalai,kala chana|1
Maida|மைதா|all purpose flour,maida flour,maida maavu|5
Atta|கோதுமை மாவு|wheat flour,godhumai maavu,gothumai mavu,chapati flour,chapathi maavu|5
Semolina (rava)|ரவை|rava,ravai,rawa,sooji,suji,semolina|2
Poha|அவல்|aval,beaten rice,flattened rice|1
Bread crumbs|பிரெட் தூள்|breadcrumbs,bread powder|1|~
Pasta (penne)|பென்னே பாஸ்தா|penne,penne pasta|1
Pasta (spaghetti)|ஸ்பகெட்டி|spaghetti,spagetti|1
Pasta (fettuccine)|ஃபெட்டுசினி|fettuccine,fettucine|1
Pasta (macaroni)|மக்ரோனி|macaroni,makroni|1
Lasagna sheets|லசான்யா|lasagna,lasagne|1
Noodles (hakka)|நூடுல்ஸ்|hakka noodles,chowmein noodles|2
Arborio rice|ஆர்போரியோ அரிசி|risotto rice,arborio|1
Oats|ஓட்ஸ்||1
Chicken (curry cut)|சிக்கன்|kozhi,kozhi kari,koli,curry cut chicken,chicken curry cut,broiler,kozhi iraichi|5|2
Chicken breast|சிக்கன் பிரெஸ்ட்|boneless chicken,chicken boneless,breast,boneless|3|2
Mutton (curry cut)|மட்டன்|aattu kari,aatukari,goat,aattu iraichi,lamb|3|2
Beef|பீஃப்|maattu kari,mattu kari|3|2
Chicken mince|சிக்கன் கீமா|chicken keema,chicken kheema|1|1
Mutton mince|மட்டன் கீமா|mutton keema,mutton kheema,kothu kari|1|1
Prawns|இறால்|prawn,eral,iral,yera,shrimp|2|1
Seer fish|வஞ்சிரம்|vanjaram,vanjiram,king fish,surmai,vanjaram meen|2|1
Crab|நண்டு|nandu|1|1
Fish fillet (basa)|பாசா மீன்|basa,basa fish,fish fillet|2|2
Squid|கணவாய்|kanavai,kadamba,calamari|1|1
Pomfret|வவ்வால் மீன்|vavval,vaaval,vavaal meen,pamplet|1|1
Paneer|பன்னீர்|panner,panir,cottage cheese|2|4
Curd|தயிர்|thayir,thayiru,dahi,yogurt,yoghurt|3|5
Butter|வெண்ணெய்|vennai,vennei,makkhan|1|30
Ghee|நெய்|nei,neyi,ney|1
Cheese (mozzarella)|மொசரெல்லா சீஸ்|mozzarella,mozarella,pizza cheese|1|14
Cheese (cheddar)|செடார் சீஸ்|cheddar,cheese slice,cheese slices|1|30
Cheese (parmesan)|பார்மேசான் சீஸ்|parmesan|0.5|30
Khoya|கோவா|khova,kova,mawa|0.5|5
Condensed milk|கண்டென்ஸ்டு மில்க்|milkmaid,mithai mate|1
Ice cream|ஐஸ்கிரீம்|icecream,vanilla ice cream|2|60
Eggs|முட்டை|egg,muttai,mutta,anda|60|14
Milk|பால்|paal,doodh,aavin|5|2
Fresh cream|கிரீம்|cream,amul cream,malai|1|7
Onion|வெங்காயம்|vengayam,venkayam,pyaz,kanda,periya vengayam,big onion|10|20
Small onion|சின்ன வெங்காயம்|chinna vengayam,sambar onion,shallots,shallot|3|20
Tomato|தக்காளி|thakkali,takkali,tamatar,tomatoes|8|5
Potato|உருளைக்கிழங்கு|urulai kilangu,urulaikizhangu,urulai,aloo,potatoes|5|25
Cauliflower|காலிஃபிளவர்|gobi,gobhi,cauli flower|2|4
Carrot|கேரட்|gajar,carrots|3|8
Beans|பீன்ஸ்|french beans,green beans|2|4
Capsicum|குடைமிளகாய்|kudaimilagai,kuda milagai,bell pepper,shimla mirch|1|6
Cabbage|முட்டைக்கோஸ்|muttaikose,muttai kose,muttakos,patta gobi|2|10
Spinach|பாலக் கீரை|palak,keerai,pasalai keerai|1|2
Mushroom|காளான்|kaalan,kalan,mushrooms|1|3
Green peas|பச்சைப் பட்டாணி|peas,pattani,pachai pattani,matar,mutter|1|5
Sweet corn|ஸ்வீட் கார்ன்|sweetcorn,corn,makka cholam|1|5
Cucumber|வெள்ளரிக்காய்|vellarikai,vellarikkai,kheera|2|5
Lettuce|லெட்டூஸ்|letuce|0.5|4
Bottle gourd|சுரைக்காய்|suraikai,surakkai,lauki|2|6
Brinjal|கத்திரிக்காய்|kathirikai,kathrikai,kathirikkai,baingan,eggplant|2|4
Drumstick|முருங்கைக்காய்|murungakkai,murungai,murungaikai|1|5
Okra|வெண்டைக்காய்|vendakkai,vendaikai,ladies finger,ladys finger,bhindi|2|3
Broccoli|ப்ரோக்கோலி|brocoli|0.5|4
Zucchini|சுக்கினி|zuchini|0.5|6
Spring onion|வெங்காயத்தாள்|spring onions,vengaya thaal|0.5|4
Celery|செலரி||0.3|6
Baby corn|பேபி கார்ன்|babycorn|0.5|5
Beetroot|பீட்ரூட்|beet root|2|12
Pumpkin|பூசணிக்காய்|poosanikai,parangikai,kaddu|2|15
Ginger|இஞ்சி|inji,adrak|1|15
Garlic|பூண்டு|poondu,pundu,lahsun|1|30
Green chilli|பச்சை மிளகாய்|pachai milagai,pacha milaga,green chillies,hari mirch|1|7
Coriander leaves|கொத்தமல்லி|kothamalli,kothamalli thalai,malli thalai,dhania patta,coriander,cilantro|0.5|~3
Mint leaves|புதினா|pudhina,pudina,mint|0.3|~3
Curry leaves|கறிவேப்பிலை|karuveppilai,kariveppilai,curry leaf,kadi patta|0.3|~4
Basil leaves|பேசில் இலை|basil|0.2|~3
Parsley|பார்ஸ்லி||0.2|~4
Raw banana|வாழைக்காய்|vazhakkai,vaazhakai,valakkai|2|5
Fenugreek leaves (methi)|வெந்தயக் கீரை|methi leaves,vendhaya keerai,methi|0.5|2
Coconut (grated)|தேங்காய் துருவல்|grated coconut,thengai thuruval,coconut,thengai,nariyal|2|2
Tamarind|புளி|puli,imli|1
Lemon|எலுமிச்சை|elumichai,lemons,lime,nimbu,elumichampazham|20|14
Tender coconut|இளநீர்|elaneer,ilaneer,tender coconuts|10|7
Sunflower oil|சூரியகாந்தி எண்ணெய்|sunflower,refined oil,sun flower oil,gold winner,cooking oil|10
Coconut oil|தேங்காய் எண்ணெய்|thengai ennai,thengaennai|2
Olive oil|ஆலிவ் எண்ணெய்|olive|1
Sesame oil|நல்லெண்ணெய்|nallennai,gingelly oil,gingely oil,til oil,nalla ennai|2
Coconut milk|தேங்காய் பால்|thengai paal|1|2
Vegetable stock|காய்கறி ஸ்டாக்|veg stock|1|2
Chicken stock|சிக்கன் ஸ்டாக்||1|2
Soy sauce|சோயா சாஸ்|soya sauce,soy|1|~
Vinegar|வினிகர்|vinigar|1|~
Tomato ketchup|தக்காளி சாஸ்|ketchup,tomato sauce|2|~
Chilli sauce|சில்லி சாஸ்|red chilli sauce,green chilli sauce|1|~
Schezwan sauce|செஸ்வான் சாஸ்|schezwan,szechuan sauce|1|~
Salt|உப்பு|uppu,namak,table salt,rock salt,kallu uppu|2000|~
Sugar|சர்க்கரை|sakkarai,sarkarai,cheeni,seeni|3000|~
Black pepper|மிளகு|milagu,pepper,kali mirch|200|~
Turmeric|மஞ்சள் தூள்|manjal,manjal thool,haldi,turmeric powder|200|~
Red chilli powder|மிளகாய் தூள்|milagai thool,chilli powder,chili powder,lal mirch|500|~
Coriander powder|மல்லித் தூள்|malli thool,dhania powder,mallithool|500|~
Cumin seeds|சீரகம்|seeragam,jeera,jeeragam,cumin|200|~
Mustard seeds|கடுகு|kadugu,mustard,rai|200|~
Garam masala|கரம் மசாலா||200|~
Biryani masala|பிரியாணி மசாலா|biriyani masala|200|~
Kashmiri chilli|காஷ்மீரி மிளகாய்|kashmiri chilli powder,kashmiri mirch|200|~
Cardamom|ஏலக்காய்|elakkai,elakai,elaichi|50|=
Cloves|கிராம்பு|krambu,kirambu,laung,clove|50|~
Cinnamon|பட்டை|pattai,dalchini|50|~
Bay leaf|பிரிஞ்சி இலை|brinji ilai,brinji,tej patta,bay leaves|30|~
Star anise|அன்னாசிப்பூ|annasi poo,star flower|30|~
Fennel seeds|சோம்பு|sombu,saunf,fennel|100|~
Fenugreek seeds|வெந்தயம்|vendhayam,venthayam,methi seeds|100|~
Asafoetida|பெருங்காயம்|perungayam,hing|50|~
Dry red chilli|காய்ந்த மிளகாய்|kaindha milagai,vara milagai,varamilagai,red chilli,dry chilli|300|~
Kasuri methi|கசூரி மேத்தி|kasoori methi|50|~
Chaat masala|சாட் மசாலா|chat masala|100|~
Sambar powder|சாம்பார் பொடி|sambar podi,sambar thool,sambhar powder|300|~
Rasam powder|ரசப் பொடி|rasam podi|200|~
Pav bhaji masala|பாவ் பாஜி மசாலா||100|~
Chicken 65 masala|சிக்கன் 65 மசாலா|65 masala|200|~
Chole masala|சோலே மசாலா|channa masala powder|100|~
Cornflour|சோள மாவு|corn flour,corn starch,chola maavu|500|~
Baking powder|பேக்கிங் பவுடர்||50|~
Baking soda|சமையல் சோடா|cooking soda,soda powder,aappa soda|50|~
Yeast|ஈஸ்ட்||50|~
Cocoa powder|கோகோ பவுடர்|coco powder|100|~
Cashew|முந்திரி|mundhiri,munthiri,kaju,cashews,cashew nuts|300|=
Almond|பாதாம்|badam,almonds|100|=
Raisins|திராட்சை (உலர்)|kismis,dry grapes,ular thiratchai|100|~
Pista|பிஸ்தா|pistachio|50|=
Saffron|குங்குமப்பூ|kungumapoo,kesar|2|=
Oregano|ஒரேகானோ||50|~
Chilli flakes|சில்லி ஃப்ளேக்ஸ்|chili flakes|50|~
Paprika|பாப்ரிகா||50|~
Sesame seeds|எள்|ellu,til|100|~
Basil seeds (sabja)|சப்ஜா விதை|sabja|50|~
Peanuts|வேர்க்கடலை|verkadalai,nilakadalai,groundnut,ground nuts,moongphali|500|~
Jaggery|வெல்லம்|vellam,gud,nattu sakkarai|500|~
Icing sugar|ஐசிங் சுகர்||200|~
Vanilla essence|வெனிலா எசென்ஸ்|vanilla|50|~
Coffee powder|காபி தூள்|coffee,kaapi thool,filter coffee powder,kapi podi|500|~
Tea leaves|டீ தூள்|tea powder,tea,theyilai,chai patti,tea thool|500|~
Instant coffee|இன்ஸ்டன்ட் காபி|bru,nescafe|100|~
Green tea|கிரீன் டீ||50|~
Malt drink powder|ஹார்லிக்ஸ்|horlicks,boost,bournvita|200|~
Rice flour|அரிசி மாவு|arisi maavu,arisi mavu|1
Besan (gram flour)|கடலை மாவு|besan,kadalai maavu,gram flour,kadala mavu|2
Vermicelli (semiya)|சேமியா|semiya,vermicelli,semia,sevai|1
Puffed rice (murmura)|பொரி|pori,murmura|0.5|~
Soya chunks|மீல் மேக்கர்|meal maker,soya|0.5
Burger bun|பர்கர் பன்|burger buns|10|3
Bread slice|பிரெட்|bread,sandwich bread,bread slices|20|3
Pav bun|பாவ் பன்|pav,pao|10|3
Pizza base|பீட்சா பேஸ்||10|5
Tortilla|டார்ட்டில்லா|tortillas|10|10
Papad|அப்பளம்|appalam,papadam|50|~
Pani puri shells|பானி பூரி|puri shells,golgappa|50|~
Noodles (instant)|மேகி|maggi,instant noodles|10
Oreo biscuits|ஓரியோ|oreo|10
Digestive biscuits|டைஜெஸ்டிவ் பிஸ்கட்||0.3|~
Chocolate|சாக்லேட்|dark chocolate,cooking chocolate|0.5
Honey|தேன்|then,shahad|0.5|~
Mayonnaise|மயோனைஸ்|mayo,mayonise|1|~
Pickle|ஊறுகாய்|oorugai,urukai,achar|1|~
Olives|ஆலிவ்|black olives|0.3|~
Jam|ஜாம்|mixed fruit jam|0.5|~
Sev|சேவ்|omapodi|0.5|~
Boondi|பூந்தி|boondhi|0.5|~
Papdi|பாப்டி||0.5|~
Cornflakes|கார்ன்ஃப்ளேக்ஸ்|corn flakes|0.5|~
Strawberry crush|ஸ்ட்ராபெர்ரி க்ரஷ்||0.5|~
Rose syrup|ரோஸ் சிரப்|roohafza,rose milk syrup|0.5|~
Chocolate syrup|சாக்லேட் சிரப்||0.5|~
Soda water|சோடா|soda,club soda|5
Feta cheese|ஃபெட்டா சீஸ்|feta|0.3|20
Cream cheese|கிரீம் சீஸ்||0.3|20
Chicken wings|சிக்கன் விங்ஸ்|wings|2|2
Mango pulp|மாம்பழக் கூழ்||1
Watermelon|தர்பூசணி|tharboosani,tarbooz,water melon|5|6
Banana|வாழைப்பழம்|vazhaipazham,vaazhapazham,kela,bananas|24|4
Apple|ஆப்பிள்|apples,seb|2|15
Pineapple|அன்னாசி|annasi,pine apple|2|5
Orange|ஆரஞ்சு|oranges,santra|2|10
Mosambi|சாத்துக்குடி|sathukudi,saathukudi,sweet lime,musambi|3|10
Grapes|திராட்சை|thiratchai,angoor|1|5
Papaya|பப்பாளி|pappali,papita|2|4
Mango|மாம்பழம்|mambazham,mangoes,aam|3|5
`.trim();

/** What a kitchen keeps that no recipe names: gas, water, packing, cleaning. */
const MORE = `
Drinking water bottle|தண்ணீர் பாட்டில்|water bottle,water bottles,bisleri,thanni bottle|24||pcs|beverage
Water can (20 l)|தண்ணீர் கேன்|water can,bubble top,can water|3||pcs|beverage
Cool drinks|கூல் டிரிங்க்ஸ்|soft drinks,cola,pepsi,coke,cooldrinks|24||pcs|beverage
Ice cubes|ஐஸ் கட்டி|ice|5|1|kg|other
LPG cylinder|கேஸ் சிலிண்டர்|gas cylinder,gas,cylinder,lpg|1||pcs|other
Charcoal|கரி|coal,adupu kari|5|~|kg|other
Banana leaf|வாழை இலை|vazhai ilai,vaazhai ilai,banana leaves,valai ilai|50|2|pcs|packaged
Parcel box|பார்சல் டப்பா|parcel boxes,container,containers,takeaway box,food container,parcel dabba|100||pcs|packaged
Parcel cover|பார்சல் கவர்|carry bag,carry bags,parcel bag,parcel covers,cover|100||pcs|packaged
Aluminium foil|அலுமினிய ஃபாயில்|foil,silver foil,silver paper|2|~|pcs|packaged
Paper cup|பேப்பர் கப்|paper cups,tea cup,disposable cup|100|~|pcs|packaged
Tissue paper|டிஷ்யூ பேப்பர்|tissue,tissues,napkin,napkins|10|~|pcs|packaged
Straw|ஸ்ட்ரா|straws|50|~|pcs|packaged
Toothpick|பல்குச்சி|tooth pick,toothpicks|2|~|pcs|packaged
Dish wash liquid|பாத்திரம் கழுவும் திரவம்|dishwash,dish wash,vim,vim liquid,dish soap|2|~|l|cleaning
Floor cleaner|தரை சுத்தம் செய்யும் திரவம்|phenyl,lizol,lysol,floor cleaning liquid|2|~|l|cleaning
Hand wash|ஹேண்ட் வாஷ்|handwash,hand soap,dettol|1|~|l|cleaning
Bleaching powder|பிளீச்சிங் பவுடர்|bleach|1|~|kg|cleaning
Scrubber|ஸ்க்ரப்பர்|scrub,scotch brite,steel scrubber|5|~|pcs|cleaning
Garbage bag|குப்பை கவர்|garbage bags,kuppai cover,bin bags,trash bags|20|~|pcs|cleaning
Gloves|கையுறை|hand gloves|20|~|pcs|cleaning
`.trim();

export type Known = { name: string; ta: string; also: string[]; unit: Unit; category: IngredientCategory; low: number; full: number; level: boolean; shelf: number | null };

/** a starting low-stock level for a kind of thing, when nothing better is known */
export const startLow = (unit: string, category?: string | null) =>
  unit === "g" ? 200 : unit === "ml" ? 500 : unit === "pcs" ? 10 : category === "seafood" || category === "dairy" ? 1 : category === "meat" ? 2 : unit === "l" ? 1 : category === "grocery" ? 2 : 1;

function read(row: string): Known | null {
  const [name, ta = "", also = "", low = "", flag = "", unit, category] = row.split("|");

  const v = INGREDIENT_VOCAB[name], more = UNIT_ONLY[name], u = (unit ?? v?.unit ?? more?.unit) as Unit | undefined;
  if (!u) return null;
  const c = (category ?? v?.category ?? more?.category ?? "other") as IngredientCategory, l = Number(low) || startLow(u, c), shelf = Number(flag.replace(/[~=]/g, "")) || null;
  return { name, ta, also: also ? also.split(",") : [], unit: u, category: c, low: l, full: l * 4, level: flag.includes("~"), shelf };
}
const UNIT_ONLY: Record<string, { unit: Unit; category: IngredientCategory }> = { "Small onion": { unit: "kg", category: "vegetable" } };

export const KNOWN: Known[] = [...LIST.split("\n"), ...MORE.split("\n")].map(read).filter((x): x is Known => !!x);
export const KNOWN_BY: Map<string, Known> = new Map(KNOWN.map((k) => [k.name.toLowerCase(), k]));

/** One word that names several things: Madz and the box ask which, unless the pantry keeps only one of them. */
export const WHICH: Record<string, string[]> = {
  rice: ["Sona masuri rice", "Basmati rice", "Idli rice", "Seeraga samba rice"], oil: ["Sunflower oil", "Sesame oil", "Coconut oil", "Olive oil"],
  dal: ["Toor dal", "Moong dal", "Chana dal", "Urad dal"], chicken: ["Chicken (curry cut)", "Chicken breast", "Chicken mince", "Chicken wings"], mutton: ["Mutton (curry cut)", "Mutton mince"],
  fish: ["Seer fish", "Fish fillet (basa)", "Pomfret"], cheese: ["Cheese (mozzarella)", "Cheese (cheddar)", "Cheese (parmesan)"], pasta: ["Pasta (penne)", "Pasta (macaroni)", "Pasta (spaghetti)"],
  noodles: ["Noodles (hakka)", "Noodles (instant)"], chilli: ["Green chilli", "Dry red chilli", "Red chilli powder"], channa: ["Kabuli chana", "Black chana", "Chana dal"],
};
/** …and how that word is said */
export const WHICH_SAID: Record<string, string> = {
  arisi: "rice", chawal: "rice", "அரிசி": "rice", "ரைஸ்": "rice", ennai: "oil", ennei: "oil", yennai: "oil", "எண்ணெய்": "oil", "ஆயில்": "oil", paruppu: "dal", daal: "dal", dhal: "dal", "பருப்பு": "dal", "சிக்கன்": "chicken", "மட்டன்": "mutton",
  meen: "fish", machli: "fish", "மீன்": "fish", "சீஸ்": "cheese", milagai: "chilli", milaga: "chilli", chillies: "chilli", chili: "chilli", mirchi: "chilli", "மிளகாய்": "chilli", chana: "channa", noodle: "noodles", "நூடுல்ஸ்": "noodles",
};
