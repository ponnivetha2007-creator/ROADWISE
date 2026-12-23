export const CHENNAI_CENTER = { lat: 13.0405, lng: 80.2337 };

export const CHENNAI_LANDMARKS = [
  { label: 'Chennai Central Station', lat: 13.0827, lng: 80.2707 },
  { label: 'Guindy Kathipara Junction', lat: 13.0067, lng: 80.2015 },
  { label: 'Tidel Park, Tharamani', lat: 12.9896, lng: 80.2485 },
  { label: 'T. Nagar Pondy Bazaar', lat: 13.0418, lng: 80.2341 },
  { label: 'Marina Beach Lighthouse', lat: 13.0398, lng: 80.2794 },
  { label: 'Koyambedu CMBT', lat: 13.0694, lng: 80.2059 },
  { label: 'Anna Nagar Tower Park', lat: 13.085, lng: 80.2101 },
  { label: 'Sholinganallur OMR', lat: 12.901, lng: 80.2279 },
];

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatCoord(val: number): string {
  return val.toFixed(4);
}
