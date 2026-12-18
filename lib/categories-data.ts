export interface StoreCategoryItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
  icon?: string;
}

export const DEFAULT_CATEGORIES: StoreCategoryItem[] = [
  {
    id: 'b273916f-d528-4e12-8631-d0d62bf44d28',
    name: 'Laptop',
    slug: 'laptop',
    description: 'Genuine brand laptops and notebooks for students, professionals, and businesses with official warranty.',
    sortOrder: 1,
    icon: '💻',
  },
  {
    id: '9e2c4a10-6b4d-4f8a-9c31-2d7f8e1a5b60',
    name: 'Computer',
    slug: 'computer',
    description: 'Desktop computers, custom PC builds, workstations, and core PC components with official warranty.',
    sortOrder: 2,
    icon: '🖥️',
  },
  {
    id: 'ba548f51-c7b9-4b01-8f46-bbffb934b2a5',
    name: 'Monitor',
    slug: 'monitor',
    description: 'Full HD, 2K and 4K monitors with Eye Care technology, gaming displays and office screens with HDMI/VGA connectivity.',
    sortOrder: 3,
    icon: '🖥️',
  },
  {
    id: 'e595cce4-c779-4c3d-b4e8-32c2e6dcaf2b',
    name: 'Gaming',
    slug: 'gaming',
    description: 'Gaming PCs, gaming laptops, graphics cards, RGB peripherals, gaming chairs and high-performance gaming gear.',
    sortOrder: 4,
    icon: '🎮',
  },
  {
    id: 'deb336f8-ff2f-4ee1-8648-18a1728ee2c3',
    name: 'Computer Accessories',
    slug: 'computer-accessories',
    description: 'Keyboards, mouse, headphones, webcams, USB hubs, cables, cooling pads and essential computer accessories.',
    sortOrder: 5,
    icon: '🖱️',
  },
  {
    id: '51fe1370-3699-4ea9-96e4-529f6d5937df',
    name: 'CCTV & Security',
    slug: 'cctv-security',
    description: 'IP cameras, HD analog cameras, DVRs, NVRs, surveillance hard drives and complete CCTV security systems.',
    sortOrder: 6,
    icon: '📹',
  },
  {
    id: 'e5ff0328-2fbf-42f3-9f3e-82acbc395dd4',
    name: 'Networking',
    slug: 'networking',
    description: 'Wi-Fi routers, network switches, access points, Cat6 cables, fiber connectors and networking infrastructure.',
    sortOrder: 7,
    icon: '📡',
  },
  {
    id: '5838cdd3-90b5-4783-885c-3d0e9298024c',
    name: 'Power & Electronics',
    slug: 'power-electronics',
    description: 'UPS, IPS, voltage stabilizers, power strips, solar solutions and electronic components.',
    sortOrder: 8,
    icon: '🔌',
  },
];
