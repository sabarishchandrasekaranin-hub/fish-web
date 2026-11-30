import type { CampusLocationName } from "@/lib/campus/types";

export interface CampusBuildingConfig {
  id: string;
  name: CampusLocationName;
  shortCode: string;
  center: [number, number]; // [lng, lat]
  polygon: [number, number][];
  deskName: string;
  deskLocation: string;
  weekdayHours: [number, number]; // [openHour24, closeHour24]
  weekendHours: [number, number] | null;
  hoursLabel: string;
  phone: string;
  pickupNote: string;
}

export const MAP_CAMPUS_CENTER: [number, number] = [-122.1704, 37.4275];

/**
 * Tile / style configuration:
 * Defaults to a self-contained dark marine GeoJSON vector style so `/map` renders crisply offline
 * without flaky third-party tile failures. Set `NEXT_PUBLIC_MAP_STYLE_URL` in `.env` to overlay external vector tiles.
 */
export const MAP_TILE_POLICY = {
  externalStyleEnv: "NEXT_PUBLIC_MAP_STYLE_URL",
  attribution: "Fish Web Lost & Found Interactive Quadrangle Geometry",
};

function boxAround(lng: number, lat: number, halfW = 0.00055, halfH = 0.0004): [number, number][] {
  return [
    [lng - halfW, lat - halfH],
    [lng + halfW, lat - halfH],
    [lng + halfW, lat + halfH],
    [lng - halfW, lat + halfH],
    [lng - halfW, lat - halfH],
  ];
}

export const CAMPUS_BUILDINGS: readonly CampusBuildingConfig[] = [
  {
    id: "main-library",
    name: "Main Library",
    shortCode: "LIB",
    center: [-122.1708, 37.4282],
    polygon: boxAround(-122.1708, 37.4282, 0.00072, 0.00048),
    deskName: "Library Security & Lost Desk",
    deskLocation: "Ground Atrium, Desk A1",
    weekdayHours: [8, 22],
    weekendHours: [10, 18],
    hoursLabel: "Mon–Fri 08:00–22:00 · Sat–Sun 10:00–18:00",
    phone: "+1 (555) 210-4100",
    pickupNote: "Bring your Student ID and 6-digit pickup QR pass.",
  },
  {
    id: "science-block",
    name: "Science Block",
    shortCode: "SCI",
    center: [-122.1687, 37.4285],
    polygon: boxAround(-122.1687, 37.4285, 0.00062, 0.00044),
    deskName: "Science Wing Reception",
    deskLocation: "North Atrium Counter, Room S-102",
    weekdayHours: [8, 20],
    weekendHours: [10, 15],
    hoursLabel: "Mon–Fri 08:00–20:00 · Sat–Sun 10:00–15:00",
    phone: "+1 (555) 210-4120",
    pickupNote: "Lab coats & goggles held in Cabinet B after 24h.",
  },
  {
    id: "student-center",
    name: "Student Center",
    shortCode: "STU",
    center: [-122.1703, 37.4269],
    polygon: boxAround(-122.1703, 37.4269, 0.00075, 0.00046),
    deskName: "Central Lost & Found Hub",
    deskLocation: "Level 1 Help Desk (Main Vault)",
    weekdayHours: [7, 23],
    weekendHours: [9, 21],
    hoursLabel: "Mon–Fri 07:00–23:00 · Sat–Sun 09:00–21:00",
    phone: "+1 (555) 210-4000",
    pickupNote: "Primary campus vault. Express pickups open 7 days.",
  },
  {
    id: "north-cafeteria",
    name: "North Cafeteria",
    shortCode: "CAF",
    center: [-122.1691, 37.4297],
    polygon: boxAround(-122.1691, 37.4297, 0.00056, 0.00036),
    deskName: "Dining Concierge Counter",
    deskLocation: "East Tray Return Window",
    weekdayHours: [7, 21],
    weekendHours: [8, 20],
    hoursLabel: "Mon–Fri 07:00–21:00 · Sat–Sun 08:00–20:00",
    phone: "+1 (555) 210-4145",
    pickupNote: "Unclaimed bottles & chargers transfer nightly to Student Center.",
  },
  {
    id: "sports-complex",
    name: "Sports Complex",
    shortCode: "SPT",
    center: [-122.1731, 37.4271],
    polygon: boxAround(-122.1731, 37.4271, 0.0008, 0.00052),
    deskName: "Athletics Check-In Desk",
    deskLocation: "Locker & Gear Window",
    weekdayHours: [6, 22],
    weekendHours: [8, 20],
    hoursLabel: "Mon–Fri 06:00–22:00 · Sat–Sun 08:00–20:00",
    phone: "+1 (555) 210-4180",
    pickupNote: "Show locker/membership confirmation for sports gear.",
  },
  {
    id: "engineering-wing",
    name: "Engineering Wing",
    shortCode: "ENG",
    center: [-122.1682, 37.4267],
    polygon: boxAround(-122.1682, 37.4267, 0.00064, 0.00046),
    deskName: "Maker Lab & Security Desk",
    deskLocation: "Robotics Courtyard Lobby",
    weekdayHours: [8, 21],
    weekendHours: null,
    hoursLabel: "Mon–Fri 08:00–21:00 · Closed Sat–Sun",
    phone: "+1 (555) 210-4210",
    pickupNote: "Electronics transfer to Main Vault on Friday evenings.",
  },
  {
    id: "auditorium",
    name: "Auditorium",
    shortCode: "AUD",
    center: [-122.1722, 37.4288],
    polygon: boxAround(-122.1722, 37.4288, 0.0006, 0.0004),
    deskName: "Foyer Box Office Desk",
    deskLocation: "Main Lobby West Counter",
    weekdayHours: [9, 21],
    weekendHours: [11, 21],
    hoursLabel: "Mon–Fri 09:00–21:00 · Sat–Sun 11:00–21:00",
    phone: "+1 (555) 210-4255",
    pickupNote: "Checked after every evening lecture and performance.",
  },
  {
    id: "west-hostels",
    name: "West Hostels",
    shortCode: "WHS",
    center: [-122.1736, 37.4292],
    polygon: boxAround(-122.1736, 37.4292, 0.00068, 0.00048),
    deskName: "Residential Warden Office",
    deskLocation: "Courtyard Archway Office",
    weekdayHours: [8, 22],
    weekendHours: [9, 21],
    hoursLabel: "Mon–Fri 08:00–22:00 · Sat–Sun 09:00–21:00",
    phone: "+1 (555) 210-4300",
    pickupNote: "Room keycards held under immediate verification.",
  },
  {
    id: "admin-building",
    name: "Admin Building",
    shortCode: "ADM",
    center: [-122.1704, 37.4256],
    polygon: boxAround(-122.1704, 37.4256, 0.00064, 0.00038),
    deskName: "Campus Security HQ",
    deskLocation: "South Plaza Entry, Suite 104",
    weekdayHours: [0, 24],
    weekendHours: [0, 24],
    hoursLabel: "24/7 Emergency Dispatch & Vault",
    phone: "+1 (555) 210-4911",
    pickupNote: "24/7 supervised pickup for passports, IDs, and laptops.",
  },
  {
    id: "transit-hub",
    name: "Transit Hub",
    shortCode: "TRN",
    center: [-122.1721, 37.4254],
    polygon: boxAround(-122.1721, 37.4254, 0.00062, 0.00036),
    deskName: "Shuttle & Cycle Office",
    deskLocation: "Bay 2 Guard Booth",
    weekdayHours: [6, 22],
    weekendHours: [7, 21],
    hoursLabel: "Mon–Fri 06:00–22:00 · Sat–Sun 07:00–21:00",
    phone: "+1 (555) 210-4375",
    pickupNote: "Items recovered on campus buses logged every 2 hours.",
  },
];

export function getBuildingConfig(locationName: string): CampusBuildingConfig {
  return (
    CAMPUS_BUILDINGS.find((entry) => entry.name.toLowerCase() === locationName.toLowerCase()) ??
    CAMPUS_BUILDINGS[2]
  );
}

export function isDeskOpenNow(building: CampusBuildingConfig, now = new Date()): boolean {
  const day = now.getDay();
  const isWeekend = day === 0 || day === 6;
  const hours = isWeekend ? building.weekendHours : building.weekdayHours;
  if (!hours) return false;
  const currentHour = now.getHours() + now.getMinutes() / 60;
  return currentHour >= hours[0] && currentHour < hours[1];
}
