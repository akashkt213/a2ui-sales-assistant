// What Brightleaf sells and where. Names are invented; prices are whole
// rupees. `popularity` is a relative weight within the category.

export type StoreSeed = {
  name: string;
  city: string | null;
  /** Typical orders on an ordinary day. */
  dailyOrders: number;
  /** Multiplies every item's chance of being returned. */
  returnFactor: number;
};

export const STORES: StoreSeed[] = [
  { name: "Koramangala", city: "Bengaluru", dailyOrders: 62, returnFactor: 0.9 },
  { name: "Bandra", city: "Mumbai", dailyOrders: 58, returnFactor: 1.1 },
  { name: "Online store", city: null, dailyOrders: 58, returnFactor: 1.6 },
  { name: "Indiranagar", city: "Bengaluru", dailyOrders: 52, returnFactor: 1.0 },
  { name: "Koregaon Park", city: "Pune", dailyOrders: 40, returnFactor: 0.8 },
  { name: "Banjara Hills", city: "Hyderabad", dailyOrders: 31, returnFactor: 0.95 },
];

export type CategorySeed = {
  name: string;
  /** Relative chance that a line on an order is from this category. */
  share: number;
  /** Extra pull during the Oct–Nov festive season (1 = none). */
  festive: number;
  /** Chance an item is returned, before the store's factor. */
  returnRate: number;
  /** Up to this many of one product on a line (groceries go in bulk). */
  maxQuantity: number;
  products: { name: string; price: number; popularity: number }[];
};

export const CATEGORIES: CategorySeed[] = [
  {
    name: "Electronics",
    share: 7.5,
    festive: 1.8,
    returnRate: 0.04,
    maxQuantity: 1,
    products: [
      { name: 'Aurora 55" 4K Smart TV', price: 59_999, popularity: 2 },
      { name: "Pulse X2 wireless earbuds", price: 3_999, popularity: 14 },
      { name: "Orbit fitness smartwatch", price: 6_499, popularity: 6 },
      { name: "Boom mini Bluetooth speaker", price: 2_299, popularity: 8 },
      { name: "Volt 20,000 mAh power bank", price: 1_499, popularity: 12 },
      { name: "Swift 65W USB-C charger", price: 999, popularity: 14 },
      { name: "Nimbus Wi-Fi 6 router", price: 3_499, popularity: 4 },
    ],
  },
  {
    name: "Apparel",
    share: 18,
    festive: 1.5,
    returnRate: 0.08,
    maxQuantity: 2,
    products: [
      { name: "Brightleaf cotton kurta set", price: 1_299, popularity: 16 },
      { name: "Everyday crew-neck T-shirt", price: 499, popularity: 20 },
      { name: "Slim-fit stretch jeans", price: 1_599, popularity: 10 },
      { name: "Linen summer shirt", price: 1_199, popularity: 8 },
      { name: "Festive silk saree", price: 3_999, popularity: 5 },
      { name: "Kids' cotton pyjama set", price: 699, popularity: 9 },
    ],
  },
  {
    name: "Home & kitchen",
    share: 11,
    festive: 1.5,
    returnRate: 0.03,
    maxQuantity: 2,
    products: [
      { name: "Steelcraft 5-piece cookware set", price: 2_999, popularity: 9 },
      { name: "Brew 1.5 L electric kettle", price: 1_299, popularity: 12 },
      { name: "Cotton double bedsheet set", price: 1_099, popularity: 11 },
      { name: "Glass storage jar set", price: 799, popularity: 10 },
      { name: "PowerGrind 750 W mixer grinder", price: 3_499, popularity: 5 },
      { name: "Microfibre cushion pair", price: 599, popularity: 8 },
    ],
  },
  {
    name: "Groceries",
    share: 34,
    festive: 1,
    returnRate: 0.003,
    maxQuantity: 3,
    products: [
      { name: "Basmati rice 5 kg", price: 649, popularity: 14 },
      { name: "Cold-pressed groundnut oil 1 L", price: 299, popularity: 12 },
      { name: "Assam tea 500 g", price: 249, popularity: 13 },
      { name: "Toor dal 1 kg", price: 179, popularity: 15 },
      { name: "Mixed dry fruits 500 g", price: 549, popularity: 6 },
      { name: "Breakfast muesli 750 g", price: 399, popularity: 7 },
    ],
  },
  {
    name: "Beauty & personal care",
    share: 17,
    festive: 1.1,
    returnRate: 0.01,
    maxQuantity: 2,
    products: [
      { name: "Aloe vera face wash", price: 249, popularity: 14 },
      { name: "Herbal shampoo 650 ml", price: 399, popularity: 12 },
      { name: "Vitamin C face serum 30 ml", price: 699, popularity: 7 },
      { name: "Sunscreen SPF 50", price: 449, popularity: 9 },
      { name: "Beard grooming kit", price: 899, popularity: 4 },
      { name: "Sandalwood soap, pack of 4", price: 199, popularity: 13 },
    ],
  },
  {
    name: "Sports & outdoors",
    share: 5,
    festive: 1,
    returnRate: 0.05,
    maxQuantity: 1,
    products: [
      { name: "Trailblazer running shoes", price: 2_999, popularity: 10 },
      { name: "Grip 6 mm yoga mat", price: 899, popularity: 9 },
      { name: "Kashmir willow cricket bat", price: 1_899, popularity: 6 },
      { name: "Steel water bottle 1 L", price: 499, popularity: 12 },
      { name: "Badminton racquet pair", price: 1_299, popularity: 6 },
      { name: "Dumbbell set 10 kg", price: 1_999, popularity: 4 },
    ],
  },
  {
    name: "Books & stationery",
    share: 9,
    festive: 1,
    returnRate: 0.01,
    maxQuantity: 2,
    products: [
      { name: "Ruled notebooks, pack of 6", price: 299, popularity: 14 },
      { name: "Gel pens, pack of 10", price: 149, popularity: 15 },
      { name: "Bestseller paperback", price: 399, popularity: 10 },
      { name: "Kids' colouring set", price: 349, popularity: 8 },
      { name: "Desk planner 2027", price: 449, popularity: 5 },
    ],
  },
];

/** Orders on a day in this calendar month, relative to an ordinary month. Diwali falls in Oct–Nov. */
export const MONTH_FACTOR: Record<number, number> = {
  1: 0.95, 2: 0.9, 3: 1.0, 4: 0.95, 5: 0.95, 6: 0.95,
  7: 1.0, 8: 0.95, 9: 1.1, 10: 1.3, 11: 1.55, 12: 1.05,
};

/** Sunday first. Weekends are busier in stores. */
export const WEEKDAY_FACTOR = [1.3, 0.85, 0.85, 0.9, 0.95, 1.1, 1.35];

export const FESTIVE_MONTHS = new Set([10, 11]);
/** Festive-season discount on electronics, apparel and home & kitchen. */
export const FESTIVE_DISCOUNT = 0.1;
export const DISCOUNTED_CATEGORIES = new Set(["Electronics", "Apparel", "Home & kitchen"]);

export const FIRST_NAMES = [
  "Aarav", "Aditi", "Aman", "Ananya", "Arjun", "Divya", "Farhan", "Gauri", "Harsh", "Isha",
  "Kabir", "Kavya", "Meera", "Neha", "Nikhil", "Pooja", "Rahul", "Riya", "Rohan", "Sanya",
  "Shreya", "Siddharth", "Sneha", "Tanvi", "Varun", "Vikram", "Zoya", "Imran", "Lakshmi", "Suresh",
];
export const LAST_NAMES = [
  "Sharma", "Iyer", "Reddy", "Patel", "Nair", "Gupta", "Khan", "Menon", "Rao", "Joshi",
  "Kulkarni", "Das", "Singh", "Pillai", "Banerjee", "Shetty", "Mehta", "Verma", "Bhat", "Kapoor",
];
