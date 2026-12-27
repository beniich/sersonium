import type { FleetVehicle, FleetVehicleType } from './geoFlotte';

export type GpsSolutionId = 'car' | 'truck' | 'motorcycle' | 'kids' | 'pet' | 'other';

export interface GpsSolutionSpec {
  label: string;
  value: string;
}

export interface GpsTrackerSolution {
  id: GpsSolutionId;
  title: string;
  shortDescription: string;
  longDescription: string;
  categoryGroup: 'Vehicles' | 'Heavy Fleet' | 'Personal Safety' | 'Assets';
  mappedVehicleTypes: FleetVehicleType[];
  defaultVehicleType: FleetVehicleType;
  recommendedProtocol: string;
  updateIntervalLabel: string;
  batteryOrPower: string;
  protectionRating: string;
  connectivity: string;
  keyFeatures: string[];
  alertTypes: string[];
  useCases: string[];
  hardwareExamples: string[];
  specs: GpsSolutionSpec[];
}

export interface GpsSolutionStats {
  totalUnits: number;
  movingUnits: number;
  stoppedOrIdleUnits: number;
  offlineUnits: number;
}

export const GPS_TRACKER_SOLUTIONS: GpsTrackerSolution[] = [
  {
    id: 'car',
    title: 'Car GPS Tracker',
    shortDescription:
      'Track your car’s exact location and movements with real-time GPS updates.',
    longDescription:
      'Built for private sedans, company pool cars, and SUVs, this solution delivers continuous lane-level positioning, ignition status monitoring, and full trip playback. Fleet managers and vehicle owners receive instant alerts on unauthorized movement, power tampering, or speeding, and can pair remote restart inhibition safely when a vehicle is parked.',
    categoryGroup: 'Vehicles',
    mappedVehicleTypes: ['berline', '4x4', 'fourgonnette', 'pick-up'],
    defaultVehicleType: 'berline',
    recommendedProtocol: 'Teltonika / Concox 4G',
    updateIntervalLabel: '5–10 sec (moving)',
    batteryOrPower: '9–36V wired + backup battery',
    protectionRating: 'IP65 enclosure',
    connectivity: '4G LTE / 2G fallback + GNSS',
    keyFeatures: [
      'Live GPS & Google Maps location sharing',
      'Ignition ON/OFF & harsh driving detection',
      'Trip history replay with distance and stops',
      'Safe remote restart-inhibitor control',
      'OBD-II plug-and-play or covert hardwired mount',
    ],
    alertTypes: [
      'Overspeed alert',
      'Unauthorized movement',
      'Power cut / tamper',
      'Geofence enter & exit',
      'Off-hours driving',
    ],
    useCases: [
      'Executive & sales representative fleets',
      'Car rental and leasing protection',
      'Family sedan theft recovery',
      'Shared company pool vehicles',
    ],
    hardwareExamples: ['Teltonika FMB920 / FMC130', 'Concox GT06N / VL103', 'Plug-in OBD-II 4G'],
    specs: [
      { label: 'Update interval', value: '5–10 sec moving · 2 min DB log' },
      { label: 'Positioning', value: 'GPS / GLONASS / Galileo (< 3 m)' },
      { label: 'Power input', value: '9–36V DC vehicle harness' },
      { label: 'Protection', value: 'IP65 splash & dust resistant' },
      { label: 'Backup battery', value: '170–550 mAh Li-ion' },
      { label: 'Protocol support', value: 'Teltonika, Concox, OsmAnd' },
    ],
  },
  {
    id: 'truck',
    title: 'Truck GPS Tracker',
    shortDescription:
      'Improve your fleet management with accurate real-time GPS tracking for trucks.',
    longDescription:
      'Engineered for heavy freight, logistics corridors, and commercial vans, truck tracking combines multi-constellation GNSS with CANbus / fuel telemetry and driver iButton identification. Operations teams monitor route adherence, extended idling, depot arrival times, and automatic 2-minute database snapshots to cut fuel waste and prove delivery SLA compliance.',
    categoryGroup: 'Heavy Fleet',
    mappedVehicleTypes: ['camion', 'fourgon'],
    defaultVehicleType: 'camion',
    recommendedProtocol: 'Teltonika FMC / Queclink GV',
    updateIntervalLabel: '5 sec (highway) · 2 min DB',
    batteryOrPower: '9–90V heavy-duty wired',
    protectionRating: 'IP67 sealed chassis',
    connectivity: '4G LTE Cat-M1 / Dual SIM',
    keyFeatures: [
      'CANbus fuel level, odometer & engine diagnostics',
      'Driver iButton badge assignment & keyless alerts',
      'Multi-depot geofence arrival & departure logs',
      'Automated 2-minute fleet database snapshots',
      'Exportable CSV / PDF dispatch & SLA reports',
    ],
    alertTypes: [
      'Extended engine idle',
      'Corridor / depot exit',
      'Heavy-vehicle overspeed',
      'Keyless start (no iButton)',
      'Power disconnect',
    ],
    useCases: [
      'Long-haul freight & intercity haulage',
      'Distribution vans & last-mile delivery',
      'Construction dump trucks & workshops',
      'Cold-chain & port container shuttles',
    ],
    hardwareExamples: ['Teltonika FMC650 / FMB140', 'Queclink GV300CAN', 'Dual-SIM LTE Gateway'],
    specs: [
      { label: 'Update interval', value: '5 sec live · 2 min DB archive' },
      { label: 'Vehicle bus', value: 'CANbus / J1939 / FMS ready' },
      { label: 'Power input', value: '9–90V DC surge protected' },
      { label: 'Protection', value: 'IP67 weatherproof housing' },
      { label: 'Driver ID', value: '1-Wire iButton & RFID' },
      { label: 'Protocol support', value: 'Teltonika, Queclink, Webhook' },
    ],
  },
  {
    id: 'motorcycle',
    title: 'Motorcycle GPS Tracker',
    shortDescription:
      'Protect your motorcycle with discreet GPS tracking for fast theft recovery.',
    longDescription:
      'Ultra-compact and low-drain for two-wheelers, scooters, and e-bikes, this tracker stays concealed beneath the seat or fairing without draining the starter battery. Built-in vibration and tilt sensors notify you instantly if someone moves or lifts the parked bike, pairing live Google Maps links with fast recovery coordination.',
    categoryGroup: 'Vehicles',
    mappedVehicleTypes: ['moto'],
    defaultVehicleType: 'moto',
    recommendedProtocol: 'Concox / Teltonika Compact',
    updateIntervalLabel: '5 sec (moving) · deep sleep',
    batteryOrPower: '9–72V low-drain + backup',
    protectionRating: 'IP67 waterproof',
    connectivity: '4G LTE + LBS + GPS',
    keyFeatures: [
      'Covert miniature form factor for frames & seats',
      'Ultra-low standby draw protecting small batteries',
      'Instant vibration, tow & tip-over alarm',
      'Remote fuel/ignition relay cut when stationary',
      'One-tap Google Maps share link for recovery',
    ],
    alertTypes: [
      'Vibration / tow alert',
      'Unauthorized movement',
      'Battery tamper / power cut',
      'Parking geofence exit',
      'High-speed alert',
    ],
    useCases: [
      'Urban commuter motorcycles & scooters',
      'Courier & express delivery two-wheelers',
      'Sport bikes & high-value touring bikes',
      'Fleet e-mopeds & rental fleets',
    ],
    hardwareExamples: ['Teltonika FMB965 / FMC920', 'Concox VL103M / JM-VL04', 'Micro 4G Relay Kit'],
    specs: [
      { label: 'Form factor', value: 'Compact concealed (~75 × 30 mm)' },
      { label: 'Standby draw', value: '< 5 mA deep sleep mode' },
      { label: 'Power input', value: '9–72V DC (12V/24V/e-moto)' },
      { label: 'Protection', value: 'IP67 rain & wash proof' },
      { label: 'Sensors', value: '3-axis accelerometer & tilt' },
      { label: 'Recovery', value: 'Live tracking + Google Maps URL' },
    ],
  },
  {
    id: 'kids',
    title: 'Kids GPS Tracker',
    shortDescription:
      'Ensure your child’s safety with accurate GPS tracking to know their location in real time.',
    longDescription:
      'Designed as a lightweight, kid-friendly wearable watch or clip-on beacon, this solution combines outdoor GPS with indoor Wi-Fi and cellular positioning so parents see dependable updates at school, parks, and on the walk home. One-touch SOS calling, school-zone geofences, and quiet classroom modes keep families connected without distraction.',
    categoryGroup: 'Personal Safety',
    mappedVehicleTypes: ['kids'],
    defaultVehicleType: 'kids',
    recommendedProtocol: 'OsmAnd / Mobile Beacon HTTP',
    updateIntervalLabel: '30–60 sec (active) · SOS live',
    batteryOrPower: 'Rechargeable USB (2–4 days)',
    protectionRating: 'IP67 water resistant',
    connectivity: '4G LTE + Wi-Fi + GPS',
    keyFeatures: [
      'Dedicated SOS emergency button with instant alert',
      'Hybrid GPS + Wi-Fi + LBS indoor/outdoor fix',
      'Safe-zone alerts for school, home & sports clubs',
      'Route history review for daily commutes',
      'Lightweight hypoallergenic watch or clip design',
    ],
    alertTypes: [
      'SOS button trigger',
      'School / home zone exit',
      'Safe zone arrival',
      'Low battery reminder',
      'Device removal / offline',
    ],
    useCases: [
      'Daily walks to and from school',
      'Family outings, parks & crowded events',
      'After-school activities & summer camps',
      'Independent teens with mobile beacon app',
    ],
    hardwareExamples: ['4G Kids GPS Smartwatch', 'Clip-on Mini Personal Tracker', 'Phone Beacon Mode'],
    specs: [
      { label: 'Update interval', value: '30–60 sec · 5 sec in SOS' },
      { label: 'Positioning', value: 'GPS + Wi-Fi + cellular LBS' },
      { label: 'Battery life', value: '2–4 days magnetic USB charge' },
      { label: 'Protection', value: 'IP67 splashes & rain safe' },
      { label: 'Emergency', value: 'Dedicated one-press SOS button' },
      { label: 'Privacy', value: 'Role-scoped family & admin access' },
    ],
  },
  {
    id: 'pet',
    title: 'Pet GPS Tracker',
    shortDescription:
      'Keep your pet safe with real-time GPS tracking to always know their location.',
    longDescription:
      'Built for dogs, cats, and working animals, the featherweight waterproof collar module delivers live outdoor positioning on trails, yards, and neighborhoods. Set virtual safe boundaries around your home or park and get notified immediately if your pet slips past the fence, then follow live Google Maps navigation right to their spot.',
    categoryGroup: 'Personal Safety',
    mappedVehicleTypes: ['pet'],
    defaultVehicleType: 'pet',
    recommendedProtocol: 'Mini 4G Collar / OsmAnd',
    updateIntervalLabel: '10–30 sec (live chase mode)',
    batteryOrPower: 'Rechargeable Li-ion (5–7 days)',
    protectionRating: 'IP68 fully waterproof',
    connectivity: '4G LTE Cat-M1 + GPS + BLE',
    keyFeatures: [
      'Featherweight collar clip built for active pets',
      'Virtual fence alerts when crossing yard boundaries',
      'Sub-10-second live tracking mode if a pet escapes',
      'Built-in LED beacon & sound cue for dusk searches',
      'Walk route replay & direct Google Maps directions',
    ],
    alertTypes: [
      'Virtual fence exit',
      'Low battery alert',
      'No-signal / offline alert',
      'Out-of-range BLE detach',
    ],
    useCases: [
      'Dogs off-leash in parks and hiking trails',
      'Outdoor roaming cats in suburban areas',
      'Working & rescue K9 units',
      'Boarding & pet-sitting supervision',
    ],
    hardwareExamples: ['IP68 Mini Pet Collar 4G', 'Featherweight Cat GPS Pod', 'Long-Range LTE Tag'],
    specs: [
      { label: 'Weight', value: '~28–38 g collar-mounted capsule' },
      { label: 'Battery life', value: '5–7 days normal · live chase mode' },
      { label: 'Protection', value: 'IP68 submersible & mud proof' },
      { label: 'Night search', value: 'Integrated LED & chime trigger' },
      { label: 'Virtual fence', value: 'Instant polygon / circle alerts' },
      { label: 'Directions', value: 'One-tap Google Maps navigation' },
    ],
  },
  {
    id: 'other',
    title: 'Other Application Areas',
    shortDescription:
      'Secure your valuable assets with reliable GPS tracking and location monitoring.',
    longDescription:
      'From shipping containers, trailers, and generators to medical equipment, luggage, and rented power tools, rugged magnetic and wired asset trackers provide months or years of autonomous monitoring. Scheduled wake-ups preserve battery while tamper and motion alerts instantly flag unexpected movement outside authorized depots or worksites.',
    categoryGroup: 'Assets',
    mappedVehicleTypes: ['asset'],
    defaultVehicleType: 'asset',
    recommendedProtocol: 'Queclink GL / Teltonika TAT',
    updateIntervalLabel: 'Scheduled or motion-triggered',
    batteryOrPower: 'Internal long-life battery (months)',
    protectionRating: 'IP67 / IP68 ruggedized',
    connectivity: '4G LTE-M / NB-IoT / 2G fallback',
    keyFeatures: [
      'Strong magnetic, bolt-on, or concealed mounting',
      'Ultra-long standby battery for unpowered assets',
      'Light-sensor & pry-tamper detachment detection',
      'Worksite & yard geofence inventory checks',
      'Historical audit trail with CSV / PDF exports',
    ],
    alertTypes: [
      'Unauthorized asset movement',
      'Light / removal tamper alert',
      'Worksite geofence exit',
      'Low battery threshold',
      'Scheduled check-in missed',
    ],
    useCases: [
      'Shipping containers, trailers & swap bodies',
      'Generators, excavators & site machinery',
      'High-value parcels, cases & cargo pallets',
      'Boats, jet skis, ATVs & agricultural gear',
    ],
    hardwareExamples: ['Teltonika TAT140 / TAT240', 'Queclink GL520MG', 'Magnetic 10,000 mAh 4G Pod'],
    specs: [
      { label: 'Battery life', value: 'Up to 12–36 months standby' },
      { label: 'Mounting', value: 'Industrial magnet or M6 bolts' },
      { label: 'Protection', value: 'IP67 / IP68 shock & water sealed' },
      { label: 'Tamper guard', value: 'Optical light + accelerometer' },
      { label: 'Connectivity', value: 'LTE-M / NB-IoT global roaming' },
      { label: 'Exports', value: '2-min DB table, CSV & PDF logs' },
    ],
  },
];

export function getSolutionById(id: GpsSolutionId | string | null | undefined): GpsTrackerSolution | null {
  if (!id) return null;
  return GPS_TRACKER_SOLUTIONS.find((item) => item.id === id) ?? null;
}

export function filterSolutionsByQuery(
  solutions: GpsTrackerSolution[],
  rawQuery: string
): GpsTrackerSolution[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return solutions;
  return solutions.filter((item) => {
    const haystack = [
      item.title,
      item.shortDescription,
      item.longDescription,
      item.categoryGroup,
      item.recommendedProtocol,
      ...item.keyFeatures,
      ...item.alertTypes,
      ...item.useCases,
      ...item.hardwareExamples,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function getSolutionStats(
  solution: GpsTrackerSolution,
  vehicles: FleetVehicle[]
): GpsSolutionStats {
  const typeSet = new Set<FleetVehicleType>(solution.mappedVehicleTypes);
  let totalUnits = 0;
  let movingUnits = 0;
  let stoppedOrIdleUnits = 0;
  let offlineUnits = 0;

  for (const v of vehicles) {
    if (!typeSet.has(v.type)) continue;
    totalUnits += 1;
    if (v.status === 'moving') movingUnits += 1;
    else if (v.status === 'offline') offlineUnits += 1;
    else stoppedOrIdleUnits += 1;
  }

  return {
    totalUnits,
    movingUnits,
    stoppedOrIdleUnits,
    offlineUnits,
  };
}

export function getSuggestedVehicleType(
  solution: GpsTrackerSolution,
  vehicles: FleetVehicle[]
): FleetVehicleType {
  for (const candidate of solution.mappedVehicleTypes) {
    if (vehicles.some((v) => v.type === candidate)) {
      return candidate;
    }
  }
  return solution.defaultVehicleType;
}
