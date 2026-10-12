import React from 'react';
import {
  ShoppingBasket, Beef, Shirt, Wrench, Fish, CakeSlice,
  Utensils, Baby, Tv, Home, Car, Package
} from 'lucide-react-native';

export function getSectionIcon(name, props) {
  switch (name) {
    case 'shopping-basket': return <ShoppingBasket {...props} />;
    case 'beef': return <Beef {...props} />;
    case 'shirt': return <Shirt {...props} />;
    case 'wrench': return <Wrench {...props} />;
    case 'fish': return <Fish {...props} />;
    case 'cake': return <CakeSlice {...props} />;
    case 'utensils': return <Utensils {...props} />;
    case 'baby': return <Baby {...props} />;
    case 'tv': return <Tv {...props} />;
    case 'home': return <Home {...props} />;
    case 'car': return <Car {...props} />;
    default: return <Package {...props} />;
  }
}
