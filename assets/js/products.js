/* =====================================================================
   NESSWA PRODUCTS  —  add, remove or edit products here.
   Each product is one { ... } block. Copy a block to add a new product.

   !!  PRICES: only the ₹9 and ₹13 sachets are real (printed on the packs).
   All other prices are SAMPLE prices, because the WooCommerce export had
   every price set to ₹1. Change each "price" to your real price before going live.

   id        short unique name, no spaces (used in the web address)
   name      product name
   cat       category: "Masalas", "Powders", "Pickles", "Tea & Coffee", "Ghee & Gravy"
   tag       small badge on the picture, like "Top Selling", or ""
   best      true = show in Top Selling on the home page
   stock     false = shows "Out of stock"
   short     one-line description (shown on the product page)
   desc      full description
   variants  pack sizes. Each one has: size, price (₹), mrp (₹ crossed-out price, 0 = none), image
   ===================================================================== */
window.NESSWA_PRODUCTS = [
  { id: "thennattu-mutton-masala", name: "Thennattu Mutton Masala", cat: "Masalas", tint: "#EACC33", tag: "Top Selling", best: true, stock: true,
    short: "Relish the authentic taste of traditional South Indian mutton curry with NESSWA Thennattu Mutton Masala. A perfectly blended mix of premium spices that brings out rich flavor, deep color, and the true essence of homemade mutton dishes.",
    desc: "NESSWA Thennattu Mutton Masala is crafted for mutton lovers who crave the traditional, flavorful, and spicy taste of native-style cooking. Made from handpicked spices such as coriander, cumin, fennel, pepper, and red chilli, this masala gives your curry a bold aroma and irresistible taste.\n\nWhether you’re preparing a Sunday feast or a quick weekday meal, this mix ensures your mutton curry turns out rich, aromatic, and full of authentic regional flavor — just like the traditional “Thennattu” style.\n\n✅ Authentic South Indian Flavor✅ Perfect Blend for Mutton Curries and Gravies✅ No Added Colors or Preservatives✅ Rich Aroma and Deep Taste✅ Hygienically Packed for Freshness\n\nBring home NESSWA Thennattu Mutton Masala and feel the ancient taste with every bite.",
    variants: [
      { size: "500g", price: 299, mrp: 0, image: "assets/img/products/n-500g-01.webp" }
    ] },
  { id: "tandoori-bbq-masala", name: "Tandoori / BBQ Masala", cat: "Masalas", tint: "#EA8F33", tag: "Top Selling", best: true, stock: true,
    short: "Give your grilled and roasted dishes a restaurant-style twist with NESSWA Tandoori / BBQ Masala. Crafted from a rich blend of premium spices, it delivers the perfect balance of smokiness, spice, and flavor — ideal for both veg and non-veg BBQ lovers.",
    desc: "NESSWA Tandoori / BBQ Masala brings the authentic taste of traditional tandoor cooking right into your kitchen. Made with a carefully balanced mix of aromatic Indian spices, this blend enhances the flavor, color, and aroma of your barbecue and roasted dishes.\n\nWhether you’re preparing chicken, paneer, or vegetables, this masala ensures a delicious smoky flavor and perfect texture every time. Use it as a marinade or dry rub for grilling, roasting, or frying — and enjoy the irresistible taste of homemade BBQ.\n\n✅ Authentic Tandoori Flavor✅ Perfect for Grilled, Roasted, and Fried Dishes✅ No Artificial Colors or Preservatives✅ Rich Aroma and Natural Spice Blend✅ Hygienically Packed for Freshness\n\nAdd the magic of NESSWA Tandoori / BBQ Masala to your kitchen and feel the ancient taste in every bite.",
    variants: [
      { size: "500g", price: 299, mrp: 0, image: "assets/img/products/n-500g-12.webp" }
    ] },
  { id: "punjabi-garam-masala", name: "Punjabi Garam Masala", cat: "Masalas", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "A rich, aromatic North Indian spice blend made from freshly roasted premium whole spices. Adds warm depth, robust flavour, and restaurant-style Punjabi richness to curries, sabzis, and tandoori dishes.",
    desc: "Bring home the rich, flavour-packed essence of North Indian cuisine with our Punjabi Garam Masala. Crafted from a blend of premium whole spices, this masala delivers the deep aroma, warm spice, and signature Punjabi richness that makes every curry taste restaurant-style.\n\n               Freshly roasted and ground to perfection, it adds an irresistible aroma and robust flavour to all your Punjabi gravies, sabzis, and tandoori dishes.",
    variants: [
      { size: "500g", price: 299, mrp: 0, image: "assets/img/products/n-500g-06.webp" }
    ] },
  { id: "yalpanam-curry-masala", name: "Yalpanam Curry Masala", cat: "Masalas", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "An authentic Jaffna-style spice blend made from perfectly roasted ingredients. Delivers deep colour, bold aroma, and fiery flavour with a signature smoky touch—ideal for both veg and non-veg curries.",
    desc: "Bring home the fiery, aromatic, and traditional flavours of Sri Lankan Jaffna cuisine with our Yalpanam Curry Masala. This authentic blend is crafted from roasted spices, giving your curries a deep colour, strong aroma, and rich, bold taste that Yalpanam-style dishes are known for.\n\n                 Whether you’re cooking veg or non-veg, this masala adds a signature smoky flavour and perfect heat that elevates every meal.",
    variants: [
      { size: "500g", price: 299, mrp: 0, image: "assets/img/products/n-pngcover-15.webp" }
    ] },
  { id: "village-chicken-masala", name: "Village Chicken Masala", cat: "Masalas", tint: "#33EA52", tag: "", best: false, stock: true,
    short: "A rustic, flavourful blend inspired by traditional village-style cooking. Made from handpicked spices, it adds smoky aroma, deep colour, and bold, spicy taste to chicken gravies, semi-gravy dishes, and roasts.",
    desc: "Bring home the authentic flavour of traditional village-style chicken curry with our Village Chicken Masala. Made using a handpicked blend of farm-fresh spices, this masala captures the bold, smoky, and earthy taste of countryside cooking.\n\nEach spoonful enhances your chicken with rich aroma, deep colour, and a deliciously spicy kick — just like the wholesome dishes cooked in rural kitchens over firewood. Perfect for chicken gravies, semi-gravy dishes, and roast preparations.",
    variants: [
      { size: "500g", price: 299, mrp: 0, image: "assets/img/products/n-500g-10.webp" }
    ] },
  { id: "mughal-biryani-masala", name: "Mughal Biryani Masala", cat: "Masalas", tint: "#EACC33", tag: "", best: false, stock: true,
    short: "A royal blend of whole spices inspired by authentic Mughlai cuisine. Adds rich aroma, luxurious flavour, and perfect balance of heat to make every biryani irresistibly fragrant and flavourful.",
    desc: "Experience the royal taste of authentic Mughlai biryani with our Mughal Biryani Masala. Crafted from an exotic blend of whole spices, this masala brings the luxurious aroma, rich flavour, and signature depth that defined the kitchens of the Mughals.\n\nEach spoonful elevates your biryani with a perfect balance of heat, fragrance, and royal richness — making every plate irresistibly flavourful.",
    variants: [
      { size: "500g", price: 299, mrp: 0, image: "assets/img/products/n-500g-11.webp" }
    ] },
  { id: "chilli-chicken-65-masala", name: "Chilli Chicken 65 Masala", cat: "Masalas", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "A fiery, aromatic blend that brings the bold, spicy flavour of South Indian Chicken 65 to your kitchen. Perfect for dry fry, semi-gravy, or restaurant-style preparations—adds vibrant colour, irresistible aroma, and delicious heat.",
    desc: "Create the perfect hot, crispy, and flavour-packed Chicken 65 at home with our Chilli Chicken 65 Masala. Expertly blended with fiery chillies, aromatic spices, and a hint of tang, this masala delivers the signature South Indian taste you love — bold, spicy, and utterly addictive.\n\nWhether you’re making a dry fry, semi-gravy, or restaurant-style 65, this blend ensures vibrant colour, mouthwatering aroma, and delicious heat in every bite.",
    variants: [
      { size: "50g", price: 45, mrp: 0, image: "assets/img/products/n-pngcover-01.webp" }
    ] },
  { id: "chicken-masala", name: "Chicken Masala", cat: "Masalas", tint: "#EA338F", tag: "", best: false, stock: true,
    short: "A rich, aromatic blend of roasted spices that adds deep flavour, vibrant colour, and irresistible aroma to chicken curries, semi-gravy, or dry dishes—bringing a restaurant-style taste to your home cooking.",
    desc: "Create delicious, aromatic chicken dishes at home with our expertly blended Chicken Masala. Made with a perfect mix of roasted spices, this masala adds deep flavour, rich colour, and a mouthwatering aroma to every curry. Whether it's gravy, semi-gravy, or a dry dish, this blend ensures a restaurant-style finish with a homely touch.",
    variants: [
      { size: "50g", price: 45, mrp: 0, image: "assets/img/products/n-pngcover-02.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-10.webp" }
    ] },
  { id: "fish-fry-masala", name: "Fish Fry Masala", cat: "Masalas", tint: "#33EACC", tag: "", best: false, stock: true,
    short: "A tangy, spicy, and aromatic blend that adds bold flavour, vibrant colour, and crisp texture to every fish fry. Perfect for shallow or deep frying—delivers juicy, flavour-packed results every time.",
    desc: "Give your fish the perfect coastal-style flavour with our Fish Fry Masala. This spicy, tangy, and aromatic blend is made to coat your fish evenly, delivering crisp texture, vibrant colour, and bold taste. Whether you shallow-fry or deep-fry, this masala ensures juicy, flavour-packed results every time.",
    variants: [
      { size: "50g", price: 45, mrp: 0, image: "assets/img/products/n-pngcover-05.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-08.webp" }
    ] },
  { id: "fish-gravy-masala", name: "Fish Gravy Masala", cat: "Masalas", tint: "#EA3352", tag: "", best: false, stock: true,
    short: "A traditional South Indian spice blend that adds perfect heat, aroma, and tanginess to fish curries. Creates rich, flavourful gravies ideal with rice or dosa—authentic taste in every serving.",
    desc: "Bring home the authentic taste of South Indian fish curry with our Fish Gravy Masala. Expertly crafted using traditional spices, this blend offers a perfect balance of heat, aroma, and tanginess, creating rich and flavourful gravies that pair beautifully with rice or dosa.",
    variants: [
      { size: "50g", price: 45, mrp: 0, image: "assets/img/products/n-pngcover-06.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-09.webp" }
    ] },
  { id: "garam-masala", name: "Garam Masala", cat: "Masalas", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "A rich, aromatic blend of slow-roasted whole spices. Adds warmth, depth, and irresistible flavour to curries, biryanis, gravies, and sabzis—bringing traditional Indian taste to every dish.",
    desc: "Experience the rich warmth of traditional Indian cooking with our Garam Masala. Made using premium whole spices that are slow-roasted and finely ground, this blend enhances curries, biryanis, gravies, and sabzis with irresistible aroma and royal flavour.",
    variants: [
      { size: "50g", price: 55, mrp: 0, image: "assets/img/products/n-pngcover-07.webp" },
      { size: "Sachet", price: 13, mrp: 0, image: "assets/img/products/n-10rspngcover-07.webp" }
    ] },
  { id: "mutton-masala", name: "Mutton Masala", cat: "Masalas", tint: "#EACC33", tag: "", best: false, stock: true,
    short: "A bold, aromatic spice blend crafted for rich-flavoured mutton dishes. Adds deep colour, intense aroma, and authentic taste to curries, chukka, and traditional gravies.",
    desc: "Craft bold, flavour-packed mutton dishes with our Mutton Masala. Specially made for strong-flavoured meats, this blend gives rich colour, intense aroma, and deep, authentic taste—perfect for mutton curry, chukka, and traditional gravies.",
    variants: [
      { size: "50g", price: 45, mrp: 0, image: "assets/img/products/n-pngcover-10.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-05.webp" }
    ] },
  { id: "biriyani-masala", name: "Biriyani Masala", cat: "Masalas", tint: "#3352EA", tag: "", best: false, stock: true,
    short: "A fragrant blend of premium spices like cloves, cinnamon, cardamom, and star anise. Adds rich aroma, balanced heat, and deep flavour to create authentic, restaurant-style dum biryani at home.",
    desc: "Make royal, aromatic biryani with our Biriyani Masala. Packed with premium spices like cloves, cinnamon, cardamom, and star anise, this blend infuses every layer of your biryani with rich fragrance, balanced heat, and deep flavour—just like traditional dum biryani.",
    variants: [
      { size: "Sachet", price: 13, mrp: 0, image: "assets/img/products/n-10rspngcover-12.webp" }
    ] },
  { id: "chicken-65-tandoori-masala", name: "Chicken 65 / Tandoori Masala", cat: "Masalas", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "A fiery, tangy, and aromatic blend perfect for Chicken 65, tandoori grills, BBQ, and tikka. Adds bold colour, smoky flavour, and irresistible aroma for restaurant-style crispiness at home.",
    desc: "Get the perfect restaurant-style crispiness and smoky flavour with our Chicken 65 / Tandoori Masala. This fiery, tangy, and aromatic spice mix is crafted for Chicken 65, tandoori grills, BBQ, and tikka dishes. It delivers bold colour, punchy taste, and irresistible aroma in every serving.",
    variants: [
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-11.webp" }
    ] },
  { id: "red-spicy-chilli-powder", name: "Red & Spicy Chilli Powder", cat: "Powders", tint: "#EA3352", tag: "Top Selling", best: true, stock: true,
    short: "Add a fiery touch to your dishes with NESSWA Red & Spicy Chilly Powder. Made from carefully selected premium red chillies, it gives your food a vibrant color, irresistible aroma, and perfect spiciness — just like traditional homemade masalas.",
    desc: "NESSWA Red & Spicy Chilly Powder is crafted to bring out the bold and authentic flavors of Indian cooking. Made from sun-dried, high-quality red chillies, this spice blend delivers an intense color, natural heat, and rich aroma that enhances any dish.\n\nPerfect for curries, marinades, chutneys, and everyday recipes, this powder ensures your food tastes as delicious as it looks. Every pack is hygienically processed and sealed to preserve its freshness and natural flavor.\n\n✅ Made from 100% Natural Red Chillies✅ No Artificial Colors or Preservatives✅ Rich Color and Aroma✅ Ideal for Everyday Cooking✅ Hygienically Packed for Freshness\n\nSpice up your meals with NESSWA and feel the ancient taste in every pinch.",
    variants: [
      { size: "500g", price: 249, mrp: 0, image: "assets/img/products/n-500g-03.webp" }
    ] },
  { id: "chettinadu-rasam-powder", name: "Chettinadu Rasam Powder", cat: "Powders", tint: "#EA3352", tag: "Top Selling", best: true, stock: true,
    short: "Experience the authentic taste of South India with NESSWA Chettinadu Rasam Powder. Made from premium-quality spices, this blend brings the traditional, tangy, and aromatic flavor of homemade rasam to your kitchen in minutes. Perfect for a comforting meal any day.",
    desc: "NESSWA Chettinadu Rasam Powder captures the true essence of Tamil Nadu’s traditional cuisine. Crafted with a perfect mix of handpicked spices like coriander, cumin, pepper, red chilli, and garlic, it offers a balance of flavor, aroma, and warmth that enhances every meal.\n\nThis rasam powder delivers the authentic Chettinadu-style taste, known for its spicy, tangy, and aromatic character — ideal for pairing with rice or as a light, soothing soup.\n\n✅ 100% Natural Ingredients✅ No Artificial Flavors or Preservatives✅ Hygienically Packed to Retain Freshness✅ Suitable for Daily Use\n\nBring home the traditional goodness with NESSWA and feel the ancient taste in every sip.",
    variants: [
      { size: "500g", price: 229, mrp: 0, image: "assets/img/products/n-500g-02.webp" }
    ] },
  { id: "kalyana-sambar-powder", name: "Kalyana Sambar Powder", cat: "Powders", tint: "#EA5233", tag: "", best: false, stock: true,
    short: "",
    desc: "Recreate the rich, aromatic taste of Tamil Nadu kalyana veetu sambar right at home with our Kalyana Sambar Powder. Crafted using a time-honored recipe, this blend captures the authentic flavour served at South Indian weddings—thick, fragrant, and irresistibly delicious.\n\nMade from premium lentils and hand-roasted spices, this powder gives your sambar a deep color, perfect consistency, and a festive aroma that brings every meal alive.",
    variants: [
      { size: "500g", price: 229, mrp: 0, image: "assets/img/products/n-500g-04.webp" }
    ] },
  { id: "ceylon-kuzhambu-chilli-powder", name: "Ceylon Kuzhambu Chilli Powder", cat: "Powders", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "A smooth, flavour-rich blend made from premium Ceylon chillies. Adds deep color, balanced heat, and a robust aroma to your kuzhambu, delivering a delicious, restaurant-style finish in every dish.",
    desc: "Experience the deep, robust flavour of traditional South Indian kuzhambu with our Ceylon Kuzhambu Chilli Powder. Made using premium Ceylon chillies known for their rich color, medium heat, and smooth flavour, this blend brings a perfect balance of spice and aroma to your daily cooking.\n\nThe powder is finely ground and slow-roasted to enhance the natural oils of the chillies, giving your kuzhambu a restaurant-style finish with irresistible taste.",
    variants: [
      { size: "500g", price: 249, mrp: 0, image: "assets/img/products/n-500g-05.webp" }
    ] },
  { id: "coriander-powder", name: "Coriander Powder", cat: "Powders", tint: "#EACC33", tag: "", best: false, stock: true,
    short: "",
    desc: "",
    variants: [
      { size: "500g", price: 179, mrp: 0, image: "assets/img/products/n-500g-09.webp" },
      { size: "50g", price: 25, mrp: 0, image: "assets/img/products/n-pngcover-04.webp" }
    ] },
  { id: "chilli-powder", name: "Chilli Powder", cat: "Powders", tint: "#EA3352", tag: "", best: false, stock: true,
    short: "A vibrant, flavour-packed chilli blend made from premium sun-dried red chillies. Adds natural heat, rich aroma, and brilliant color to everyday and festive dishes—pure, fresh, and full of spice.",
    desc: "Bring bold flavour and vibrant color to your cooking with our premium Chilli Powder. Made from carefully selected, sun-dried red chillies, this powder delivers natural heat, rich aroma, and brilliant redness—making every dish taste better and look more appetizing.\n\nWhether it’s daily meals or festive cooking, our chilli powder adds the perfect kick without compromising purity or quality.",
    variants: [
      { size: "50g", price: 35, mrp: 0, image: "assets/img/products/n-pngcover-03.webp" }
    ] },
  { id: "idli-chilli-powder", name: "Idli Chilli Powder", cat: "Powders", tint: "#33CCEA", tag: "", best: false, stock: true,
    short: "A flavourful South Indian blend made from roasted lentils, red chillies, sesame, garlic, and spices. Offers a nutty, spicy taste and rich aroma—perfect with idli, dosa, and hot ghee or gingelly oil.",
    desc: "Enjoy the authentic taste of South Indian homes with our Idli Chilli Powder, also known as Idli Podi or Gun Powder. Made from premium lentils, red chillies, sesame seeds, garlic, and aromatic spices, this powder delivers a nutty, spicy, and flavorful combination that transforms simple idlis and dosas into a delicious meal.\n\nFreshly roasted and ground, it gives a rich aroma and coarse texture that blends perfectly with hot ghee or gingelly oil.",
    variants: [
      { size: "50g", price: 40, mrp: 0, image: "assets/img/products/n-pngcover-08.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-06.webp" }
    ] },
  { id: "kulambu-chilli-powder", name: "Kulambu Chilli Powder", cat: "Powders", tint: "#33EA8F", tag: "", best: false, stock: true,
    short: "A perfectly balanced spice blend crafted for traditional Tamil-style kulambu. Adds rich colour, balanced heat, and authentic homemade flavour to both veg and non-veg gravies—deep, aromatic, and delicious.",
    desc: "Make every South Indian gravy burst with flavour using our Kulambu Chilli Powder. Specially crafted for traditional Tamil-style kulambu, this powder delivers the ideal balance of spice, colour, aroma, and thickness—giving your dishes that authentic homemade taste.\n\nMade from premium red chillies and a blend of handpicked spices, it enhances both vegetarian and non-vegetarian gravies with a deep, natural flavour.",
    variants: [
      { size: "50g", price: 35, mrp: 0, image: "assets/img/products/n-pngcover-09.webp" }
    ] },
  { id: "pepper-powder", name: "Pepper Powder", cat: "Powders", tint: "#5233EA", tag: "", best: false, stock: true,
    short: "A bold, aromatic spice made from freshly ground premium black peppercorns. Adds sharp heat, earthy flavour, and a refreshing kick to curries, soups, and everyday dishes—pure, strong, and naturally flavourful.",
    desc: "Add a burst of sharp, earthy flavour to your dishes with our premium Pepper Powder, made from high-quality black peppercorns. Freshly ground to preserve its natural oils, this powder delivers a strong aroma, spicy heat, and authentic taste—perfect for enhancing everyday cooking.\n\nA must-have spice for every kitchen, it elevates everything from curries to soups with its bold and refreshing kick.",
    variants: [
      { size: "50g", price: 79, mrp: 0, image: "assets/img/products/n-pngcover-11.webp" },
      { size: "Sachet", price: 13, mrp: 0, image: "assets/img/products/n-10rspngcover-04.webp" }
    ] },
  { id: "rasam-powder", name: "Rasam Powder", cat: "Powders", tint: "#CC33EA", tag: "", best: false, stock: true,
    short: "A perfectly balanced South Indian spice blend that brings tangy, spicy, and aromatic flavour to your rasam. Made from freshly roasted ingredients, it adds rich aroma, natural colour, and comforting homemade taste to every meal.",
    desc: "Bring home the traditional flavour of South Indian kitchens with our Rasam Powder, a perfectly balanced blend of spices crafted to deliver the classic tangy, spicy, and aromatic rasam your family will love. Made from freshly roasted ingredients, this powder gives your rasam a rich aroma, natural colour, and homely taste every time.\n\nJust a spoonful is enough to transform your meal with warmth and flavour.",
    variants: [
      { size: "50g", price: 35, mrp: 0, image: "assets/img/products/n-pngcover-12.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-03.webp" }
    ] },
  { id: "sambar-powder", name: "Sambar Powder", cat: "Powders", tint: "#EA5233", tag: "", best: false, stock: true,
    short: "A traditional South Indian blend of roasted lentils, spices, and sun-dried red chillies. Adds rich aroma, natural colour, and perfectly balanced flavour to your sambar—delicious, thick, and homestyle every time.",
    desc: "Enjoy the comforting, traditional taste of home-style sambar with our premium Sambar Powder. Made using a perfect blend of roasted lentils, aromatic spices, and sun-dried red chillies, this powder brings out the true South Indian flavour that pairs beautifully with idli, dosa, rice, and all your favourite tiffin dishes.\n\nWith its rich aroma, natural colour, and balanced taste, this sambar powder ensures your sambar turns out delicious, thick, and flavourful every time.",
    variants: [
      { size: "50g", price: 35, mrp: 0, image: "assets/img/products/n-pngcover-13.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-02.webp" }
    ] },
  { id: "turmeric-powder", name: "Turmeric Powder", cat: "Powders", tint: "#EACC33", tag: "", best: false, stock: true,
    short: "A 100% pure, finely ground blend made from premium sun-dried turmeric roots. Adds vibrant color, earthy aroma, and natural curcumin goodness to your everyday cooking—pure, fresh, and traditionally wholesome.",
    desc: "Bring home the goodness of 100% pure Turmeric Powder, made from high-quality, sun-dried turmeric roots. Known for its vibrant golden colour and earthy aroma, this powder enhances the flavour, colour, and health benefits of your everyday cooking.\n\nFinely ground and hygienically processed, it retains its natural curcumin content—giving you rich colour, authentic taste, and traditional purity in every spoon.",
    variants: [
      { size: "50g", price: 29, mrp: 0, image: "assets/img/products/n-pngcover-14.webp" }
    ] },
  { id: "yalpanam-curry-powder", name: "Yalpanam Curry Powder", cat: "Powders", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "A bold, aromatic Sri Lankan-style blend made from expertly roasted spices. Adds deep colour, rich aroma, and the signature fiery flavour of authentic Jaffna curries—perfect for both veg and non-veg dishes.",
    desc: "Experience the bold, aromatic taste of traditional Sri Lankan Jaffna cuisine with our Yalpanam Curry Powder. Crafted using a unique blend of roasted spices, this powder delivers the deep colour, rich aroma, and fiery flavour that Yalpanam-style curries are famous for.\n\nMade from premium ingredients and roasted to perfection, it adds an irresistible touch to both vegetarian and non-vegetarian dishes.",
    variants: [
      { size: "50g", price: 45, mrp: 0, image: "assets/img/products/n-500g-08.webp" },
      { size: "Sachet", price: 9, mrp: 0, image: "assets/img/products/n-10rspngcover-01.webp" }
    ] },
  { id: "asafoetida-powder", name: "Asafoetida Powder", cat: "Powders", tint: "#5233EA", tag: "", best: false, stock: true,
    short: "A strong, aromatic hing blend that enhances flavour and aids digestion. Just a pinch adds deep, earthy fragrance and authentic taste to traditional Indian dishes—pure, potent, and essential in every kitchen.",
    desc: "Bring home the rich aroma and digestive goodness of premium Asafoetida Powder (Hing). Known for its strong, earthy fragrance and flavour-enhancing properties, our hing powder elevates every dish with a traditional touch that’s essential in Indian cooking.\n\nJust a pinch is enough to give your recipes a deep, authentic taste while aiding digestion naturally.",
    variants: [
      { size: "Bottle", price: 89, mrp: 0, image: "assets/img/products/n-spices2-01.webp" }
    ] },
  { id: "dhanushkodi-fish-gravy", name: "Dhanushkodi Fish Gravy", cat: "Ghee & Gravy", tint: "#EA338F", tag: "", best: false, stock: true,
    short: "A coastal Tamil Nadu-style spice blend made from sun-dried chillies and aromatic spices. Adds bold flavour, tang, and rich aroma—perfect for meen kuzhambu and all types of fish curries with rice.",
    desc: "Bring home the authentic coastal flavour of Tamil Nadu with our Dhanushkodi Fish Gravy Mix. Inspired by the traditional recipes of the Dhanushkodi seaside, this blend is crafted using sun-dried chillies, freshly ground spices, and a signature tang that gives fish curry its bold coastal punch.\n\nThe masala creates a beautifully rich, spicy, and aromatic gravy that pairs perfectly with rice. It balances heat, tanginess, and depth—ideal for all types of fish curry, including meen kuzhambu and coastal-style gravies.",
    variants: [
      { size: "500g", price: 249, mrp: 0, image: "assets/img/products/n-500g-07.webp" }
    ] },
  { id: "ghee", name: "Ghee", cat: "Ghee & Gravy", tint: "#EACC33", tag: "", best: false, stock: true,
    short: "Premium, slow-boiled ghee made from high-quality butter. Rich, golden, and aromatic—perfect for cooking, sweets, and everyday meals, bringing authentic traditional flavour to your kitchen.",
    desc: "Enjoy the pure, rich, and traditional taste of homemade ghee with our Premium Ghee. Made from high-quality butter using a slow-boiled method, this ghee has a deep golden colour, grainy texture, and irresistible aroma — perfect for cooking, sweets, and daily meals.\n\nIt enhances flavour, supports digestion, and brings the authentic taste of traditional Indian households to your kitchen.",
    variants: [
      { size: "Bottle", price: 349, mrp: 0, image: "assets/img/products/n-bottle-04.webp" }
    ] },
  { id: "garlic-pickle", name: "Garlic Pickle", cat: "Pickles", tint: "#EA5233", tag: "", best: false, stock: true,
    short: "A bold and fiery South Indian-style pickle made from whole garlic cloves, aromatic spices, and tangy masala. Bursting with spicy, tangy, and slightly sweet flavours, it perfectly complements rice, chapati, biryani, and more.",
    desc: "Experience the bold, fiery, and irresistible flavour of traditional South Indian pickling with our Garlic Pickle. Made using whole, freshly peeled garlic cloves slow-cooked in a blend of aromatic spices, cold-pressed oils, and tangy masala, this pickle brings a perfect balance of heat, sourness, and mouthwatering aroma.\n\nEvery spoonful bursts with robust flavour — a delicious mix of spicy, tangy, and slightly sweet notes that perfectly complement curd rice, sambar rice, chapati, biryani, and more. Crafted using age-old recipes, this pickle promises both taste and authenticity in every bite.",
    variants: [
      { size: "Bottle", price: 149, mrp: 0, image: "assets/img/products/n-bottle-01.webp" }
    ] },
  { id: "lime-pickle", name: "Lime Pickle", cat: "Pickles", tint: "#EACC33", tag: "", best: false, stock: true,
    short: "A tangy, spicy South Indian-style pickle made from handpicked, sun-cured lemons and aromatic spices. Bursting with bold flavour, it perfectly complements rice, chapati, biryani, and everyday meals.",
    desc: "Enjoy the perfect blend of tangy, spicy, and traditional flavours with our Lime Pickle. Made from handpicked, sun-cured lemons and a signature mix of aromatic spices, this pickle captures the authentic taste of homemade South Indian oorugai. Each piece is soaked in flavourful masala and cold-pressed oil, ensuring a burst of tang and heat in every bite.\n\nThe natural sourness of lime, combined with the richness of roasted spices, gives this pickle its bold and refreshing taste. It pairs beautifully with curd rice, sambar rice, chapati, paratha, biryani, and even simple meals—instantly elevating the flavour.",
    variants: [
      { size: "Bottle", price: 129, mrp: 0, image: "assets/img/products/n-bottle-02.webp" }
    ] },
  { id: "mango-pickle", name: "Mango Pickle", cat: "Pickles", tint: "#EA5233", tag: "", best: false, stock: true,
    short: "A tangy and spicy South Indian-style pickle made from handpicked raw mangoes and aromatic masalas. Bursting with bold flavour, sourness, and heat—perfect with rice, chapati, biryani, and everyday meals.",
    desc: "Relish the bold, tangy, and mouthwatering taste of authentic homemade pickle with our Mango Pickle. Made using handpicked raw mangoes cut into perfect pieces, this pickle is blended with a signature mix of spicy, aromatic masalas and slow-cooked in cold-pressed oil to lock in freshness and flavour.\n\nEvery bite delivers the perfect balance of sourness, heat, and traditional spice — just like the classic pickle prepared in South Indian households. The rich masala, combined with the natural zest of raw mangoes, makes it a perfect companion for curd rice, sambar rice, chapati, paratha, biryani, and everyday meals.",
    variants: [
      { size: "Bottle", price: 129, mrp: 0, image: "assets/img/products/n-bottle-03.webp" }
    ] },
  { id: "filter-coffee", name: "Filter Coffee", cat: "Tea & Coffee", tint: "#EA8F33", tag: "", best: false, stock: true,
    short: "A premium blend of coffee beans and chicory delivering strong aroma, rich froth, and authentic South Indian flavour—perfect for a traditional, refreshing cup of filter coffee.",
    desc: "Experience the true essence of South Indian tradition with our Filter Coffee Powder. Perfectly blended with premium coffee beans and just the right touch of chicory, this mix gives a strong aroma, rich froth, and deep flavour — just like the classic filter coffee enjoyed in Tamil households.",
    variants: [
      { size: "Pack", price: 199, mrp: 0, image: "assets/img/products/n-standy-02.webp" }
    ] },
  { id: "instant-coffee", name: "Instant Coffee", cat: "Tea & Coffee", tint: "#EACC33", tag: "", best: false, stock: true,
    short: "Made from high-quality roasted beans, it dissolves instantly to deliver strong aroma and smooth, café-style flavour—perfect for quick, convenient coffee anytime.",
    desc: "Enjoy quick and delicious café-style coffee anytime with our Instant Coffee. Made from high-quality roasted beans, this coffee dissolves instantly to deliver a strong aroma and smooth flavour, making it perfect for busy mornings or travel.",
    variants: [
      { size: "Pack", price: 199, mrp: 0, image: "assets/img/products/n-standy-03.webp" }
    ] },
  { id: "masala-tea", name: "Masala Tea", cat: "Tea & Coffee", tint: "#EA5233", tag: "", best: false, stock: true,
    short: "A flavorful blend of premium tea leaves and aromatic spices like ginger, cardamom, cinnamon, and cloves. Delivers warm, comforting, and energizing cups—perfect for mornings or relaxing evenings.",
    desc: "Warm your senses with our Masala Tea, a rich blend of premium tea leaves and aromatic Indian spices like ginger, cardamom, cinnamon, and cloves. Each cup is full of warmth, flavour, and traditional comfort — perfect for energizing mornings or relaxing evenings.",
    variants: [
      { size: "Pack", price: 179, mrp: 0, image: "assets/img/products/n-standy-04.webp" }
    ] },
  { id: "green-tea", name: "Green Tea", cat: "Tea & Coffee", tint: "#CCEA33", tag: "", best: false, stock: true,
    short: "Premium handpicked tea leaves offering a smooth, soothing flavour. Rich in natural antioxidants, it supports energy, metabolism, and wellness—perfect as a daily healthy beverage.",
    desc: "Refresh your day with our Premium Green Tea, crafted from handpicked, tender tea leaves. Every cup delivers a smooth, soothing flavour packed with natural antioxidants that promote energy, metabolism, and overall wellness.\n\nIts mild aroma and light taste make it a perfect daily health drink.",
    variants: [
      { size: "Pack", price: 179, mrp: 0, image: "assets/img/products/n-standy-01.webp" }
    ] }
];

window.NESSWA_CATEGORIES = [
  { name: "Masalas",      desc: "Mutton, chicken, biryani, fish & more", color: "#C9262B" },
  { name: "Powders",      desc: "Chilli, sambar, rasam, coriander, turmeric", color: "#F4B63C" },
  { name: "Pickles",      desc: "Garlic, lime and mango, home-style", color: "#2F7D4A" },
  { name: "Tea & Coffee", desc: "Filter coffee, masala tea, green tea", color: "#7A4A2A" },
  { name: "Ghee & Gravy", desc: "Pure ghee and ready fish gravy", color: "#E86A9A" }
];
