/* Shop settings for the Customize panel. This file is optional: delete it and everything uses the default prices.

   Keys:  bg:<file name in /backgrounds>   coin:<coin name in /coins>   mat:<metal id>
   Anything not listed here costs the default for its kind (see DEFAULT_PRICE in customize.js):
   backgrounds 20 Gold, image coins 30 Gold, metals 25 Gold.
   Always free: the Default background, the Gold metal, the symbol faces, and the edge and shape controls.

   free:  items that start unlocked, e.g. 'bg:Journey.png'
   price: Gold cost per item (0 = free) */
window.ARCADE_SHOP = {
  free: [],
  price: {
    // metals
    'mat:silver': 15, 'mat:bronze': 15, 'mat:rose-gold': 20, 'mat:obsidian': 35, 'mat:neon': 35,
    // image coins
    'coin:sunmoon': 15,
    // backgrounds
    'bg:reaching-hands.png': 10,
  },
};
