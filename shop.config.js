/* Shop settings for the Customize panel. This file is optional: delete it and everything uses the default prices.

   THE EASY WAY: put the price in the picture's file name, just before the extension.
     backgrounds/Journey.price-40.png     costs 40 Gold          backgrounds/Journey.free.png     is free
     coins/Lucky-heads.price-60.png       costs 60 Gold (on either picture of the pair; the heads one wins if both differ)
   The price is not part of the item's name, so renaming the file to change the price keeps any unlock.

   THIS FILE: use it to override a file-name price, or to price metals (they have no files).
     Keys:  bg:<name of the background file, without the price tag>   coin:<coin name>   mat:<metal id>
     free:  items that start unlocked, e.g. 'bg:Journey.png'
     price: Gold cost per item (0 = free)

   Which price wins: this file, then the file name, then the default for that kind of item
   (see DEFAULT_PRICE in customize.js: backgrounds 20 Gold, image coins 30, metals 25).
   Always free: the Default background, the Gold metal, the symbol faces, and the edge and shape controls.
   Earn-only (can't be bought): the Lunar Coin (reach 10,000 km) and the Diamond Coin (own every other coin). */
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
