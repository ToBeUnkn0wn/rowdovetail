import { parseText } from "./data.ts";
export const sample1 = parseText(
  `Part #,Description,Location,Quantity,Unit price
P-104,Linen notebook,North,18,12.50
P-107,Sketch pad,North,25,9.00
P-113,Brush pen,South,40,3.80
P-125,Marker set,West,10,18.00
P-137,Grid paper,North,15,6.00
P-141,Cloth cover,East,9,8.50
P-156,Brass clips,East,20,5.00
P-177,Paper tape,South,33,2.50`,
  "stock-monday.csv",
);
export const sample2 = parseText(
  `Part #,Description,Location,Quantity,Unit price
P-137,Grid paper,North,15,6.00
P-107,Sketch pad,North,25,9.00
P-183,Desk tray,West,12,24.00
P-125,Marker set,West,10,18.00
P-104,Linen notebook,North,12,12.50
P-113,Brush pen,South,46,4.20
P-156,Brass clips,North,20,5.00
P-177,Paper tape,South,33,2.50`,
  "stock-friday.csv",
);
