import {
  Wheat, Milk, Egg, Apple, Beef, Fish, Cookie, Coffee, CupSoda, Candy, Shirt, Footprints, Watch,
  Smartphone, Laptop, Tv, Fan, Sofa, Lamp, Bed, Baby, Car, Bike, Wrench, Sparkles, Droplets, Flame,
  Pizza, Cake, Package, Carrot, Gem, Speaker, Headphones, Zap, Utensils, Gamepad2, Puzzle, Battery,
  Hammer, PaintRoller, SprayCan, Leaf, IceCream, Nut, Popcorn, Soup, ShoppingBasket, Briefcase, Plug,
} from 'lucide-react-native';

// Ordered keyword -> icon rules. Used when a category has no image_url, so every card/sidebar row still shows an icon.
const RULES = [
  [/rice|grain|poha|millet|flour|atta|batter/i, Wheat], [/dal|pulse/i, Leaf],
  [/ghee|butter|oil|lubric/i, Droplets], [/spice|masala/i, Flame],
  [/chip|namkeen|snack/i, Popcorn], [/nut|trail/i, Nut], [/chocolate|sweet|candy/i, Candy],
  [/tea|coffee/i, Coffee], [/drink|juice|soda|beverage|water/i, CupSoda],
  [/cookie|biscuit/i, Cookie], [/milk|curd|dairy|yogurt/i, Milk], [/egg/i, Egg],
  [/fruit/i, Apple], [/vegetable|green|produce/i, Carrot],
  [/chicken|mutton|meat|keema/i, Beef], [/fish|sea|prawn|crab/i, Fish],
  [/detergent|dishwash|clean|household/i, SprayCan],
  [/shirt|wear|saree|kurta|top|jeans|ethnic|innerwear|dress/i, Shirt],
  [/footwear|sandal|slipper|shoe/i, Footprints], [/watch/i, Watch], [/jewel/i, Gem], [/bag|wallet/i, Briefcase],
  [/phone|mobile/i, Smartphone], [/charger|cable/i, Plug], [/ear|head/i, Headphones],
  [/laptop|computer|keyboard|mice|storage/i, Laptop], [/tv|television|theatre/i, Tv], [/speaker|audio/i, Speaker],
  [/fan|cooler/i, Fan], [/appliance|iron|heater/i, Zap],
  [/sofa|furniture|chair|table/i, Sofa], [/bed|mattress|bedsheet|pillow|blanket|curtain|bedding/i, Bed],
  [/lamp|light|decor|wall|plant/i, Lamp], [/cook|dinner|kitchen/i, Utensils],
  [/baby|diaper|feeding|infant|nursing|maternity/i, Baby], [/toy|game/i, Gamepad2], [/educational/i, Puzzle],
  [/pizza|burger|wrap|fast/i, Pizza], [/cake|pastr|bakery/i, Cake], [/ice cream|dessert/i, IceCream],
  [/meal|biryani|combo/i, Soup],
  [/car|seat|tyre|tire/i, Car], [/bike|helmet|riding/i, Bike], [/battery|batteries/i, Battery],
  [/plumb|repair|electric|carpent|servic/i, Wrench], [/paint/i, PaintRoller], [/hammer/i, Hammer],
  [/grocer|essential/i, ShoppingBasket], [/care|beauty/i, Sparkles],
];

export function getCategoryIcon(name = '') {
  for (const [re, Icon] of RULES) if (re.test(name)) return Icon;
  return Package;
}
