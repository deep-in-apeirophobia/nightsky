// `zone` is hours from UTC, without daylight saving time.
export const cities = [
  { name: 'Denver', lat: 39.74, lon: -104.99, zone: -7 },
  { name: 'London', lat: 51.51, lon: -0.13, zone: 0 },
  { name: 'New York', lat: 40.71, lon: -74, zone: -5 },
  { name: 'Tokyo', lat: 35.68, lon: 139.69, zone: 9 },
  { name: 'Singapore', lat: 1.29, lon: 103.85, zone: 8 },
  { name: 'Nairobi', lat: -1.29, lon: 36.82, zone: 3 },
  { name: 'Sydney', lat: -33.87, lon: 151.21, zone: 10 },
  { name: 'Cape Town', lat: -33.92, lon: 18.42, zone: 2 },
  { name: 'Santiago', lat: -33.45, lon: -70.67, zone: -4 },
];

// Only the example sky for the Dipper is set here, in summer time.
export const chicago = { name: 'Chicago', lat: 41.88, lon: -87.63, zone: -5 };

export const cityNamed = (name) => cities.find((city) => city.name === name);
